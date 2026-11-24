import { recoverySession } from '../shared/recovery-storage'
import type { SourcePolicy } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'

export interface SourcePolicyRequest {
  version: 1
  ownerId: string
  deckId: string
  key: string
  etag: string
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
    !/^[a-f0-9-]{36}$/i.test(saved.key) ||
    typeof saved.etag !== 'string' ||
    !/^"\d+"$/.test(saved.etag) ||
    publicValidator.check('SourcePolicy', saved.body).length
  )
    throw new Error('本地来源保存记录无效，请先检查浏览器存储。')
  return saved
}

export function clearSourcePolicyRecovery(ownerId: string) {
  for (let index = recoverySession.length - 1; index >= 0; index--) {
    const key = recoverySession.key(index)
    if (key?.startsWith(`${prefix}${ownerId}:`)) recoverySession.removeItem(key)
  }
}
