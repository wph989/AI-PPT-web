import { HttpAgent } from '@ag-ui/client'
import { EventType, type Message as AgentMessage } from '@ag-ui/core'
import type { Message } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { api } from '../shared/api'
import type { ConversationUpdate } from './stream'

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function project(item: AgentMessage, taskId: string) {
  let row: unknown
  if (item.role === 'activity' && item.activityType === 'tool' && record(item.content)) {
    row = { ...item.content, id: item.id, role: 'system' }
  } else if (
    (item.role === 'user' || item.role === 'assistant') &&
    typeof item.content === 'string' &&
    record(item.metadata?.pagecraft)
  ) {
    row = { ...item.metadata.pagecraft, id: item.id, role: item.role, text: item.content }
  }
  if (!record(row) || row.taskId !== taskId || publicValidator.check('Message', row).length) return
  return row as Message
}

/** 每次只订阅已受理的任务。SDK 负责 SSE、事件顺序和消息归并，页面只接收完整的可见版本。 */
export async function watchConversation(
  threadId: string,
  workspaceId: string | undefined,
  abortController: AbortController,
  receive: (update: ConversationUpdate, textOnly: boolean) => boolean
): Promise<boolean> {
  const runId = crypto.randomUUID()
  const path = '/tasks/' + threadId + '/events'
  const agent = new HttpAgent({
    url: '/api/v1' + path,
    threadId,
    fetch: (_, init) => api.eventStream(path, init, { workspaceId, idempotencyKey: runId }),
  })
  let started = false
  let baseline = false
  let revision = -1
  let finished = false
  let appended = false
  let changed = false
  const matches = (event: unknown) =>
    record(event) && event.threadId === threadId && event.runId === runId
  const reject = () => {
    abortController.abort()
    return { stopPropagation: true }
  }
  await agent.runAgent(
    { runId, abortController },
    {
      onEvent({ event }) {
        if (abortController.signal.aborted || finished) return reject()
        switch (event.type) {
          case EventType.RUN_STARTED:
            if (started || !matches(event)) return reject()
            started = true
            break
          case EventType.MESSAGES_SNAPSHOT:
            baseline = true
            changed = true
            break
          case EventType.TEXT_MESSAGE_CONTENT:
            appended = true
            break
          case EventType.TEXT_MESSAGE_START:
          case EventType.TEXT_MESSAGE_END:
          case EventType.ACTIVITY_SNAPSHOT:
            changed = true
            break
          case EventType.STATE_SNAPSHOT:
            break
          case EventType.RUN_FINISHED:
            if (!matches(event)) return reject()
            finished = true
            break
          case EventType.RUN_ERROR:
            finished = event.code === 'TASK_FAILED'
            break
          default:
            return reject()
        }
      },
      onStateSnapshotEvent({ event, messages }) {
        const notice: unknown = event.snapshot
        if (
          !started ||
          !baseline ||
          !record(notice) ||
          publicValidator.check('ChangeNotice', notice).length ||
          notice.kind !== 'resource.changed' ||
          notice.resourceId !== threadId ||
          typeof notice.revision !== 'number' ||
          notice.revision < revision
        )
          return reject()
        const rows: Message[] = []
        for (const message of messages) {
          const row = project(message, threadId)
          if (!row) return reject()
          rows.push(row)
        }
        if (!receive({ taskId: threadId, messages: rows }, appended && !changed)) return reject()
        revision = notice.revision
        appended = changed = false
      },
    }
  )
  return (
    !abortController.signal.aborted && finished && started && revision >= 0 && !changed && !appended
  )
}
