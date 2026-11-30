import { ref, type Ref } from 'vue'
import type { KnowledgeBase } from '@aippt/protocol/types'
import { ApiError, isDefinitiveRejection } from '../shared/api'
import {
  readKnowledgeCommand,
  removeKnowledgeCommand,
  saveKnowledgeCommand,
  type KnowledgeCommand,
} from './knowledge-command-recovery'

/**
 * 一个知识库上某一类写入的“原请求”：发包前冻结身份并落盘，结果不明时留着等核对，有结论后释放。
 * 批量操作、索引重建和删除知识库各用一份；什么情况算有结论由各自的流程判断。
 */
export function usePendingCommand<C extends KnowledgeCommand>(
  kind: C['kind'],
  knowledge: () => KnowledgeBase
) {
  const pending = ref(null) as Ref<C | null>
  // 原请求是否可能已经送达过：本页发出过，或者是从本地记录恢复的。
  let delivered = false
  return {
    pending,
    /** 读回上次留下的原请求，返回是否读到。记录读不出来时抛出，由调用方决定阻断还是丢弃。 */
    restore(ownerId: string) {
      const { id, workspaceId } = knowledge()
      const saved = ownerId ? readKnowledgeCommand(ownerId, id, kind, workspaceId) : null
      if (saved?.kind !== kind || saved.workspaceId !== workspaceId) return false
      pending.value = saved as C
      delivered = true
      return true
    },
    /** 删掉读不出来的记录：它已经不能用来核对原请求。 */
    discard(ownerId: string) {
      removeKnowledgeCommand({ ownerId, knowledgeId: knowledge().id, kind })
    },
    /** 发包前冻结请求身份；存不下时抛出，这时不能再发写请求。 */
    freeze(command: C) {
      saveKnowledgeCommand(command)
      pending.value = command
      delivered = false
    },
    /** 写回原请求的新进展，例如已经拿到受理回执。 */
    update(command: C) {
      saveKnowledgeCommand(command)
      pending.value = { ...command }
    },
    /** 即将发出原请求；返回这是不是它第一次发出。 */
    sending() {
      const first = !delivered
      delivered = true
      return first
    },
    /** 原请求已有结论（完成，或确认没有执行）：删除记录。 */
    release() {
      if (pending.value) removeKnowledgeCommand(pending.value)
      pending.value = null
      delivered = false
    },
    /** 换了账号：记录属于原账号，只从界面撤下，不删除。 */
    detach() {
      pending.value = null
      delivered = false
    },
  }
}

/**
 * 第一次发出就被服务器明确拒绝，或者请求根本没有发出：这次写入没有执行。
 * 重放时的失败证明不了这一点，原请求仍要留着等待核对。
 */
export const neverExecuted = (failure: unknown, first: boolean) =>
  first && failure instanceof ApiError && (failure.requestNotSent || isDefinitiveRejection(failure))
