import { translate } from './messages'
import { ref, watch, type Ref } from 'vue'
import type {
  AgentMissingDecision,
  MessageAccepted,
  Task,
  WorkspaceSnapshot,
} from '@aippt/protocol/types'
import { indexElements } from '@aippt/protocol/model'
import { api, isOutcomeUnknown } from '../shared/api'
import { recoverySession } from '../shared/recovery-storage'
import { sourcePolicyRecoveryKey } from '../knowledge/source-policy-recovery'
import type { ConversationAttachment } from './conversation-attachments'
import type { PendingMessage, TemplateSelection } from './conversation-recovery'
import { isTaskFinished } from './task-state'

interface MessageSendingOptions {
  deckId: string
  ownerId(): string | undefined
  /** 工作区处于激活状态；停用后只保存受理身份，不再发起核对。 */
  active(): boolean
  canRead(): boolean
  canWrite(): boolean
  editorUnsettled(): boolean
  canReadTasks(): boolean
  /** 工作区读取的代次；失效后的失败不再呈现。 */
  generation(): number
  snapshot: Ref<WorkspaceSnapshot | null>
  /** 当前绑定的创作任务及其资源范围。 */
  task: {
    acceptedTaskId: Ref<string | null>
    taskWorkspaceId: Ref<string | null | undefined>
    task: Ref<Task | null>
    decisions: Ref<AgentMissingDecision[]>
    decisionError: Ref<string>
    accept(taskId: string, workspaceId: string | null | undefined): void
    restart(): void
  }
  error: Ref<string>
  notice: Ref<string>
  failure(value: unknown): void
  refresh(): Promise<void>
  /** 原请求身份、草稿和附件随会话恢复记录一起保存。 */
  persist(): void
  /** 新消息已受理，消息流回到末尾。 */
  onAccepted(): void
}

/**
 * 消息发送：草稿、附件、待提案模板，以及结果未知时保留的原请求身份。
 * 先把完整请求落到恢复记录再发出；只有服务器明确没有执行时才释放原幂等键。
 */
