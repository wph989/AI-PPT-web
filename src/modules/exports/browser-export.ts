import type { DeckVersion, ExportAccepted, ExportRun, UploadSession } from '@aippt/protocol/types'
import { canonicalJson } from '@aippt/protocol/json'
import { api } from '../shared/api'
import { fileSha256, type ExportRecovery } from './export-recovery'

export { EXPORTER_VERSION as exporterVersion } from '@aippt/protocol/export-normalization'
import { EXPORTER_VERSION as exporterVersion } from '@aippt/protocol/export-normalization'
const mime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
export async function verifyExportVersion(version: DeckVersion, state: ExportRecovery) {
  const sha256 = await fileSha256(new Blob([canonicalJson(version.snapshot)]))
  if (
    version.deckId !== state.deckId ||
    version.id !== state.versionId ||
    version.sha256 !== state.versionSha256 ||
    sha256 !== version.sha256 ||
    version.snapshot.model.contentRevision !== version.contentRevision
  )
    throw new Error('保存版本或正文摘要不一致，已停止导出。')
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
    if (!this.valid()) throw new Error('页面或导出权限已变化。')
  }
  async snapshot(): Promise<ExportRun> {
    this.check()
    if (!this.state.accepted) {
      await this.persist()
      this.check()
      const { data } = await api.request<ExportAccepted>(`/decks/${this.state.deckId}/exports`, {
        method: 'POST',
        body: { deckVersionId: this.state.versionId },
        idempotencyKey: this.state.createKey,
        schema: 'ExportAccepted',
      })
      this.check()
      if (data.exportId !== data.taskId || data.resourceId !== data.exportId)
        throw new Error('导出受理回执身份不一致。')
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
      throw new Error('导出状态与原请求不一致。')
    return data
  }
  async prepare(): Promise<ExportRun> {
    const run = await this.snapshot()
    if (run.state === 'failed' || run.state === 'canceled')
      throw new Error(run.error?.message ?? '导出已失败或取消，请核对任务。')
    if (run.state === 'completed') return run
    if (run.state === 'verifying' && !this.state.blob) return run
    const input = run.inputSnapshot
    if (!input || run.phase === 'freeze')
      throw new Error('后台正在固定保存版本，请稍后核对原请求。')
    if (
      input.deckVersionId !== this.state.versionId ||
      input.sourceSha256 !== this.state.versionSha256 ||
      input.exporterVersion !== exporterVersion ||
      input.editorBuild !== 'pptist@82ecf100'
    )
      throw new Error('服务器导出输入与当前固定导出器不一致。')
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
      throw new Error('导出页序或内容修订不一致。')
    if (!this.state.blob) {
      const blob = await this.generate(version)
      this.check()
      if (!blob.size || ![mime, 'application/zip', 'application/octet-stream'].includes(blob.type))
        throw new Error('PPTist未返回有效PPTX文件。')
      this.state.blob = new Blob([blob], { type: mime })
      const sha256 = await fileSha256(this.state.blob)
      this.state.upload = {
        input: {
          purpose: 'deck_export',
          exportId: run.id,
          filename: `演示文稿-${this.state.versionId.slice(0, 8)}.pptx`,
          mimeType: mime,
          sizeBytes: blob.size,
          sha256,
          visibility: 'private',
        },
        createKey: crypto.randomUUID(),
        completeKey: crypto.randomUUID(),
      }
      await this.persist()
    }
    await this.persist()
    this.check()
    return run
  }
  async publish(): Promise<ExportRun> {
    const run = await this.prepare()
    if (run.state === 'completed' || run.state === 'verifying') return run
    const command = this.state.upload!,
      blob = this.state.blob!
    this.check()
    let upload = command.uploadId
      ? (
          await api.request<UploadSession>(`/uploads/${command.uploadId}`, {
            schema: 'UploadSession',
          })
        ).data
      : (
          await api.request<UploadSession>('/uploads', {
            method: 'POST',
            body: command.input,
            idempotencyKey: command.createKey,
            schema: 'UploadSession',
          })
        ).data
    this.check()
    if (upload.purpose !== 'deck_export' || (command.uploadId && upload.id !== command.uploadId))
      throw new Error('导出上传回执不一致。')
    command.uploadId = upload.id
    await this.persist()
    if (['failed', 'expired'].includes(upload.status))
      throw new Error(upload.failure?.message ?? '导出上传已失败或过期。')
    if (upload.status === 'uploading') {
      if (!command.parts) {
        const bytes = await blob.arrayBuffer()
        const parts: { partNumber: number; etag: string }[] = []
        let offset = 0
        for (const [index, part] of upload.parts.entries()) {
          if (
            part.partNumber !== index + 1 ||
            part.offsetBytes !== offset ||
            !Number.isSafeInteger(part.lengthBytes) ||
            part.lengthBytes <= 0 ||
            offset + part.lengthBytes > blob.size
          )
            throw new Error('上传分片未完整覆盖原文件。')
          offset += part.lengthBytes
        }
        if (offset !== blob.size) throw new Error('上传分片未完整覆盖原文件。')
        for (const part of upload.parts) {
          this.check()
          const response = await fetch(part.url, {
            method: 'PUT',
            body: bytes.slice(part.offsetBytes, part.offsetBytes + part.lengthBytes),
            credentials: 'omit',
            redirect: 'error',
          })
          this.check()
          const etag = response.headers.get('etag')
          if (!response.ok || !etag) throw new Error('文件上传失败，已保留同一PPTX，请核对后重试。')
          parts.push({ partNumber: part.partNumber, etag })
        }
        command.parts = parts
        await this.persist()
      }
      this.check()
      await api.request(`/uploads/${upload.id}/completion`, {
        method: 'POST',
        body: { sha256: command.input.sha256, parts: command.parts },
        idempotencyKey: command.completeKey,
        schema: 'Accepted',
      })
      this.check()
      upload = (
        await api.request<UploadSession>(`/uploads/${upload.id}`, { schema: 'UploadSession' })
      ).data
      this.check()
    }
    const deadline = Date.now() + 30000
    // 上传核验由Worker异步完成；等待期间只读取原上传，避免正常核验中断发布流程。
    while (upload.status === 'verifying' && Date.now() < deadline) {
      await new Promise<void>((resolve) => setTimeout(resolve, 500))
      this.check()
      upload = (
        await api.request<UploadSession>(`/uploads/${command.uploadId}`, {
          schema: 'UploadSession',
        })
      ).data
      this.check()
      if (upload.id !== command.uploadId || upload.purpose !== 'deck_export')
        throw new Error('导出上传回执不一致。')
    }
    if (upload.status !== 'ready')
      throw new Error(
        upload.failure?.message ?? '文件仍在后台验证，请稍后核对；无需重新生成或上传。'
      )
    if (
      upload.id !== command.uploadId ||
      upload.purpose !== 'deck_export' ||
      upload.actualSha256 !== command.input.sha256 ||
      !upload.assetId
    )
      throw new Error('后台验证文件与原PPTX摘要不一致。')
    this.state.completion ??= {
      uploadId: upload.id,
      sourceSha256: this.state.versionSha256,
      fileSha256: command.input.sha256,
      exporterVersion,
    }
    await this.persist()
    this.check()
    // 完成结果未知时，下一次先GET导出状态；未受理才同键同正文完成，禁止另传文件。
    const { data: accepted } = await api.request<ExportAccepted>(`/exports/${run.id}/completion`, {
      method: 'POST',
      body: this.state.completion,
      idempotencyKey: this.state.completionKey,
      schema: 'ExportAccepted',
    })
    this.check()
    if (accepted.exportId !== run.id || accepted.taskId !== run.taskId)
      throw new Error('文件完成回执与原导出不一致。')
    return this.snapshot()
  }
}
