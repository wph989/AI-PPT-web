import { translate } from './messages'
import { isUuid } from '../shared/identity'
import { recoverySession } from '../shared/recovery-storage'
import type { Brief, OutlineInput } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'

export interface AuthoringRequest {
  version: 1
  ownerId: string
  deckId: string
  kind: 'brief' | 'outline'
  etag: string
  body: Brief | OutlineInput
  taskId: string | null
}
const prefix = 'aippt:authoring-revision:'
export const authoringRecoveryKey = (ownerId: string, deckId: string) =>
  `${prefix}${ownerId}:${deckId}`

export function readAuthoringRequest(ownerId: string, deckId: string): AuthoringRequest | null {
  const raw = recoverySession.getItem(authoringRecoveryKey(ownerId, deckId))
  if (!raw) return null
  const saved = JSON.parse(raw) as AuthoringRequest
  // 恢复时验证完整正文和原ETag，不能损坏后静默换成新请求。
  if (
    saved.version !== 1 ||
    saved.ownerId !== ownerId ||
    saved.deckId !== deckId ||
    !['brief', 'outline'].includes(saved.kind) ||
    typeof saved.etag !== 'string' ||
    !/^"\d+"$/.test(saved.etag) ||
    (saved.taskId !== null && !isUuid(saved.taskId)) ||
    publicValidator.check(saved.kind === 'brief' ? 'Brief' : 'OutlineInput', saved.body).length
  )
    throw new Error(translate('本地简报或大纲保存记录无效，请先检查浏览器存储。'))
  return saved
}

export function clearAuthoringRecovery(ownerId: string) {
  for (const key of recoverySession.keys()) {
    if (key?.startsWith(`${prefix}${ownerId}:`)) recoverySession.removeItem(key)
  }
}
