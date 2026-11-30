import type {
  Accepted,
  DeckImportDecisionInput,
  DeckImportInput,
  DeckImportRun,
  DocumentModel,
  ImportDecision,
} from '@aippt/protocol/types'
import { api, ApiError, isDefinitiveRejection } from '../shared/api'
import { advanceUpload, type AssetUpload } from '../shared/asset-upload'
import { pollWhile } from '../shared/wait-until'

export const deckImportMime =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'

/** 导入状态名称。 */
export const deckImportStateNames: Record<DeckImportRun['state'], string> = {
  queued: '等待后台解析',
  parsing: '正在核对 PPTX 与规范化文稿',
  awaiting_decision: '等待导入处理确认',
  compiling: '正在创建文稿',
  completed: '云端文稿已创建',
  failed: '导入失败',
  cancelled: '导入已取消',
}
/** 后台还在处理、不需要用户做任何事的状态：这期间只需读取进度。 */
export const deckImportWorking = (run: DeckImportRun | undefined) =>
  !!run && ['queued', 'parsing', 'compiling'].includes(run.state)
/** 导入已有最终结果，不会再变。 */
export const deckImportSettled = (run: DeckImportRun | undefined) =>
  !!run && ['completed', 'failed', 'cancelled'].includes(run.state)

export interface DeckImportTerminal {
  stage: 'upload' | 'import'
  code: string
  message: string
}

export type DeckImportNormalization = NonNullable<DeckImportInput['normalization']>

export interface DeckImportState extends AssetUpload {
  ownerId: string
  blob: Blob
  title: string
  normalizedModel: DocumentModel
  normalization: DeckImportNormalization
  importKey: string
  importId?: string
  run?: DeckImportRun
  runEtag?: string
  importAttempted?: boolean
  importRejected?: boolean
  terminal?: DeckImportTerminal
  decisionsKey?: string
  decisions?: DeckImportDecisionInput
  decisionsAttempted?: boolean
}

const qualification = (valid: () => boolean) => () => {
  if (!valid()) throw new Error('导入资格已变化，请重新核对当前会话。')
}
function dropDecisions(state: DeckImportState) {
  state.decisionsAttempted = undefined
  state.decisions = undefined
  state.decisionsKey = undefined
}

/**
 * 读取导入在服务器上的最新状态并记进原请求。
 * 返回状态有没有变化：没有变化就不必落盘。
 */
async function readRun(state: DeckImportState, check: () => void): Promise<boolean> {
  check()
  const response = await api.request<DeckImportRun>(`/deck-imports/${state.importId}`, {
    schema: 'DeckImportRun',
  })
  check()
  const etag = response.etag ?? undefined
  const changed = response.data.revision !== state.run?.revision || etag !== state.runEtag
  state.run = response.data
  state.runEtag = etag
  // 服务端已离开该份决策报告时，继续保留旧请求只会在下一次决策中错误重放。
  if (
    state.decisionsAttempted &&
    (response.data.state !== 'awaiting_decision' ||
      response.data.differenceReportHash !== state.decisions?.reportHash)
  ) {
    dropDecisions(state)
    return true
  }
  return changed
}

/**
 * 上传和导入分别保留原请求身份；后台验证或导入响应未知时只读取原资源，不能重建文件和任务。
 * 上传仍在后台验证时返回 null。uploadWait 是这次调用刚把文件交上去之后最多等多久（毫秒）：
 * 验证通常几秒内完成，等到了就接着创建导入；之后的核对读一次就返回，不让每次核对都等满时限。
 */
