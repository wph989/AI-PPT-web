import { translate } from './messages'
import type { CreateDeck } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { isUuid } from '../shared/identity'
import { recoverySession } from '../shared/recovery-storage'

/** 发出前落盘的创建请求：结果未知时只能按原键和原正文核对，不会再建一份文稿。 */
export interface DeckCreateRequest {
  ownerId: string
  key: string
  body: CreateDeck
  /** 团队只限定模板资源的授权；创建出的文稿仍属于个人，核对时须带回原范围。 */
  workspaceId?: string
}

// 只存个人文稿创建的冻结请求；按账号隔离，退出后清理，避免切换身份重用请求。
const recoveryKey = (ownerId: string) => `aippt:deck-create:${ownerId}`

/** 读取并校验上次的创建请求；没有记录返回null，记录无法辨认时抛错（此时不得另发新键）。 */
export function readDeckCreateRequest(ownerId: string): DeckCreateRequest | null {
  const raw = recoverySession.getItem(recoveryKey(ownerId))
  if (!raw) return null
  const value = JSON.parse(raw) as DeckCreateRequest | null
  if (
    !value ||
    value.ownerId !== ownerId ||
    typeof value.key !== 'string' ||
    !isUuid(value.key) ||
    (value.workspaceId !== undefined &&
      (typeof value.workspaceId !== 'string' ||
        !isUuid(value.workspaceId) ||
        value.body?.origin !== 'template')) ||
    publicValidator.check('CreateDeck', value.body).length ||
    !['blank', 'template'].includes(value.body.origin)
  )
    throw new Error(translate('decks.invalidCreateRecord'))
  return value
}
export function saveDeckCreateRequest(request: DeckCreateRequest) {
  recoverySession.setItem(recoveryKey(request.ownerId), JSON.stringify(request))
}
export function clearDeckCreateRecovery(ownerId: string) {
  recoverySession.removeItem(recoveryKey(ownerId))
}
