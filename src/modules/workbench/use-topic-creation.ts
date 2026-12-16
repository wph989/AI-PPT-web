import { translate } from './messages'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { DeckCreated, SourcePolicy, SourcePolicyRevision } from '@aippt/protocol/types'
import type { ConversationAttachment } from '../authoring/conversation-attachments'
import { conversationRecovery } from '../authoring/conversation-recovery'
import { useSession } from '../identity/session'
import { api, ApiError, isOutcomeUnknown, isDefinitiveRejection } from '../shared/api'
import { readGuestDraft, clearGuestDraft, saveGuestDraft } from '../identity/guest-draft'
import {
  clearTopicCreation,
  discardTopicRequest,
  type SelectedLibrary,
  type SelectedTemplate,
  readTopicCreation,
  readWorkbenchDraft,
  saveTopicCreation,
  saveWorkbenchDraft,
  type TopicCreation,
} from './topic-creation-recovery'

/** 进入创作要用到的全部权限：建稿、读稿、会话读写、模型调用和任务读取。 */
const creationActions = [
  'deck.create',
  'deck.read',
  'authoring.read',
  'authoring.write',
  'ai.use',
  'task.read',
]
const sourceActions = ['knowledge.read', 'source.read', 'asset.read']

/** 所选资料对应的来源设置：只使用选定的知识库和资料版本，不联网。 */
function selectedPolicy(request: TopicCreation): SourcePolicy {
  return {
    mode: 'selected_only',
    knowledgeBaseIds: (request.libraries ?? []).map((item) => item.id),
    sourceVersionIds: (request.attachments ?? []).map((item) => item.sourceVersionId),
    webSearch: false,
    knowledgeBaseImages: false,
    imageSearch: false,
    priority: ['user_material'],
  }
}
const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right)
/** 文稿上的来源设置是否就是这份选择。 */
function matches(value: SourcePolicy, policy: SourcePolicy) {
  return (
    value.mode === policy.mode &&
    !value.webSearch &&
    !value.imageSearch &&
    !value.knowledgeBaseImages &&
    same(value.knowledgeBaseIds, policy.knowledgeBaseIds) &&
    same(value.sourceVersionIds, policy.sourceVersionIds) &&
    same(value.priority, policy.priority)
  )
}

/**
 * 工作台的主题创作：建一份空白文稿 → 把所选资料存为它的来源设置 → 把主题交接给会话。
 * 每一步的原请求先落盘再发送，中断或结果未知后按原身份核对，不会为同一主题再建一份文稿；
 * 尚未提交的主题和资料选择随改随存，刷新后还在。
 */
