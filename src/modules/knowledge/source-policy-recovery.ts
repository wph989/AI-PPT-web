import { translate } from './messages'
import { isUuid } from '../shared/identity'
import { recoverySession } from '../shared/recovery-storage'
import type { SourcePolicy } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'

export interface SourcePolicyRequest {
  version: 1
  ownerId: string
  deckId: string
  key: string
  etag: string
  workspaceId?: string | null
  body: SourcePolicy
}
const prefix = 'aippt:source-policy:'
export const sourcePolicyRecoveryKey = (ownerId: string, deckId: string) =>
  `${prefix}${ownerId}:${deckId}`

export function readSourcePolicyRequest(
  ownerId: string,
  deckId: string
): SourcePolicyRequest | null {
  const raw = recoverySession.getItem(sourcePolicyRecoveryKey(ownerId, deckId))
  if (!raw) return null
  const saved = JSON.parse(raw) as SourcePolicyRequest
  // 本地记录只恢复已验证的协议值，损坏时禁止丢掉原身份后重新发命令。
  if (
    saved.version !== 1 ||
    saved.ownerId !== ownerId ||
    saved.deckId !== deckId ||
    typeof saved.key !== 'string' ||
    !isUuid(saved.key) ||
    typeof saved.etag !== 'string' ||
    !/^"\d+"$/.test(saved.etag) ||
    (saved.workspaceId !== undefined && saved.workspaceId !== null && !isUuid(saved.workspaceId)) ||
    publicValidator.check('SourcePolicy', saved.body).length
  )
    throw new Error(translate('knowledge.detail.invalidSourcePolicyRecord'))
  return saved
}

export function clearSourcePolicyRecovery(ownerId: string) {
  for (const key of recoverySession.keys()) {
    if (key?.startsWith(`${prefix}${ownerId}:`)) recoverySession.removeItem(key)
  }
}
