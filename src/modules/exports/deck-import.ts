import type {
  Accepted,
  DeckImportDecisionInput,
  DeckImportInput,
  DeckImportRun,
  DocumentModel,
  ImportDecision,
  UploadInput,
  UploadSession,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'

export const deckImportMime =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'

export interface DeckImportTerminal {
  stage: 'upload' | 'import'
  code: string
  message: string
}

export type DeckImportNormalization = NonNullable<DeckImportInput['normalization']>

export interface DeckImportState {
  ownerId: string
  blob: Blob
  input: UploadInput
  title: string
  normalizedModel: DocumentModel
  normalization: DeckImportNormalization
  createKey: string
  completeKey: string
  importKey: string
  uploadId?: string
  parts?: { partNumber: number; etag: string }[]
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

export async function deckImportSha256(blob: Blob): Promise<string> {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())),
    (byte) => byte.toString(16).padStart(2, '0')
  ).join('')
}

function isDefinitiveRejection(failure: unknown): failure is ApiError {
  return (
    failure instanceof ApiError &&
    !failure.requestNotSent &&
    failure.status >= 400 &&
    failure.status < 500 &&
    ![401, 403, 408, 429].includes(failure.status)
  )
}

/**
 * 上传和导入分别保留原请求身份；后台验证或导入响应未知时只读取原资源，不能重建文件和任务。
 */
export async function resumeDeckImport(
  state: DeckImportState,
  persist: () => Promise<void>,
  valid: () => boolean,
  progress: (message: string) => void
): Promise<DeckImportRun | null> {
  const check = () => {
    if (!valid()) throw new Error('导入资格已变化，请重新核对当前会话。')
  }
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
      let upload = (
        state.uploadId
          ? await api.request<UploadSession>(`/uploads/${state.uploadId}`, {
              schema: 'UploadSession',
            })
          : await api.request<UploadSession>('/uploads', {
              method: 'POST',
              body: state.input,
              idempotencyKey: state.createKey,
              schema: 'UploadSession',
            })
      ).data
      check()
      if (upload.purpose !== 'deck_import' || (state.uploadId && upload.id !== state.uploadId))
        throw new Error('上传回执与原 Office 文件不一致，不能继续。')
      if (['failed', 'expired'].includes(upload.status)) {
        const message = upload.failure?.message ?? '原 Office 文件上传已失败或到期。'
        state.terminal = {
          stage: 'upload',
          code: `UPLOAD_${upload.status.toUpperCase()}`,
          message,
        }
        await save()
        throw new Error(message)
      }
      state.uploadId = upload.id
      await save()

      if (upload.status === 'uploading' && !state.parts) {
        if (
          state.blob.size !== state.input.sizeBytes ||
          (await deckImportSha256(state.blob)) !== state.input.sha256
        )
          throw new Error('本地 Office 文件与原上传摘要不一致，不能覆盖原请求。')
        let offset = 0
        for (const [index, part] of upload.parts.entries()) {
          if (part.partNumber !== index + 1 || part.offsetBytes !== offset || part.lengthBytes <= 0)
            throw new Error('原 Office 文件上传分片范围不完整。')
          offset += part.lengthBytes
        }
        if (offset !== state.blob.size) throw new Error('原 Office 文件上传分片未完整覆盖。')
        const parts: NonNullable<DeckImportState['parts']> = []
        for (const part of upload.parts) {
          check()
          progress(`正在上传 Office 文件 ${parts.length + 1}/${upload.parts.length}…`)
          const response = await fetch(part.url, {
            method: 'PUT',
            body: state.blob.slice(part.offsetBytes, part.offsetBytes + part.lengthBytes),
            credentials: 'omit',
            redirect: 'error',
          })
          check()
          if (!response.ok) throw new Error(`Office 文件上传失败（HTTP ${response.status}）。`)
          const etag = response.headers.get('etag')
          if (!etag) throw new Error('Office 文件已上传，但存储未返回ETag。')
          parts.push({ partNumber: part.partNumber, etag })
        }
        state.parts = parts
        await save()
      }
      if (upload.status === 'uploading') {
        if (!state.parts) throw new Error('原上传分片回执缺失，请核对原上传。')
        progress('正在提交 Office 文件验证…')
        await api.request(`/uploads/${upload.id}/completion`, {
          method: 'POST',
          body: { sha256: state.input.sha256, parts: state.parts },
          idempotencyKey: state.completeKey,
          schema: 'Accepted',
        })
        check()
        upload = (
          await api.request<UploadSession>(`/uploads/${upload.id}`, { schema: 'UploadSession' })
        ).data
        check()
      }
      if (upload.status !== 'ready') {
        progress('Office 文件正在后台验证，请稍后核对。')
        return null
      }
      if (!upload.assetId || upload.actualSha256 !== state.input.sha256)
        throw new Error('后台验证文件与原 Office 文件摘要不一致。')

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
  check()
  const response = await api.request<DeckImportRun>(`/deck-imports/${state.importId}`, {
    schema: 'DeckImportRun',
  })
  check()
  state.run = response.data
  state.runEtag = response.etag ?? undefined
  // 服务端已离开该份决策报告时，继续保留旧请求只会在下一次决策中错误重放。
  if (
    state.decisionsAttempted &&
    (response.data.state !== 'awaiting_decision' ||
      response.data.differenceReportHash !== state.decisions?.reportHash)
  ) {
    state.decisionsAttempted = undefined
    state.decisions = undefined
    state.decisionsKey = undefined
  }
  await save()
  return response.data
}

export async function submitDeckImportDecisions(
  state: DeckImportState,
  decisions: ImportDecision[],
  persist: () => Promise<void>,
  valid: () => boolean
): Promise<DeckImportRun> {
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
  if (!valid()) throw new Error('导入资格已变化，请重新核对当前会话。')
  try {
    const { data } = await api.request<DeckImportRun>(`/deck-imports/${state.importId}/decisions`, {
      method: 'POST',
      body: state.decisions,
      idempotencyKey: state.decisionsKey,
      etag: state.runEtag,
      schema: 'DeckImportRun',
    })
    if (!valid()) throw new Error('导入资格已变化，请重新核对当前会话。')
    state.run = data
    state.decisionsAttempted = undefined
    state.decisions = undefined
    state.decisionsKey = undefined
    await persist()
    return data
  } catch (failure) {
    // 明确 4xx 才能证明本次决策未被受理；网络、5xx 和限流保留原请求体等待核对。
    if (
      failure instanceof ApiError &&
      !failure.requestNotSent &&
      failure.status < 500 &&
      ![401, 403, 408, 429].includes(failure.status)
    ) {
      state.decisionsAttempted = undefined
      state.decisions = undefined
      state.decisionsKey = undefined
      await persist().catch(() => undefined)
    }
    throw failure
  }
}
