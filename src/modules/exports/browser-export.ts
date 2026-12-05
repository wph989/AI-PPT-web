import { translate } from './messages'
import type { DeckVersion, ExportAccepted, ExportRun } from '@aippt/protocol/types'
import { EXPORTER_VERSION as exporterVersion } from '@aippt/protocol/export-normalization'
import { canonicalJson } from '@aippt/protocol/json'
import { api, isDefinitiveRejection } from '../shared/api'
import { advanceUpload, fileSha256 } from '../shared/asset-upload'
import { pollWhile } from '../shared/wait-until'
import type { ExportRecovery } from './export-recovery'

type ExportTerminal = NonNullable<ExportRecovery['terminal']>

const mime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
/** 固定的 PPTist 构建，见 THIRD_PARTY_NOTICES.md；与协议里的导出器版本一起升级。 */
const editorBuild = 'pptist@82ecf100'
/** 后台固定版本、验证上传和发布文件通常几秒内完成；等这么久仍没有结果，就交还给用户稍后核对。 */
export const exportWaitLimit = 30000

async function verifyExportVersion(version: DeckVersion, state: ExportRecovery) {
  const sha256 = await fileSha256(new Blob([canonicalJson(version.snapshot)]))
  if (
    version.deckId !== state.deckId ||
    version.id !== state.versionId ||
    version.sha256 !== state.versionSha256 ||
    sha256 !== version.sha256 ||
    version.snapshot.model.contentRevision !== version.contentRevision
  )
    throw new Error(translate('exports.snapshotMismatch'))
}

