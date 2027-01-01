import type { AgentChatInput, AgentChatMessageInput, AgentOptions } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { recoverySession } from '@/modules/shared/recovery-storage'
import { isUuid } from '@/modules/shared/identity'
import type { ChatFile } from './options'

export interface ChatCommand {
  id: string
  key: string
  create?: AgentChatInput
  body: AgentChatMessageInput
  retryOf?: string
  afterMessageId?: string
  continueFrom?: string
}

export interface ComposerSnapshot {
  options: AgentOptions
  draft: string
  files: ChatFile[]
  pending?: ChatCommand
  branch?: { sourceId: string; replyId: string; create: AgentChatInput }
  failed?: string[]
}

const prefix = 'aippt:assistant:'
export function composerStorage(owner: string, workspace: string | undefined, thread: string) {
  const key = prefix + owner + ':' + (workspace ?? 'personal') + ':' + thread
  return {
    read(): ComposerSnapshot | undefined {
      const raw = recoverySession.getItem(key)
      if (!raw) return
      const state = JSON.parse(raw) as ComposerSnapshot
      const cmd = state.pending
      const branch = state.branch
      // 写入的不确定结果必须保留原始请求身份。存储损坏时不猜测 ID，也不自动另发。
      if (
        publicValidator.check('AgentOptions', state.options).length ||
        typeof state.draft !== 'string' ||
        !Array.isArray(state.files) ||
        state.files.length > 20 ||
        state.files.some((f) => !isUuid(f?.assetId) || typeof f.filename !== 'string') ||
        (state.failed &&
          (!Array.isArray(state.failed) || state.failed.some((s) => typeof s !== 'string'))) ||
        (branch &&
          (!!cmd ||
            !isUuid(branch.sourceId) ||
            branch.sourceId === thread ||
            !isUuid(branch.replyId) ||
            branch.create?.id !== thread ||
            branch.create.forkChatId ||
            publicValidator.check('AgentChatInput', branch.create).length)) ||
        (cmd &&
          (!isUuid(cmd.id) ||
            !isUuid(cmd.key) ||
            cmd.id !== thread ||
            (cmd.retryOf !== undefined && (!isUuid(cmd.retryOf) || !!cmd.create)) ||
            (cmd.afterMessageId !== undefined &&
              (!isUuid(cmd.afterMessageId) ||
                !!cmd.create ||
                !!cmd.retryOf ||
                !!cmd.continueFrom)) ||
            (cmd.continueFrom !== undefined &&
              (!isUuid(cmd.continueFrom) || !!cmd.create || !!cmd.retryOf)) ||
            publicValidator.check('AgentChatMessageInput', cmd.body).length ||
            (cmd.create &&
              (cmd.create.id !== cmd.id ||
                publicValidator.check('AgentChatInput', cmd.create).length))))
      ) {
        throw new Error('无法核对暂存的消息，请重新打开对话。')
      }
      return state
    },
    save(value: ComposerSnapshot) {
      recoverySession.setItem(key, JSON.stringify(value))
    },
    clear() {
      recoverySession.removeItem(key)
    },
  }
}

export function clearChatRecovery(owner: string) {
  for (const key of recoverySession.keys()) {
    if (key.startsWith(prefix + owner + ':') || key.startsWith('aippt:conversation:' + owner + ':'))
      recoverySession.removeItem(key)
  }
}

const guestKey = 'aippt:assistant:guest'

/** 登录交接只临时保留本标签页的访客输入。恢复后等待本人发送，既不带入账号私有附件也不自动执行。 */
export function saveGuestDraft(draft: string) {
  if (!draft.trim()) recoverySession.removeItem(guestKey)
  else recoverySession.setItem(guestKey, JSON.stringify({ draft, until: Date.now() + 15 * 60_000 }))
}
export function takeGuestDraft() {
  const raw = recoverySession.getItem(guestKey)
  if (!raw) return ''
  recoverySession.removeItem(guestKey)
  try {
    const data = JSON.parse(raw) as { draft: string; until: number }
    if (
      typeof data.draft === 'string' &&
      data.draft.length <= 20000 &&
      Number.isFinite(data.until) &&
      data.until > Date.now()
    )
      return data.draft
  } catch {
    return ''
  }
  return ''
}
