import { translate } from './messages'
import { recoverySession } from '../shared/recovery-storage'
import type { QualityInput } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'

export interface QualityCheckRequest {
  version: 1
  ownerId: string
  deckId: string
  deckVersionId: string
  key: string
  body: QualityInput
}

const prefix = 'aippt:quality-check:'
const storageKey = (ownerId: string, deckId: string, deckVersionId: string) =>
  `${prefix}${ownerId}:${deckId}:${deckVersionId}`

/**
 * 检查请求可能已被服务端受理但响应丢失。按账号、文稿和保存版本保留原请求，
 * 重开弹窗或刷新后仍复用同一幂等键，避免另建一次可能产生模型费用的检查任务。
 */
export function readQualityCheckRequest(
  ownerId: string,
  deckId: string,
  deckVersionId: string
): QualityCheckRequest | null {
  const raw = recoverySession.getItem(storageKey(ownerId, deckId, deckVersionId))
  if (!raw) return null
  const saved = JSON.parse(raw) as QualityCheckRequest
  if (
    saved.version !== 1 ||
    saved.ownerId !== ownerId ||
    saved.deckId !== deckId ||
    saved.deckVersionId !== deckVersionId ||
    typeof saved.key !== 'string' ||
    !saved.key ||
    saved.key.length > 128 ||
    saved.body?.deckVersionId !== deckVersionId ||
    publicValidator.check('QualityInput', saved.body).length
  )
    throw new Error(translate('本地内容检查恢复记录无效，请先清除本站浏览器存储。'))
  return saved
}

export function saveQualityCheckRequest(request: QualityCheckRequest, valid: () => boolean) {
  if (!valid()) throw new Error(translate('检查资格已失效。'))
  recoverySession.setItem(
    storageKey(request.ownerId, request.deckId, request.deckVersionId),
    JSON.stringify(request)
  )
  // 与登出清理串行，避免迟到保存把已失去身份的原请求重新写回本标签页。
  if (!valid()) {
    removeQualityCheckRequest(request)
    throw new Error(translate('检查资格已失效。'))
  }
}

export function removeQualityCheckRequest(request: QualityCheckRequest) {
  recoverySession.removeItem(storageKey(request.ownerId, request.deckId, request.deckVersionId))
}

export function clearQualityCheckRecovery(ownerId: string) {
  for (const key of recoverySession.keys()) {
    if (key?.startsWith(`${prefix}${ownerId}:`)) recoverySession.removeItem(key)
  }
}
