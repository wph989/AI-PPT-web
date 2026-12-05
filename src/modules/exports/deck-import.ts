import { translate } from './messages'
import type { Accepted, DeckImportInput, DeckImportRun, DocumentModel } from '@aippt/protocol/types'
import { api, ApiError, isDefinitiveRejection } from '../shared/api'
import { advanceUpload, type AssetUpload } from '../shared/asset-upload'
import { pollWhile } from '../shared/wait-until'

export const deckImportMime =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'

/** 导入状态名称。 */
export const deckImportStateNames: Record<DeckImportRun['state'], string> = {
  get queued() {
    return translate('exports.awaitingParsing')
  },
  get parsing() {
    return translate('exports.checkingPptx')
  },
  get compiling() {
    return translate('exports.creatingDeck')
  },
  get completed() {
    return translate('exports.cloudCreated')
  },
  get failed() {
    return translate('exports.importFailed')
  },
  get cancelled() {
    return translate('exports.importCanceled')
  },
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
}

const qualification = (valid: () => boolean) => () => {
  if (!valid()) throw new Error(translate('exports.importAccessChanged'))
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
  if (state.importRejected) throw new Error(translate('exports.cloudRejected'))

  if (!state.importId) {
    try {
      progress(translate('exports.checkingUpload'))
      let submitted = false
      const advance = () =>
        advanceUpload(state, state.blob, {
          persist,
          check,
          purpose: 'deck_import',
          get changedText() {
            return translate('exports.originalMismatch')
          },
          onPart: (partNumber, _, partCount) =>
            progress(translate('exports.uploadProgress', { part: partNumber, count: partCount })),
          onCompleting: () => {
            submitted = true
            progress(translate('exports.submitOfficeValidation'))
          },
        })
      let upload = await advance()
      if (submitted && upload.status === 'verifying' && uploadWait > 0) {
        progress(translate('exports.validatingOffice'))
        // 等待期间只读取原上传，不重发文件，也不重复提交完成。
        upload = await pollWhile(
          upload,
          advance,
          (session) => session.status === 'verifying',
          uploadWait
        )
      }
      if (upload.status === 'failed' || upload.status === 'expired') {
        const message = upload.failure?.message ?? translate('exports.officeUploadExpired')
        state.terminal = {
          stage: 'upload',
          code: `UPLOAD_${upload.status.toUpperCase()}`,
          message,
        }
        await save()
        throw new Error(message)
      }
      if (upload.status !== 'ready') {
        progress(translate('exports.checkOfficeValidation'))
        return null
      }
      const previouslyAttempted = state.importAttempted
      state.importAttempted = true
      await save()
      progress(translate('exports.creatingCloud'))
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
