import { translate } from './messages'
import type {
  Accepted,
  CopyDeck,
  Deck,
  DeleteDeck,
  RestoreDeck,
  RestoreVersion,
  TrashDeck,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { isUuid } from '../shared/identity'
import { recoverySession } from '../shared/recovery-storage'
import { lifecycleBodySchemas, type LifecycleAction } from './deck-lifecycle'

/** 发出前落盘的原请求：刷新、换页或结果未知后只能按这份身份和正文核对，不能换新键重发。 */
export interface LifecycleRequest {
  ownerId: string
  deckId: string
  action: LifecycleAction
  key: string
  etag: string
  body: CopyDeck | TrashDeck | RestoreDeck | RestoreVersion | DeleteDeck
  /** 永久删除完成后服务器列表里不再有这份文稿，靠这份快照保留核对入口。 */
  deckSnapshot?: Deck
  accepted?: Accepted
}

const ownerPrefix = (ownerId: string) => `aippt:deck-lifecycle:${ownerId}:`
const recoveryKey = (ownerId: string, deckId: string, action: LifecycleAction) =>
  `${ownerPrefix(ownerId)}${deckId}:${action}`

/** 读取并校验原请求；没有记录返回null，记录无法辨认时抛错（此时不得另发新请求）。 */
export function readLifecycleRequest(
  ownerId: string,
  deckId: string,
  action: LifecycleAction
): LifecycleRequest | null {
  const raw = recoverySession.getItem(recoveryKey(ownerId, deckId, action))
  if (!raw) return null
  const value = JSON.parse(raw) as LifecycleRequest | null
  if (
    !value ||
    value.ownerId !== ownerId ||
    value.deckId !== deckId ||
    value.action !== action ||
    typeof value.key !== 'string' ||
    !isUuid(value.key) ||
    typeof value.etag !== 'string' ||
    !/^"\d+"$/.test(value.etag) ||
    publicValidator.check(lifecycleBodySchemas[action], value.body).length ||
    (value.accepted && publicValidator.check('Accepted', value.accepted).length)
  )
    throw new Error(translate('decks.invalidRequestRecord'))
  return value
}
export function saveLifecycleRequest(request: LifecycleRequest) {
  recoverySession.setItem(
    recoveryKey(request.ownerId, request.deckId, request.action),
    JSON.stringify(request)
  )
}
export function removeLifecycleRequest(ownerId: string, deckId: string, action: LifecycleAction) {
  recoverySession.removeItem(recoveryKey(ownerId, deckId, action))
}
/**
 * 当前账号留有待核对原请求的操作，以“文稿标识:操作”表示。
 * 存储读不了时按没有处理，由操作窗口自己拦住新请求。
 */
export function unsettledLifecycleRequests(ownerId: string) {
  const prefix = ownerPrefix(ownerId)
  try {
    return new Set(
      recoverySession
        .keys()
        .filter((key) => key.startsWith(prefix))
        .map((key) => key.slice(prefix.length))
    )
  } catch {
    return new Set<string>()
  }
}
/**
 * 永久删除已经完成而回执丢失时，服务器列表里已没有这份文稿。
 * 从本地记录里找出这些文稿的快照，只用来提供“核对永久删除”的入口。
 */
export function pendingPurgeSnapshots(ownerId: string, listed: Deck[]) {
  const snapshots: Deck[] = []
  for (const key of recoverySession.keys()) {
    if (!key.startsWith(ownerPrefix(ownerId)) || !key.endsWith(':purge')) continue
    try {
      const pending = JSON.parse(recoverySession.getItem(key)!) as LifecycleRequest
      const snapshot = pending.deckSnapshot
      if (
        pending.ownerId === ownerId &&
        pending.action === 'purge' &&
        snapshot?.ownerId === ownerId &&
        snapshot.id === pending.deckId &&
        !publicValidator.check('Deck', snapshot).length &&
        !listed.some((deck) => deck.id === snapshot.id)
      )
        snapshots.push(snapshot)
    } catch {
      /* 损坏的本地记录不能构造可操作文稿。 */
    }
  }
  return snapshots
}
export function clearDeckLifecycleRecovery(ownerId: string) {
  for (const key of recoverySession.keys()) {
    if (key.startsWith(ownerPrefix(ownerId))) recoverySession.removeItem(key)
  }
}
