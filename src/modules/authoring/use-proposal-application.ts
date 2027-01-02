import { translate } from './messages'
import { ref, type Ref } from 'vue'
import type {
  DocumentOperationReceipt,
  Proposal,
  ProposalApplicationInput,
} from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api, ApiError, isOutcomeUnknown } from '../shared/api'
import { recoverySession } from '../shared/recovery-storage'

export const proposalStatusNames: Record<Proposal['status'], string> = {
  get preparing() {
    return translate('准备中')
  },
  get awaiting_confirmation() {
    return translate('待确认')
  },
  get applying() {
    return translate('应用中')
  },
  get applied() {
    return translate('已应用')
  },
  get dismissed() {
    return translate('已放弃')
  },
  get stale() {
    return translate('已失效')
  },
  get failed() {
    return translate('失败')
  },
}

/** 结果尚未确认的提案应用；核对完成前保留原操作身份。 */
export interface PendingProposal {
  messageId: string
  body: ProposalApplicationInput
  key: string
  etag?: string
}

interface ProposalApplicationOptions {
  deckId(): string
  canApply(): boolean
  scopeParam(): { workspaceId?: string }
  beforeApply(): Promise<void>
  /** 待核对的操作身份随会话恢复记录一起保存。 */
  persist(): void
  notice: Ref<string>
  error: Ref<string>
  failure(value: unknown): void
  refresh(): Promise<void>
  loadProposals(): Promise<unknown>
}

export interface ReviewedProposal {
  etag: string
  candidateSha256: string
}

// 列表只含摘要。读取和确认使用同一个消息身份，切换文稿或提案变更后不能沿用旧画面。
export async function readProposal(proposal: Proposal, workspaceId?: string) {
  const { data, etag } = await api.request<Proposal>(
    '/messages/' + proposal.messageId + '/proposal',
    {
      schema: 'Proposal',
      workspaceId,
    }
  )
  if (
    data.id !== proposal.id ||
    data.messageId !== proposal.messageId ||
    data.deckId !== proposal.deckId ||
    data.revision !== proposal.revision ||
    data.status !== 'awaiting_confirmation'
  )
    throw new Error(translate('提案目标已经变化，请重新生成修改提案。'))
  if (!etag) throw new Error(translate('提案缺少版本标识，请重新读取后再确认。'))
  return { data, etag }
}