/** 导出恢复只重用确切保存版本和同一文件；原请求未知时不得生成另一任务或另一个PPTX。 */
export class BrowserExport {
  constructor(
    readonly state: ExportRecovery,
    private readonly persist: () => Promise<void>,
    private readonly valid: () => boolean,
    private readonly generate: (version: DeckVersion) => Promise<Blob>
  ) {}
  private check() {
    if (!this.valid()) throw new Error(translate('exports.permissionChanged'))
  }
  /**
   * 明确拒绝的不可变请求按原键重发也不会成功，留下可结束的终止状态；
   * 404由面板按失去访问处理并清除记录，其余结果未知的失败继续保留原请求。
   */
  private async guard<T>(stage: ExportTerminal['stage'], send: () => Promise<T>): Promise<T> {
    try {
      return await send()
    } catch (failure) {
      if (isDefinitiveRejection(failure) && failure.status !== 404 && this.valid()) {
        this.state.terminal = { stage, message: failure.message }
        await this.persist()
      }
      throw failure
    }
  }
  /** 受理原请求（尚未受理时）并读取它在服务器上的最新状态。 */
  async snapshot(): Promise<ExportRun> {
    this.check()
    if (!this.state.accepted) {
      if (this.state.terminal) throw new Error(this.state.terminal.message)
      await this.persist()
      this.check()
      const { data } = await this.guard('create', () =>
        api.request<ExportAccepted>(`/decks/${this.state.deckId}/exports`, {
          method: 'POST',
          body: { deckVersionId: this.state.versionId },
          idempotencyKey: this.state.createKey,
          schema: 'ExportAccepted',
        })
      )
      this.check()
      if (data.exportId !== data.taskId || data.resourceId !== data.exportId)
        throw new Error(translate('exports.receiptMismatch'))
      this.state.accepted = data
      await this.persist()
    }
    const { data } = await api.request<ExportRun>(`/exports/${this.state.accepted.exportId}`, {
      schema: 'ExportRun',
    })
    this.check()
    if (
      data.id !== this.state.accepted.exportId ||
      data.taskId !== this.state.accepted.taskId ||
      data.source.deckVersionId !== this.state.versionId
    )
      throw new Error(translate('exports.stateMismatch'))
    return data
  }
  /**
   * 准备本地文件：核对服务器固定的导出输入，用确切的保存版本生成一次 PPTX，随原请求一起保存。
   * known 是刚读到的状态，传入则不再读一次。
   */
  async prepare(known?: ExportRun): Promise<ExportRun> {
    const run = known ?? (await this.snapshot())
    if (run.state === 'failed' || run.state === 'canceled')
      throw new Error(run.error?.message ?? translate('exports.terminated'))
    if (run.state === 'completed') return run
    if (run.state === 'verifying' && !this.state.blob) return run
    const input = run.inputSnapshot
    if (!input || run.phase === 'freeze') throw new Error(translate('exports.fixingVersion'))
    if (
      input.deckVersionId !== this.state.versionId ||
      input.sourceSha256 !== this.state.versionSha256 ||
      input.exporterVersion !== exporterVersion ||
      input.editorBuild !== editorBuild
    )
      throw new Error(translate('exports.exporterMismatch'))
    const { data: version } = await api.request<DeckVersion>(
      `/deck-versions/${this.state.versionId}`,
      { schema: 'DeckVersion' }
    )
    this.check()
    await verifyExportVersion(version, this.state)
    if (
      canonicalJson(input.pageIds) !== canonicalJson(version.snapshot.model.slideOrder) ||
      input.contentRevision !== version.contentRevision
    )
      throw new Error(translate('exports.contentMismatch'))
    if (!this.state.blob) {
      const blob = await this.generate(version)
      this.check()
      if (!blob.size || ![mime, 'application/zip', 'application/octet-stream'].includes(blob.type))
        throw new Error(translate('exports.invalidPptx'))
      const file = new Blob([blob], { type: mime })
      const sha256 = await fileSha256(file)
      this.check()
      this.state.blob = file
      this.state.upload = {
        input: {
          purpose: 'deck_export',
          exportId: run.id,
          filename: translate('exports.filename', { id: this.state.versionId.slice(0, 8) }),
          mimeType: mime,
          sizeBytes: blob.size,
          sha256,
          visibility: 'private',
        },
        createKey: crypto.randomUUID(),
        completeKey: crypto.randomUUID(),
      }
    }
    // 上次写盘可能失败；创建上传会话前，必须能从本机恢复同一文件和上传键。
    await this.persist()
    this.check()
    return run
  }
  /** 上传本地文件并登记完成，返回登记之后读到的状态；known 同 prepare。 */
  async publish(known?: ExportRun): Promise<ExportRun> {
    const run = await this.prepare(known)
    if (run.state === 'completed' || run.state === 'verifying') return run
    if (this.state.terminal) throw new Error(this.state.terminal.message)
    const command = this.state.upload!,
      blob = this.state.blob!
    const advance = () =>
      this.guard('upload', () =>
        advanceUpload(command, blob, {
          persist: this.persist,
          check: () => this.check(),
          purpose: 'deck_export',
          get changedText() {
            return translate('exports.localDigestMismatch')
          },
          errorMessage: () => translate('exports.uploadFailed'),
        })
      )
    // 上传核验由Worker异步完成；等待期间只读取原上传，不重发文件，也不重复提交完成。
    const upload = await pollWhile(
      await advance(),
      advance,
      (session) => session.status === 'verifying',
      exportWaitLimit
    )
    if (upload.status === 'failed' || upload.status === 'expired') {
      this.state.terminal = {
        stage: 'upload',
        message: upload.failure?.message ?? translate('exports.uploadExpired'),
      }
      await this.persist()
      throw new Error(this.state.terminal.message)
    }
    if (upload.status !== 'ready') throw new Error(translate('exports.validationPending'))
    this.state.completion ??= {
      uploadId: upload.id,
      sourceSha256: this.state.versionSha256,
      fileSha256: command.input.sha256,
      exporterVersion,
    }
    await this.persist()
    this.check()
    // 完成结果未知时，下一次先GET导出状态；未受理才同键同正文完成，禁止另传文件。
    const { data: accepted } = await this.guard('completion', () =>
      api.request<ExportAccepted>(`/exports/${run.id}/completion`, {
        method: 'POST',
        body: this.state.completion,
        idempotencyKey: this.state.completionKey,
        schema: 'ExportAccepted',
      })
    )
    this.check()
    if (accepted.exportId !== run.id || accepted.taskId !== run.taskId)
      throw new Error(translate('exports.completionMismatch'))
    return this.snapshot()
  }
}
