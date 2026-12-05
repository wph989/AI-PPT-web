import { translate } from './messages'
import { ref, shallowRef, type ShallowRef } from 'vue'
import type { Deck } from '@aippt/protocol/types'
import { api, isOutcomeUnknown } from '../shared/api'

/** 读取文稿当前状态；返回的不是这份文稿或不属于当前账号时不采用。 */
export async function readOwnedDeck(deckId: string, ownerId: string) {
  const { data } = await api.request<Deck>(`/decks/${deckId}`, { schema: 'Deck' })
  if (data.id !== deckId || data.ownerId !== ownerId)
    throw new Error(translate('decks.ownerMismatch'))
  return data
}

/**
 * 写入失败后能否丢弃原请求、让用户重新发起：只有服务器确实没有执行时才可以。
 * 核对中的失败，或已有迹象表明原请求执行过（mayHaveRun），一律保留原身份，避免重复执行。
 */
export const canDiscardRequest = (failure: unknown, mayHaveRun: boolean) =>
  !mayHaveRun && !isOutcomeUnknown(failure)

interface RequestStore<T> {
  /** 读取并校验落盘的原请求；没有记录返回null，记录无法辨认时抛错。 */
  read(): T | null
  save(request: T): void
  remove(): void
}

/**
 * 带幂等身份的写入在本地保留的原请求：发出前落盘，结果未知时留着供核对，
 * 成功或服务器明确没有执行后才丢弃。刷新、换页后重新打开窗口，仍按原键和原正文核对。
 */
export function useStoredRequest<T extends object>(store: RequestStore<T>) {
  // 泛型下 shallowRef 的返回类型推不出具体形状，这里写明。
  const pending = shallowRef<T | null>(null) as ShallowRef<T | null>,
    /** 本地记录无法辨认：既不能核对也不能另发新请求，否则存储损坏会变成重复执行。 */
    unreadable = ref(false)
  /** 找回上次未确认的请求。 */
  function restore() {
    try {
      pending.value = store.read()
    } catch {
      unreadable.value = true
    }
    return pending.value
  }
  /** 发出前落盘；存不下时返回false，此时不得发送。 */
  function begin(request: T) {
    try {
      store.save(request)
    } catch {
      return false
    }
    pending.value = request
    return true
  }
  /** 原请求有了进展（例如拿到受理回执）：更新落盘内容。 */
  function update(request: T) {
    store.save(request)
    pending.value = request
  }
  /** 结果已经确定：丢弃原请求。 */
  function discard() {
    store.remove()
    pending.value = null
  }
  return { pending, unreadable, restore, begin, update, discard }
}