/** 提案的确认应用与放弃：操作身份、持久回执核对和手工操作序号都在这里维护。 */
export function useProposalApplication(options: ProposalApplicationOptions) {
  const session = useSession()
  const pendingProposal = ref<PendingProposal | null>(null),
    proposalBusy = ref<string | null>(null)
  const sequenceKey = () => `aippt:authoring-operation:${session.me?.user.id}:${options.deckId()}`
  function nextOperationContext() {
    const key = sequenceKey()
    const saved = Number(recoverySession.getItem(key) ?? '0')
    const clientInstanceId = recoverySession.getItem(`${key}:client`) ?? crypto.randomUUID()
    recoverySession.setItem(`${key}:client`, clientInstanceId)
    const clientSequence = Number.isSafeInteger(saved) && saved >= 0 ? saved + 1 : 1
    return { clientInstanceId, clientSequence, undoGroupId: crypto.randomUUID() }
  }
  const settleSequence = (command: PendingProposal) =>
    recoverySession.setItem(sequenceKey(), String(command.body.manualContext!.clientSequence))
  const readReceipt = async (command: PendingProposal) =>
    (
      await api.request<DocumentOperationReceipt>(
        `/document-operations/${command.body.operationId}`,
        { schema: 'DocumentOperationReceipt', ...options.scopeParam() }
      )
    ).data
  function verify(command: PendingProposal, receipt: DocumentOperationReceipt) {
    if (
      receipt.deckId !== options.deckId() ||
      receipt.operationId !== command.body.operationId ||
      receipt.origin !== 'userAi' ||
      !receipt.manualContext ||
      receipt.manualContext.clientInstanceId !== command.body.manualContext?.clientInstanceId ||
      receipt.manualContext.clientSequence !== command.body.manualContext?.clientSequence
    )
      throw new Error('提案回执与原操作不一致。')
    settleSequence(command)
    pendingProposal.value = null
    options.persist()
  }

  // 应用成功但响应丢失时，提案已从待确认列表消失，仍须核对并推进本标签页序号。
  async function reconcileProposal() {
    const command = pendingProposal.value
    if (!command) return
    try {
      const receipt = await readReceipt(command)
      if (pendingProposal.value !== command) return
      verify(command, receipt)
      if (receipt.status === 'rejected') options.error.value = receipt.error.message
    } catch (failure) {
      if (!(failure instanceof ApiError && failure.status === 404)) options.failure(failure)
    }
  }

  async function applyProposal(proposal: Proposal, preview?: ReviewedProposal) {
    if (
      proposalBusy.value ||
      !options.canApply() ||
      (pendingProposal.value && pendingProposal.value.messageId !== proposal.messageId)
    )
      return
    proposalBusy.value = proposal.id
    options.error.value = ''
    let created = false
    const deckId = options.deckId()
    try {
      await options.beforeApply()
      if (!options.canApply() || deckId !== options.deckId()) return
      if (!pendingProposal.value) {
        // 确认前会先保存手改，重读候选以核对用户刚才看到的版本。
        const { data, etag } = await readProposal(proposal, options.scopeParam().workspaceId)
        if (
          preview &&
          (preview.etag !== etag || data.preview?.candidateSha256 !== preview.candidateSha256)
        )
          throw new Error(translate('修改内容已变化，请重新预览后再应用。'))
        if (options.deckId() !== deckId || !options.canApply()) return
        const body: ProposalApplicationInput = {
          operationId: crypto.randomUUID(),
          confirmed: true,
          ...(preview ? { candidateSha256: preview.candidateSha256 } : {}),
          basis: proposal.basis,
          manualContext: nextOperationContext(),
        }
        pendingProposal.value = {
          messageId: proposal.messageId,
          body,
          key: `proposal-${body.operationId}`,
          etag,
        }
        options.persist()
        created = true
      }
      const command = pendingProposal.value
      // 响应丢失先读持久回执；404后仍复用原操作ID，不能用新ID再次修改正文。
      // 本次才生成的操作不会有回执，直接提交。
      let receipt: DocumentOperationReceipt | null = null
      if (!created)
        try {
          receipt = await readReceipt(command)
        } catch (value) {
          if (!(value instanceof ApiError && value.status === 404)) throw value
        }
      if (!receipt && !command.etag) {
        // 旧恢复记录先查回执；确实未受理时补读版本，仍保留原摘要、正文与操作身份。
        const { etag } = await api.request<Proposal>(`/messages/${command.messageId}/proposal`, {
          schema: 'Proposal',
          ...options.scopeParam(),
        })
        if (!etag) throw new Error(translate('提案缺少版本标识，请重新读取后再确认。'))
        command.etag = etag
        options.persist()
      }
      if (options.deckId() !== deckId || !options.canApply()) return
      receipt ??= (
        await api.request<DocumentOperationReceipt>(
          `/messages/${proposal.messageId}/proposal/applications`,
          {
            method: 'POST',
            body: command.body,
            idempotencyKey: command.key,
            etag: command.etag,
            schema: 'DocumentOperationReceipt',
            ...options.scopeParam(),
          }
        )
      ).data
      if (options.deckId() !== deckId || command !== pendingProposal.value) return
      verify(command, receipt)
      options.notice.value =
        receipt.status === 'committed'
          ? translate('提案已应用。')
          : translate('提案未应用：{value1}', { value1: receipt.error.message })
      await options.refresh()
    } catch (value) {
      if (options.deckId() !== deckId) return
      if (!isOutcomeUnknown(value)) {
        // 409可能已持久拒绝并消耗序号，仍先查询回执后再释放原操作身份。
        const command = pendingProposal.value
        if (command) {
          try {
            const receipt = await readReceipt(command)
            if (options.deckId() !== deckId || command !== pendingProposal.value) return
            verify(command, receipt)
            options.notice.value =
              receipt.status === 'committed'
                ? translate('原提案操作已应用。')
                : receipt.error.message
            pendingProposal.value = null
          } catch (check) {
            if (check instanceof ApiError && check.status === 404) pendingProposal.value = null
          }
        }
        options.persist()
      }
      options.failure(value)
      if (isOutcomeUnknown(value) && pendingProposal.value) await reconcileProposal()
      await options.loadProposals()
    } finally {
      proposalBusy.value = null
    }
  }
  async function dismissProposal(proposal: Proposal) {
    if (proposalBusy.value || !options.canApply() || pendingProposal.value) return
    proposalBusy.value = proposal.id
    try {
      const { etag } = await api.request<Proposal>(`/messages/${proposal.messageId}/proposal`, {
        schema: 'Proposal',
        ...options.scopeParam(),
      })
      if (!etag) throw new Error(translate('提案缺少版本标识，请重新读取后再放弃。'))
      await api.request(`/messages/${proposal.messageId}/proposal/dismissals`, {
        method: 'POST',
        body: {},
        ...options.scopeParam(),
        idempotencyKey: `dismiss-${proposal.id}-${crypto.randomUUID()}`,
        etag,
      })
      await options.loadProposals()
    } catch (value) {
      options.failure(value)
    } finally {
      proposalBusy.value = null
    }
  }
  return {
    pendingProposal,
    reconcileProposal,
    proposalBusy,
    applyProposal,
    dismissProposal,
  }
}
