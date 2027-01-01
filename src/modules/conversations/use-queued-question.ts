import { computed, ref, shallowRef, watch } from 'vue'
import type { Message } from '@aippt/protocol/types'
import type { FollowUp } from '../authoring/use-conversation-task'

interface Conversation {
  messages: Message[]
  followUp?: FollowUp
  visible: boolean
}

interface Question {
  taskId: string
  messageId: string
  snapshot: string
}

/** 预约随当前页面结束。输入框仍是草稿的唯一来源，重开时只恢复内容，不能恢复自动发送意图。 */
export function useQueuedQuestion(
  conversation: Conversation,
  snapshot: () => unknown[] | undefined,
  send: (messageId: string) => void
) {
  const queued = shallowRef<Question>()
  const cancelled = ref(false)
  const current = computed(() => {
    const reply = conversation.followUp
    if (!conversation.visible || !reply) return
    const messages = conversation.messages
    // 任务成功可能先于最终正文。已中断的文字和普通工具进度不能充当可用回答。
    let delivered = false
    for (let index = messages.length - 1; index >= 0; index--) {
      const message = messages[index]!
      if (message.role !== 'user') {
        if (message.taskId === reply.taskId && reply.stage === 'ready') {
          const activity = message.activity
          delivered ||=
            message.role === 'assistant'
              ? !message.streaming &&
                !message.stopped &&
                !message.decision &&
                !!(message.proposal || message.text.trim())
              : activity?.status === 'completed' && !!(activity.file || activity.memory)
        }
        continue
      }
      if (message.taskId !== reply.taskId || (reply.stage === 'ready' && !delivered)) return
      return { taskId: reply.taskId, stage: reply.stage, messageId: message.id }
    }
    return undefined
  })
  const canQueue = computed(
    () => !queued.value && current.value?.stage === 'replying' && !!snapshot()
  )

  function queue() {
    const reply = current.value
    if (!reply || !canQueue.value) return
    cancelled.value = false
    queued.value = {
      taskId: reply.taskId,
      messageId: reply.messageId,
      snapshot: JSON.stringify(snapshot()),
    }
  }
  function cancel() {
    queued.value = undefined
    cancelled.value = true
  }
  // 服务端会在消息锁内再次核对先后顺序。这里先拦截当前标签页的选页、权限与输入变化。
  watch(
    [queued, current, () => (queued.value ? JSON.stringify(snapshot()) : undefined)],
    ([pending, reply, contents]) => {
      if (!pending) return
      if (
        pending.taskId !== reply?.taskId ||
        pending.messageId !== reply.messageId ||
        pending.snapshot !== contents
      ) {
        cancel()
        return
      }
      if (reply.stage !== 'ready') return
      queued.value = undefined
      send(pending.messageId)
    }
  )
  return { queued, cancelled, canQueue, queue, cancel }
}
