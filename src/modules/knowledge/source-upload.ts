import { translate } from './messages'
import type { Accepted, SourceDocument, SourceInput } from '@aippt/protocol/types'
import { api, isDefinitiveRejection } from '../shared/api'
import { advanceUpload, type AssetUpload } from '../shared/asset-upload'

export interface SourceUpload extends AssetUpload {
  ownerId: string
  knowledgeId: string
  workspaceId: string | null
  blob: Blob
  title: string
  replacing: { id: string; revision: number } | null
  sourceKey: string
  source?: SourceInput
  etag?: string
  accepted?: Accepted
  sourceAttempted?: boolean
  sourceRejected?: boolean
  // 本地记录修订用于拒绝其他标签页持有的旧快照，不参与服务端幂等请求。
  recoveryRevision?: number
}

/** 原件、范围和写入身份先落盘；断线后从服务端状态接续，避免重建上传或重复登记资料。 */
export async function resumeSourceUpload(
  state: SourceUpload,
  persist: () => Promise<void>,
  valid: () => boolean,
  progress: (message: string, uploaded?: number) => void
): Promise<Accepted | null> {
  const check = () => {
    if (!valid()) throw new Error(translate('knowledge.detail.uploadAccessChanged'))
  }
  const save = async () => {
    check()
    await persist()
    check()
  }
  const scope = state.workspaceId ? { workspaceId: state.workspaceId } : {}
  await save()
  if (state.accepted) return state.accepted
  if (state.sourceRejected) throw new Error(translate('knowledge.detail.registrationRejected'))
  progress(translate('knowledge.detail.checkingUpload'))
  const upload = await advanceUpload(state, state.blob, {
    persist,
    check,
    workspaceId: state.workspaceId ?? undefined,
    purpose: 'source',
    get changedText() {
      return translate('knowledge.detail.originalDigestMismatch')
    },
    onPart: (_, uploaded) => progress(translate('knowledge.detail.uploadingParts'), uploaded),
  })
  if (upload.status === 'failed' || upload.status === 'expired')
    throw new Error(upload.failure?.message ?? translate('knowledge.detail.originalUploadExpired'))
  if (upload.status !== 'ready') {
    progress(translate('knowledge.detail.validatingFile'))
    return null
  }
  if (state.source && state.source.assetId !== upload.assetId)
    throw new Error(translate('knowledge.detail.validatedAssetMismatch'))
  if (!state.source) {
    if (state.replacing) {
      const current = await api.request<SourceDocument>(`/source-documents/${state.replacing.id}`, {
        ...scope,
        schema: 'SourceDocument',
      })
      check()
      if (current.data.revision !== state.replacing.revision || !current.etag)
        throw new Error(translate('knowledge.detail.sourceChangedDuringUpload'))
      state.etag = current.etag
    }
    state.source = { assetId: upload.assetId, title: state.title }
    await save()
  }
  progress(translate('knowledge.detail.checkingRegistration'))
  const replaying = state.sourceAttempted === true
  state.sourceAttempted = true
  await save()
  try {
    const result = (
      await api.request<Accepted>(
        state.replacing
          ? `/source-documents/${state.replacing.id}/versions`
          : `/knowledge-bases/${state.knowledgeId}/documents`,
        {
          ...scope,
          method: 'POST',
          body: state.source,
          idempotencyKey: state.sourceKey,
          ...(state.etag ? { etag: state.etag } : {}),
          schema: 'Accepted',
        }
      )
    ).data
    check()
    state.accepted = result
    await save()
    return result
  } catch (failure) {
    // 只有首次明确拒绝能结束；未知请求重放的冲突不能证明之前没有成功。
    if (!replaying && isDefinitiveRejection(failure)) {
      check()
      state.sourceRejected = true
      await save()
    }
    throw failure
  }
}