export function useMessageSending(options: MessageSendingOptions) {
  const { deckId, snapshot, error, notice } = options
  const { acceptedTaskId, taskWorkspaceId, task, decisions, decisionError } = options.task
  const draft = ref(''),
    pageId = ref<string>(),
    attachments = ref<ConversationAttachment[]>([]),
    templateSelection = ref<TemplateSelection | null>(null)
  const pending = ref<PendingMessage | null>(null),
    outgoing = ref<{ id?: string; text: string } | null>(null),
    sending = ref(false)
  const taskRunning = () => !!task.value && !isTaskFinished(task.value)

  async function retry() {
    if (!pending.value || sending.value || !options.canWrite()) return
    const command = pending.value,
      current = options.generation()
    sending.value = true
    error.value = ''
    notice.value = ''
    outgoing.value = { text: command.body.text }
    try {
      const result = (
        await api.request<MessageAccepted>(`/decks/${deckId}/messages`, {
          method: 'POST',
          body: command.body,
          idempotencyKey: command.key,
          workspaceId: command.workspaceId,
          schema: 'MessageAccepted',
        })
      ).data
      // 即使用户离开视图，已受理身份仍须保存；不可用新键重发同一消息。
      pending.value = null
      // 服务端还会从文稿模板和整库选择解析团队，没显式传范围时按受理计划核对。
      const policy = snapshot.value?.sourcePolicy.policy
      const inferred =
        snapshot.value?.deck.templateVersionId ||
        policy?.knowledgeBaseIds.length ||
        policy?.sourceVersionIds.length
      options.task.accept(result.taskId, command.workspaceId ?? (inferred ? undefined : null))
      outgoing.value = { id: result.messageId, text: command.body.text }
      if (!command.body.respondsToDecisionId || draft.value === command.body.text) draft.value = ''
      if (!command.body.respondsToDecisionId) attachments.value = []
      if (!command.body.respondsToDecisionId) templateSelection.value = null
      options.persist()
      // 停用或失去读取资格时不在这里发起核对，重新激活或恢复权限时会补上；
      // 其余情况即使期间重新读取过工作区，也必须接上新任务，否则输入区会一直等待任务核对。
      if (!options.active() || !options.canRead()) return
      options.onAccepted()
      // 新一轮的首次核对连同消息、提案和正文一起读取：发送状态不必等它，也不必先单独刷新一遍。
      if (options.canReadTasks()) options.task.restart()
      else void options.refresh()
    } catch (value) {
      // 网络失败、5xx、超时限流和协议不符的响应都不能证明未受理，保留原键、正文、目标与基准。
      if (!isOutcomeUnknown(value)) pending.value = null
      options.persist()
      if (current === options.generation() && options.active()) options.failure(value)
    } finally {
      sending.value = false
    }
  }
  /** 发送输入区的草稿；传入answer时改为回答助手提出的问题。 */
  async function send(answer?: { decision: AgentMissingDecision; text: string }) {
    if (
      !snapshot.value ||
      sending.value ||
      pending.value ||
      (acceptedTaskId.value && !task.value) ||
      (!(answer?.text ?? draft.value).trim() && !templateSelection.value) ||
      !options.canWrite()
    )
      return
    // 来源保存结果未知时沿原请求核对，不能用旧知识库范围开始新一轮创作。
    const ownerId = options.ownerId()
    if (ownerId && recoverySession.getItem(sourcePolicyRecoveryKey(ownerId, deckId))) {
      error.value = translate('知识库来源保存结果待核对，请打开知识库选择并完成原保存请求。')
      return
    }
    if (taskRunning() && taskWorkspaceId.value === undefined) {
      error.value = translate('正在核对原任务的资源范围，请稍后刷新会话。')
      return
    }
    if (
      taskRunning() &&
      templateSelection.value &&
      (templateSelection.value.workspaceId ?? null) !== taskWorkspaceId.value
    ) {
      error.value = translate('所选模板与当前任务的资源范围不同，请先结束当前任务。')
      return
    }
    // 任务以一个资源范围读取所有附件，个人范围也参与一致性判断。
    const attachmentScopes = answer
      ? []
      : [...new Set(attachments.value.map((item) => item.workspaceId ?? null))]
    if (attachmentScopes.length > 1) {
      error.value = translate('单条消息的附件须来自同一个范围，请移除其他范围的附件。')
      return
    }
    const attachmentWorkspaceId = attachmentScopes[0]
    if (
      taskRunning() &&
      attachmentWorkspaceId !== undefined &&
      attachmentWorkspaceId !== taskWorkspaceId.value
    ) {
      error.value = translate('所选附件与当前运行任务的资源范围不一致，请先结束当前任务。')
      return
    }
    if (
      templateSelection.value &&
      attachmentWorkspaceId !== undefined &&
      (templateSelection.value.workspaceId ?? null) !== attachmentWorkspaceId
    ) {
      error.value = translate('所选附件与待应用模板的资源范围不一致，请先调整其中一项。')
      return
    }
    const model = snapshot.value.documentModel
    const selectedPage = answer ? undefined : pageId.value
    if (selectedPage && (!model.slideOrder.includes(selectedPage) || options.editorUnsettled())) {
      error.value = translate('scope.unavailable')
      return
    }
    if (selectedPage && templateSelection.value) {
      error.value = translate('scope.template')
      return
    }
    const workspaceId = taskRunning()
      ? taskWorkspaceId.value
      : (templateSelection.value?.workspaceId ?? attachmentWorkspaceId)
    const instruction =
      templateSelection.value && !answer
        ? translate(
            '请将整份文稿更换为模板版本 {value1}。保留原正文、来源、锁定对象和手工覆盖，先说明页面、固定元素、槽位及手调影响，生成提案供我预览确认。',
            { value1: templateSelection.value.versionId }
          )
        : ''
    const text = answer?.text ?? [instruction, draft.value].filter(Boolean).join('\n\n')
    if (text.length > 20000) {
      error.value = translate('template.tooLong')
      return
    }
    pending.value = {
      key: crypto.randomUUID(),
      ...(workspaceId ? { workspaceId } : {}),
      body: {
        clientMessageId: crypto.randomUUID(),
        text,
        ...(answer
          ? {
              respondsToDecisionId: answer.decision.decisionId,
              decisionBasisHash: answer.decision.basisHash,
            }
          : {}),
        // 意图由助手判断，写入范围由用户选择，核对请求时沿用原页面身份。
        intentHint: 'auto',
        attachmentIds: answer ? [] : attachments.value.map((item) => item.assetId),
        target: selectedPage ? { scope: 'page', pageIds: [selectedPage] } : { scope: 'deck' },
        basis: {
          contentRevision: model.contentRevision,
          // 冻结消息发送时的对象及关系基准；服务端仅保留实际补丁读取的对象，
          // 无关手改可以合并，目标变化仍必须返回冲突。
          elementRevisions: [...indexElements(model).values()]
            .filter(({ page }) => !selectedPage || page.slideId === selectedPage)
            .map(({ element }) => ({
              elementId: element.elementId,
              elementRevision: element.elementRevision,
            })),
          structureRevision: model.structureRevision,
          environmentRevision: model.environmentRevision,
        },
      },
    }
    options.persist()
    await retry()
  }
  async function answerDecision(decision: AgentMissingDecision, option: string) {
    if (
      decisionError.value ||
      !decisions.value.some(
        (entry) =>
          entry.decisionId === decision.decisionId && entry.basisHash === decision.basisHash
      )
    )
      return
    await send({ decision, text: option })
  }
  /** 模板和原文分别保存，用户清除选择后不会残留换模板指令。 */
  function chooseTemplate(versionId: string, workspaceId: string | undefined) {
    templateSelection.value = { versionId, workspaceId }
  }
  watch([draft, attachments, templateSelection, pageId], () => options.persist())
  return {
    pageId,
    draft,
    attachments,
    templateSelection,
    pending,
    outgoing,
    sending,
    send,
    retry,
    answerDecision,
    chooseTemplate,
  }
}