export async function resumeDeckImport(
  state: DeckImportState,
  persist: () => Promise<void>,
  valid: () => boolean,
  progress: (message: string) => void,
  uploadWait = 0
): Promise<DeckImportRun | null> {
  const check = qualification(valid)
  const save = async () => {
    check()
    await persist()
    check()
  }
  check()
  await save()
  if (state.terminal) throw new Error(state.terminal.message)
  if (state.importRejected) throw new Error('云端导入已被明确拒绝，请清除本地导入记录后重新准备。')

  if (!state.importId) {
    try {
      progress('正在核对原上传…')
      let submitted = false
      const advance = () =>
        advanceUpload(state, state.blob, {
          persist,
          check,
          purpose: 'deck_import',
          changedText: '本地 Office 文件与原上传摘要不一致，不能覆盖原请求。',
          onPart: (partNumber, _, partCount) =>
            progress(`正在上传 Office 文件 ${partNumber}/${partCount}…`),
          onCompleting: () => {
            submitted = true
            progress('正在提交 Office 文件验证…')
          },
        })
      let upload = await advance()
      if (submitted && upload.status === 'verifying' && uploadWait > 0) {
        progress('Office 文件正在后台验证…')
        // 等待期间只读取原上传，不重发文件，也不重复提交完成。
        upload = await pollWhile(
          upload,
          advance,
          (session) => session.status === 'verifying',
          uploadWait
        )
      }
      if (upload.status === 'failed' || upload.status === 'expired') {
        const message = upload.failure?.message ?? '原 Office 文件上传已失败或到期。'
        state.terminal = {
          stage: 'upload',
          code: `UPLOAD_${upload.status.toUpperCase()}`,
          message,
        }
        await save()
        throw new Error(message)
      }
      if (upload.status !== 'ready') {
        progress('Office 文件正在后台验证，请稍后核对。')
        return null
      }
      const previouslyAttempted = state.importAttempted
      state.importAttempted = true
      await save()
      progress('正在创建云端独立文稿…')
      try {
        const accepted = (
          await api.request<Accepted>('/deck-imports', {
            method: 'POST',
            body: {
              assetId: upload.assetId,
              title: state.title,
              originExportId: null,
              // 首次生成后随恢复记录冻结；刷新或未知响应重试必须复用同一模型和幂等摘要。
              normalizedModel: state.normalizedModel,
              normalization: state.normalization,
            } satisfies DeckImportInput,
            idempotencyKey: state.importKey,
            schema: 'Accepted',
          })
        ).data
        state.importId = accepted.taskId
        await save()
      } catch (failure) {
        // 本地预检不改变原请求资格；曾经发出但结果未知的请求仍需按原身份核对。
        if (failure instanceof ApiError && failure.requestNotSent) {
          state.importAttempted = previouslyAttempted
          await save()
        }
        // 首次请求或原请求重放只要收到明确拒绝，就不能再通过同一不可变请求继续重试。
        if (isDefinitiveRejection(failure)) {
          state.importRejected = true
          state.terminal = {
            stage: 'import',
            code: failure.code,
            message: failure.message,
          }
          await save()
        }
        throw failure
      }
    } catch (failure) {
      // 上传阶段的确定 4xx 同样无法靠刷新解决，必须留下可清除的终止状态。
      if (!state.terminal && isDefinitiveRejection(failure)) {
        state.terminal = {
          stage: 'upload',
          code: failure.code,
          message: failure.message,
        }
        await save()
      }
      throw failure
    }
  }
  await readRun(state, check)
  await save()
  return state.run!
}

/**
 * 只读取已受理导入的最新状态，不发任何写请求；有变化才落盘。供受理之后的自动跟进使用。
 * 返回状态有没有变化。
 */
export async function followDeckImport(
  state: DeckImportState,
  persist: () => Promise<void>,
  valid: () => boolean
): Promise<boolean> {
  if (!state.importId) return false
  const check = qualification(valid)
  const changed = await readRun(state, check)
  if (changed) {
    await persist()
    check()
  }
  return changed
}

export async function submitDeckImportDecisions(
  state: DeckImportState,
  decisions: ImportDecision[],
  persist: () => Promise<void>,
  valid: () => boolean
): Promise<DeckImportRun> {
  const check = qualification(valid)
  if (!state.importId || !state.runEtag) throw new Error('导入报告尚未准备完成，请先刷新导入状态。')
  // 决策 POST 的响应未知时只能重放原请求体；换选择或换键会让后端按幂等冲突拒绝。
  const replaying = !!state.decisionsAttempted && !!state.decisionsKey && !!state.decisions
  if (!replaying) {
    if (!state.run?.differenceReportHash)
      throw new Error('导入报告尚未准备完成，请先刷新导入状态。')
    if (!decisions.length) throw new Error('请先确认至少一项导入处理方式。')
    state.decisionsKey = crypto.randomUUID()
    state.decisions = {
      reportHash: state.run.differenceReportHash,
      decisions: structuredClone(decisions),
    }
    state.decisionsAttempted = true
    await persist()
  }
  check()
  try {
    const { data } = await api.request<DeckImportRun>(`/deck-imports/${state.importId}/decisions`, {
      method: 'POST',
      body: state.decisions,
      idempotencyKey: state.decisionsKey,
      etag: state.runEtag,
      schema: 'DeckImportRun',
    })
    check()
    state.run = data
    dropDecisions(state)
    await persist()
    return data
  } catch (failure) {
    // 明确拒绝才能证明本次决策未被受理；网络、5xx、限流和版本不符都保留原请求体等待核对。
    if (isDefinitiveRejection(failure)) {
      dropDecisions(state)
      await persist().catch(() => undefined)
    }
    throw failure
  }
}