export function useTopicCreation(open: (deckId: string) => void) {
  const session = useSession(),
    ownerId = session.me?.user.id ?? ''
  const allows = (actions: string[]) =>
    actions.every((action) => session.me?.personalActions.includes(action))
  const topic = ref(''),
    attachments = ref<ConversationAttachment[]>([]),
    libraries = ref<SelectedLibrary[]>([]),
    template = ref<SelectedTemplate>(),
    guestTopic = ref(readGuestDraft()?.topic ?? '')
  const sourceTeams = computed(
    () =>
      new Set(
        [...attachments.value, ...libraries.value].flatMap((item) =>
          item.workspaceId ? [item.workspaceId] : []
        )
      )
  )
  const teamConflict = computed(
    () =>
      sourceTeams.value.size > 1 ||
      (!!template.value &&
        sourceTeams.value.size > 0 &&
        !sourceTeams.value.has(template.value.workspaceId ?? '')) ||
      ((sourceTeams.value.size > 0 || !!template.value?.workspaceId) &&
        attachments.value.some((item) => !item.workspaceId))
  )
  const pending = ref<TopicCreation | null>(null),
    busy = ref(false),
    /** 本地的原请求记录读不出来：不能提交，也不能改动选择，先由用户核对文稿与任务。 */
    unreadable = ref(false),
    error = ref('')
  /** 文稿当前的来源设置与所选资料不同，等用户看过后确认；null 表示还没有读到。 */
  const conflictPolicy = ref<SourcePolicy | null>(null)
  let conflictRevision: number | null = null,
    active = true

  const canCreate = computed(
    () => !!ownerId && session.me?.user.id === ownerId && allows(creationActions)
  )
  const canChooseSources = computed(() => !!ownerId && allows(sourceActions))
  const sourceCount = computed(() => attachments.value.length + libraries.value.length)
  const canSaveSources = computed(
    () => !sourceCount.value || (canChooseSources.value && allows(['deck.edit']))
  )
  /** 主题此刻不能改：正在受理、原请求待核对，或本地记录读不出来。 */
  const topicLocked = computed(() => busy.value || !!pending.value || unreadable.value)
  /** 资料选择此刻不能改。资料被明确拒绝后可以重选，其余待核对的请求锁定原选择。 */
  const sourcesLocked = computed(
    () => busy.value || unreadable.value || (!!pending.value && !pending.value.sourceRejected)
  )
  const canStart = computed(
    () =>
      !busy.value &&
      canCreate.value &&
      canSaveSources.value &&
      !teamConflict.value &&
      !guestTopic.value &&
      !unreadable.value &&
      (!!pending.value || !!topic.value.trim())
  )
  const eligible = () => active && canCreate.value

  // 本地记录同步可读：首帧就按“待核对”或“可继续编辑”呈现（访客仅在本地输入与暂存草稿）。
  if (ownerId) {
    try {
      const saved = readTopicCreation(ownerId)
      pending.value = saved
      const restored = saved ?? readWorkbenchDraft(ownerId)
      if (restored) {
        topic.value = restored.topic
        attachments.value = restored.attachments ?? []
        libraries.value = restored.libraries ?? []
        template.value = restored.template
      }
    } catch (failure) {
      unreadable.value = true
      error.value = failure instanceof Error ? failure.message : translate('decks.topicReadFailed')
    }
  } else {
    topic.value = guestTopic.value
    guestTopic.value = ''
  }
  function resolveGuest(useGuest: boolean) {
    if (topicLocked.value) return
    if (useGuest) topic.value = guestTopic.value
    clearGuestDraft()
    guestTopic.value = ''
  }
  watch(
    [topic, attachments, libraries, template],
    () => {
      if (!active || unreadable.value || (session.me?.user.id ?? '') !== ownerId) return
      if (!ownerId) {
        if (!saveGuestDraft({ topic: topic.value }) && topic.value.trim())
          error.value = translate('decks.draftWriteFailed')
        return
      }
      try {
        const request = pending.value
        if (!request)
          saveWorkbenchDraft(ownerId, {
            topic: topic.value,
            attachments: attachments.value,
            libraries: libraries.value,
            template: template.value,
          })
        else if (request.sourceRejected) {
          // 资料被明确拒绝后重选：新的选择记进原请求，文稿身份不变。
          request.attachments = attachments.value
          request.libraries = libraries.value
          saveTopicCreation(request)
        }
      } catch {
        error.value = translate('decks.draftWriteFailed')
      }
    },
    { deep: true, flush: 'sync' }
  )
  if (ownerId && guestTopic.value) {
    if (pending.value) guestTopic.value = ''
    else if (!topic.value.trim() || topic.value === guestTopic.value) resolveGuest(true)
  }

  /** 按原幂等键建稿并记下文稿身份；期间账号或权限已变化时返回 null。 */
  async function createDeck(request: TopicCreation) {
    const { data } = await api.request<DeckCreated>('/decks', {
      method: 'POST',
      body: request.create.body,
      idempotencyKey: request.create.key,
      workspaceId: request.template?.workspaceId,
      schema: 'DeckCreated',
    })
    if (!eligible()) return null
    if (
      data.deck.ownerId !== ownerId ||
      data.deck.workspaceId !== null ||
      data.deck.templateVersionId !== (request.template?.versionId ?? null) ||
      data.initializationTaskId !== null
    )
      throw new Error(translate('decks.blankReceiptMismatch'))
    request.deckId = data.deck.id
    saveTopicCreation(request)
    return data.deck.id
  }
  /** 把所选资料存为文稿的来源设置；期间账号或权限已变化时返回 false。 */
  async function saveSources(request: TopicCreation, deckId: string) {
    if (!allows(['deck.edit'])) throw new Error(translate('decks.sourceEditPermission'))
    const current = (
      await api.request<SourcePolicyRevision>(`/decks/${deckId}/source-policy`, {
        schema: 'SourcePolicyRevision',
      })
    ).data
    if (!eligible()) return false
    if (current.deckId !== deckId) throw new Error(translate('decks.sourceDeckMismatch'))
    const policy = selectedPolicy(request)
    const workspaceId = Array.from(sourceTeams.value)[0]
    if (matches(current.policy, policy)) {
      return true
    }
    // 已创建文稿可能在另一窗口被改过；只有用户看过冲突后再次点击，才使用新修订。
    if (
      ((!request.sourceRequest && current.revision > 1) || request.sourceConflict) &&
      conflictRevision !== current.revision
    ) {
      request.sourceConflict = true
      conflictPolicy.value = current.policy
      conflictRevision = current.revision
      saveTopicCreation(request)
      throw new Error(translate('decks.sourceConflict'))
    }
    const replaying = !!request.sourceRequest && !request.sourceConflict
    if (!request.sourceRequest || request.sourceConflict) {
      request.sourceRequest = {
        version: 1,
        ownerId,
        deckId,
        key: crypto.randomUUID(),
        etag: `"${current.revision}"`,
        workspaceId,
        body: policy,
      }
      request.sourceConflict = false
    }
    // 来源和创建各自保留原请求；中断后先读当前设置核对，结果未知时只能重放原身份。
    saveTopicCreation(request)
    try {
      const result = (
        await api.request<SourcePolicyRevision>(`/decks/${deckId}/source-policies`, {
          method: 'POST',
          body: request.sourceRequest.body,
          idempotencyKey: request.sourceRequest.key,
          etag: request.sourceRequest.etag,
          workspaceId: request.sourceRequest.workspaceId ?? undefined,
          schema: 'SourcePolicyRevision',
        })
      ).data
      if (!eligible()) return false
      if (result.deckId !== deckId || !matches(result.policy, policy))
        throw new Error(translate('decks.sourceReceiptMismatch'))
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 412) {
        request.sourceConflict = true
        conflictPolicy.value = null
        saveTopicCreation(request)
      } else if (
        !replaying &&
        failure instanceof ApiError &&
        !isOutcomeUnknown(failure) &&
        ![401, 403].includes(failure.status)
      ) {
        // 服务器明确没有执行才允许改选；结果未知、会话或权限变化时仍锁定原键，不把重选变成重复命令。
        request.sourceRejected = true
        saveTopicCreation(request)
      }
      throw failure
    }
    return true
  }

  /** 提交主题；已有待核对的原请求时按原身份继续，不新建。 */
  async function start() {
    if (!canStart.value) return
    const replaying = !!pending.value
    if (!pending.value) {
      const text = topic.value.trim()
      pending.value = {
        ownerId,
        topic: text,
        template: template.value,
        attachments: attachments.value,
        libraries: libraries.value,
        create: {
          key: crypto.randomUUID(),
          body: {
            title: Array.from(text.split('\n')[0]!).slice(0, 160).join(''),
            ...(template.value
              ? { origin: 'template', templateVersionId: template.value.versionId }
              : { origin: 'blank' }),
          },
        },
      }
    } else if (pending.value.sourceRejected) {
      pending.value.attachments = attachments.value
      pending.value.libraries = libraries.value
      pending.value.sourceRequest = undefined
      pending.value.sourceRejected = false
    }
    busy.value = true
    error.value = ''
    try {
      const request = pending.value
      // 创建身份先落盘；交接会话前中断仍按原键核对，不再新建一份文稿。
      saveTopicCreation(request)
      const deckId = request.deckId ?? (await createDeck(request))
      if (!deckId) return
      if (
        (request.attachments?.length || request.libraries?.length) &&
        !(await saveSources(request, deckId))
      )
        return
      // 先把主题和资料交给会话；用户在会话里确认来源与整稿范围后才发起付费生成。
      conversationRecovery(ownerId, deckId).seed(request.topic, request.attachments ?? [])
      topic.value = ''
      attachments.value = []
      libraries.value = []
      template.value = undefined
      clearTopicCreation(ownerId)
      pending.value = null
      open(deckId)
    } catch (failure) {
      // 只有首次建稿明确被拒才释放原键。已有文稿和重放请求必须保留身份。
      if (eligible() && !replaying && !pending.value?.deckId && isDefinitiveRejection(failure)) {
        discardTopicRequest(ownerId)
        pending.value = null
      }
      if (eligible())
        error.value =
          failure instanceof Error ? failure.message : translate('decks.creationUnknown')
    } finally {
      if (active) busy.value = false
    }
  }
  function clearSources() {
    if (sourcesLocked.value) return
    attachments.value = []
    libraries.value = []
  }
  onBeforeUnmount(() => {
    active = false
  })

  return {
    topic,
    template,
    teamConflict,
    guestTopic,
    resolveGuest,
    attachments,
    libraries,
    pending,
    busy,
    error,
    conflictPolicy,
    canCreate,
    canChooseSources,
    canSaveSources,
    sourceCount,
    topicLocked,
    sourcesLocked,
    canStart,
    start,
    clearSources,
  }
}
