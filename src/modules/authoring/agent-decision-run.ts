import { buildResumeArray, HttpAgent, type RunAgentParameters } from '@ag-ui/client'
import type { RunFinishedEvent } from '@ag-ui/core'
import type { MessageAccepted } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { api, ApiError } from '../shared/api'
import type { PendingMessage } from './conversation-recovery'

export interface AgentChoice {
  const: string
  title: string
}
export interface AgentQuestion {
  threadId: string
  decisionId: string
  message: string
  reason: string
  basisHash: string
  options: AgentChoice[]
  custom: { title: string; maxLength: number }
}
export type AgentAnswer = { decision: AgentQuestion; text: string; choice?: string }[]

function invalidResponse(): never {
  throw new ApiError(502, 'RESPONSE_INVALID', '无法核对提问或回答，请重新读取会话。', null)
}

async function run(
  deckId: string,
  threadId: string,
  workspaceId: string | undefined,
  key: string,
  params: RunAgentParameters
) {
  const path = `/decks/${deckId}/agent/decisions`
  const agent = new HttpAgent({
    url: `/api/v1${path}`,
    threadId,
    fetch: (_, init) => api.eventStream(path, init, { workspaceId, idempotencyKey: key }),
  })
  // 断流或收到别的线程的事件均不能清除本次提交记录。
  let finish: RunFinishedEvent | undefined
  await agent.runAgent(params, {
    onRunFinishedEvent({ event }) {
      if (event.threadId === threadId && event.runId === params.runId) finish = event
    },
  })
  if (!finish) invalidResponse()
  return finish
}

function isChoice(value: unknown): value is AgentChoice {
  return (
    !!value &&
    typeof value === 'object' &&
    'const' in value &&
    typeof value.const === 'string' &&
    !!value.const &&
    'title' in value &&
    typeof value.title === 'string' &&
    !!value.title.trim()
  )
}

function isCustom(value: unknown): value is {
  type: 'object'
  title: string
  properties: { text: { type: 'string'; maxLength: number } }
} {
  const branch = value as {
    type?: unknown
    title?: unknown
    properties?: { text?: { type?: unknown; maxLength?: unknown } }
  } | null
  const text = branch?.properties?.text
  return (
    branch?.type === 'object' &&
    typeof branch.title === 'string' &&
    !!branch.title.trim() &&
    text?.type === 'string' &&
    typeof text.maxLength === 'number' &&
    Number.isInteger(text.maxLength) &&
    text.maxLength > 0 &&
    text.maxLength <= 20000
  )
}

export async function readQuestions(
  deckId: string,
  threadId: string,
  workspaceId?: string
): Promise<AgentQuestion[]> {
  const runId = crypto.randomUUID()
  const { outcome } = await run(deckId, threadId, workspaceId, runId, { runId })
  if (outcome?.type === 'success') return []
  if (
    outcome?.type !== 'interrupt' ||
    !outcome.interrupts.length ||
    outcome.interrupts.length > 3 ||
    new Set(outcome.interrupts.map((item) => item.id)).size !== outcome.interrupts.length
  )
    invalidResponse()
  return outcome.interrupts.map((question) => {
    const schema: unknown = question.responseSchema?.oneOf
    const basisHash: unknown = question.metadata?.basisHash
    // AG-UI 透传 JSON Schema，未知结构不能作为生成授权。
    if (!Array.isArray(schema)) invalidResponse()
    const branches: unknown[] = schema
    const options = branches.filter(isChoice)
    const custom = branches.find(isCustom)
    if (
      !question.message?.trim() ||
      typeof basisHash !== 'string' ||
      !/^[a-f0-9]{64}$/.test(basisHash) ||
      !custom ||
      options.length + 1 !== branches.length ||
      !options.length ||
      options.length > 4 ||
      new Set(options.map((option) => option.const)).size !== options.length
    )
      invalidResponse()
    return {
      threadId,
      decisionId: question.id,
      message: question.message,
      reason: question.reason,
      basisHash,
      options,
      custom: { title: custom.title, maxLength: custom.properties.text.maxLength },
    }
  })
}

export async function resumeQuestion(deckId: string, command: PendingMessage) {
  const { body, answer } = command
  if (
    !answer?.items.length ||
    answer.items[0]?.id !== body.respondsToDecisionId ||
    answer.items[0]?.basisHash !== body.decisionBasisHash
  )
    invalidResponse()
  const resume = buildResumeArray(
    answer.items.map(({ id, reason }) => ({ id, reason })),
    Object.fromEntries(
      answer.items.map(({ id, basisHash, payload }) => [
        id,
        {
          status: 'resolved' as const,
          payload,
          metadata: { basisHash },
        },
      ])
    )
  )
  const event = await run(deckId, answer.threadId, command.workspaceId, command.key, {
    runId: body.clientMessageId,
    forwardedProps: { basis: body.basis },
    resume,
  })
  if (
    event.outcome?.type !== 'success' ||
    publicValidator.check('MessageAccepted', event.result).length ||
    event.result.taskId !== answer.threadId
  )
    invalidResponse()
  return event.result as MessageAccepted
}
