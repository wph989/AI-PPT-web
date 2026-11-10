<template>
  <section class="workbench-home" aria-labelledby="workbench-title">
    <header class="workbench-heading">
      <div>
        <h1 id="workbench-title">今天，想讲一个什么故事？</h1>
        <p class="subcopy">从一个主题开始，或继续打磨已有的演示文稿。</p>
      </div>
    </header>

    <section class="creation-hero" aria-labelledby="creation-title">
      <div class="creation-form">
        <h2 id="creation-title">和 AI 一起，把想法变成演示</h2>
        <label class="sr-only" for="creation-topic">演示主题</label>
        <textarea
          id="creation-topic"
          v-model="topic"
          :disabled="busy || !!pending || invalidRecovery"
          maxlength="20000"
          rows="3"
          placeholder="例如：为团队制作一份 2026 品牌增长策略，重点分析市场机会与行动计划……"
        />
        <div class="creation-actions">
          <button
            class="text-action"
            :aria-label="`＋ 添加资料或知识库${sourceCount ? `（已选 ${sourceCount}）` : ''}`"
            type="button"
            :disabled="
              busy || (!!pending && !pending.sourceRejected) || invalidRecovery || !canChooseSources
            "
            aria-haspopup="dialog"
            aria-describedby="creation-availability"
            title="选择后会随主题一起交接到文稿会话"
            @click="openSources"
          >
            <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            添加资料或知识库{{ sourceCount ? `（已选 ${sourceCount}）` : '' }}
          </button>
          <button
            class="primary-action"
            type="button"
            :disabled="
              busy ||
              !canCreate ||
              !canSaveSources ||
              invalidRecovery ||
              (!pending && !topic.trim())
            "
            @click="start"
            aria-describedby="creation-availability"
          >
            {{
              busy
                ? '正在受理…'
                : pending?.sourceConflict
                  ? '确认使用所选资料范围'
                  : pending
                    ? '核对原创作请求'
                    : '开始创作'
            }}
            <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h14m-5-5 5 5-5 5" />
            </svg>
          </button>
        </div>
        <p id="creation-availability" class="availability">
          {{
            canCreate
              ? '进入会话后确认资料与生成范围，再发送主题开始生成。'
              : '当前账号尚未获得完整创作权限，请联系工作区管理员开通。'
          }}
          {{
            !canSaveSources
              ? '保存所选资料范围需要文稿编辑和来源读取权限。'
              : !canChooseSources
                ? '选择资料需要知识库、资料和资产读取权限。'
                : ''
          }}
        </p>
        <p v-if="sourceCount" class="selected-sources" role="status">
          已选 {{ libraries.length }} 个知识库、{{ attachments.length }} 个资料版本
          <button
            type="button"
            class="text-action"
            :disabled="busy || (!!pending && !pending.sourceRejected)"
            @click="clearSources"
          >
            移除全部资料
          </button>
        </p>
        <div v-if="pending?.sourceConflict" class="design-notice" role="status">
          当前文稿已有不同的来源设置，请核对后确认是否使用首页选择。
          <p v-if="conflictPolicy">
            当前范围：{{ conflictPolicy.knowledgeBaseIds.length }} 个知识库、{{
              conflictPolicy.sourceVersionIds.length
            }}
            个资料版本；{{ conflictPolicy.mode === 'mixed' ? '允许联网来源' : '仅使用所选资料' }}。
          </p>
        </div>
        <p v-if="pending" role="status">原请求尚未确认，核对将复用原文稿身份。</p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <p v-if="pending?.sourceRejected" role="status">
          所选资料未被接受，可重新选择或移除；已创建的文稿会继续复用。
        </p>
        <div class="suggestions" aria-label="创作示例">
          <span>试试这些</span>
          <button
            v-for="suggestion in suggestions"
            :key="suggestion"
            type="button"
            :disabled="busy || !!pending || invalidRecovery"
            @click="selectSuggestion(suggestion)"
          >
            {{ suggestion }}
          </button>
        </div>
      </div>
    </section>

    <nav class="quick-actions" aria-label="创作快捷入口">
      <button @click="$emit('navigate', 'templates')">
        <span aria-hidden="true"
          ><svg viewBox="0 0 24 24">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="M3 10h18M10 10v10" /></svg></span
        ><span><strong>从模板开始</strong><small>让每一页保持品牌一致</small></span
        ><span aria-hidden="true">→</span>
      </button>
      <button
        :disabled="
          busy || (!!pending && !pending.sourceRejected) || invalidRecovery || !canChooseSources
        "
        @click="openSources"
      >
        <span aria-hidden="true"
          ><svg viewBox="0 0 24 24">
            <path
              d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Zm0 0v15"
            /></svg></span
        ><span
          ><strong>用我的知识创作</strong
          ><small>{{
            canChooseSources ? '选择资料或整个知识库' : '需要知识库、资料与资产读取权限'
          }}</small></span
        ><span aria-hidden="true">→</span>
      </button>
      <button
        :disabled="!canImportTemplate"
        :title="canImportTemplate ? '上传本地PPTX品牌模板' : '需要个人模板读取、创建及资产上传权限'"
        @click="openImport"
      >
        <span aria-hidden="true"
          ><svg viewBox="0 0 24 24"><path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5" /></svg></span
        ><span
          ><strong>导入品牌模板</strong
          ><small>{{
            canImportTemplate ? '上传本地PPTX，建立品牌模板' : '需要模板与资产上传权限'
          }}</small></span
        ><span aria-hidden="true">→</span>
      </button>
    </nav>

    <section class="recent-section" aria-labelledby="recent-title">
      <DeckOverview
        recent
        @open="emit('open', $event)"
        @import-file="(file, trigger) => emit('importFile', file, trigger)"
      >
        <template #heading><h2 id="recent-title">最近的演示文稿</h2></template>
        <template #browse
          ><button class="text-action" type="button" @click="$emit('navigate', 'library')">
            查看全部 →
          </button></template
        >
      </DeckOverview>
    </section>
    <p v-if="importNotice" role="status">{{ importNotice }}</p>
    <TemplateImportPanel
      v-if="importOpen"
      @close="closeImport"
      @accepted="importNotice = `模板已受理验证，任务 ${$event.taskId}`"
    />
    <dialog
      v-if="sourceOpen"
      ref="sourceDialog"
      class="resource-dialog source-selection-dialog"
      :class="{ 'source-management-dialog': sourceExpanded }"
      aria-labelledby="source-selection-title"
      @cancel.prevent="closeSources"
    >
      <header>
        <div>
          <h2 id="source-selection-title" ref="sourceHeading" tabindex="-1">添加资料或知识库</h2>
          <p class="muted">选择整个知识库或已解析的原件版本，也可上传资料后等待解析。</p>
        </div>
        <button type="button" :disabled="sourceLocked" @click="closeSources">关闭</button>
      </header>
      <ConversationAttachments
        v-model="attachments"
        v-model:selected-libraries="libraries"
        initially-open
        :disabled="busy || (!!pending && !pending.sourceRejected)"
        @locked="sourceLocked = $event"
        @management-open="sourceExpanded = $event"
      />
      <footer>
        <span class="muted"
          >已选择 {{ libraries.length }} 个知识库、{{ attachments.length }} 个资料版本</span
        >
        <button class="primary" type="button" :disabled="sourceLocked" @click="closeSources">
          确认选择
        </button>
      </footer>
    </dialog>
  </section>
</template>

<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'
import type { DeckCreated, SourcePolicy, SourcePolicyRevision } from '@aippt/protocol/types'
import type { ConversationAttachment } from '../authoring/conversation-attachments'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import {
  clearTopicCreation,
  readTopicCreation,
  saveTopicCreation,
  readWorkbenchDraft,
  workbenchDraftKey,
  type TopicCreation,
} from './topic-creation-recovery'
import DeckOverview from './DeckOverview.vue'
const emit = defineEmits<{
  navigate: [view: 'library' | 'templates' | 'knowledge']
  open: [deckId: string]
  importFile: [file: File, trigger: HTMLElement]
}>()
const session = useSession(),
  ownerId = session.me!.user.id
const TemplateImportPanel = defineAsyncComponent(
  () => import('../templates/TemplateImportPanel.vue')
)
const ConversationAttachments = defineAsyncComponent(
  () => import('../authoring/ConversationAttachments.vue')
)
const importOpen = ref(false),
  importNotice = ref('')
const attachments = ref<ConversationAttachment[]>([])
const libraries = ref<{ id: string; name: string }[]>([])
const sourceCount = computed(() => attachments.value.length + libraries.value.length)
const canSaveSources = computed(
  () =>
    !sourceCount.value ||
    (canChooseSources.value && session.me?.personalActions.includes('deck.edit'))
)
const conflictPolicy = ref<SourcePolicy | null>(null)
let conflictRevision: number | null = null
const sourceOpen = ref(false),
  sourceLocked = ref(false),
  sourceExpanded = ref(false),
  sourceDialog = ref<HTMLDialogElement>(),
  sourceHeading = ref<HTMLElement>()
let sourceTrigger: HTMLElement | null = null
let importTrigger: HTMLElement | null = null
function openImport(event: Event) {
  if (!canImportTemplate.value) return
  importTrigger = event.currentTarget as HTMLElement
  importOpen.value = true
}
function closeImport() {
  importOpen.value = false
  void nextTick(() => importTrigger?.focus())
}
function selectSuggestion(suggestion: string) {
  topic.value = suggestion
  document.getElementById('creation-topic')?.focus()
}
const canChooseSources = computed(() =>
  ['knowledge.read', 'source.read', 'asset.read'].every((action) =>
    session.me?.personalActions.includes(action)
  )
)
function openSources(event: Event) {
  if (
    !canChooseSources.value ||
    busy.value ||
    invalidRecovery.value ||
    (pending.value && !pending.value.sourceRejected)
  )
    return
  sourceTrigger = event.currentTarget as HTMLElement
  sourceOpen.value = true
  void nextTick(() => {
    sourceDialog.value?.showModal()
    sourceHeading.value?.focus()
  })
}
function clearSources() {
  if (busy.value || invalidRecovery.value || (pending.value && !pending.value.sourceRejected))
    return
  attachments.value = []
  libraries.value = []
}
function closeSources() {
  if (sourceLocked.value) return
  sourceDialog.value?.close()
  sourceOpen.value = false
  sourceExpanded.value = false
  void nextTick(() => sourceTrigger?.focus())
}
watch(canChooseSources, (allowed) => {
  if (!allowed && sourceOpen.value) {
    sourceLocked.value = false
    closeSources()
  }
})
const topic = ref('')
const suggestions = ['品牌策略', '产品发布', '工作汇报']
const canCreate = computed(
  () =>
    session.me?.user.id === ownerId &&
    ['deck.create', 'deck.read', 'authoring.read', 'authoring.write', 'ai.use', 'task.read'].every(
      (action) => session.me!.personalActions.includes(action)
    )
)
// 快捷入口沿模板页的真实业务权限判断，不把管理员身份当作业务授权旁路。
const canImportTemplate = computed(() =>
  ['template.read', 'template.create', 'asset.create', 'asset.owner'].every((action) =>
    session.me?.personalActions.includes(action)
  )
)
const pending = ref<TopicCreation | null>(null),
  busy = ref(false),
  invalidRecovery = ref(false),
  error = ref('')
let active = true
const eligible = () => active && canCreate.value
onMounted(() => {
  try {
    pending.value = readTopicCreation(ownerId)
    if (pending.value) {
      topic.value = pending.value.topic
      attachments.value = pending.value.attachments ?? []
      libraries.value = pending.value.libraries ?? []
    } else {
      const saved = readWorkbenchDraft(ownerId)
      if (saved) {
        topic.value = saved.topic
        attachments.value = saved.attachments
        libraries.value = saved.libraries
      }
    }
  } catch (failure) {
    invalidRecovery.value = true
    error.value = failure instanceof Error ? failure.message : '无法读取原主题创作请求。'
  }
})
watch(
  [topic, attachments, libraries],
  () => {
    if (!active || session.me?.user.id !== ownerId || invalidRecovery.value) return
    try {
      if (pending.value) {
        if (pending.value.sourceRejected) {
          pending.value.attachments = attachments.value
          pending.value.libraries = libraries.value
          saveTopicCreation(pending.value)
        }
        return
      }
      if (!topic.value && !sourceCount.value) sessionStorage.removeItem(workbenchDraftKey(ownerId))
      else
        sessionStorage.setItem(
          workbenchDraftKey(ownerId),
          JSON.stringify({
            topic: topic.value,
            attachments: attachments.value,
            libraries: libraries.value,
          })
        )
    } catch {
      error.value = '无法保存工作台草稿，请检查浏览器存储后再继续。'
    }
  },
  { deep: true }
)
async function start() {
  if (busy.value || !eligible() || !canSaveSources.value || invalidRecovery.value) return
  if (!pending.value) {
    const text = topic.value.trim()
    if (!text) return
    pending.value = {
      ownerId,
      topic: text,
      attachments: attachments.value,
      libraries: libraries.value,
      create: {
        key: crypto.randomUUID(),
        body: { title: Array.from(text).slice(0, 160).join(''), origin: 'blank' },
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
    if (!request.deckId) {
      const { data } = await api.request<DeckCreated>('/decks', {
        method: 'POST',
        body: request.create.body,
        idempotencyKey: request.create.key,
        schema: 'DeckCreated',
      })
      if (!eligible()) return
      if (
        data.deck.ownerId !== ownerId ||
        data.deck.workspaceId !== null ||
        data.initializationTaskId !== null
      )
        throw new Error('创建回执与个人空白文稿不一致。')
      request.deckId = data.deck.id
      saveTopicCreation(request)
    }
    if (request.attachments?.length || request.libraries?.length) {
      if (!session.me?.personalActions.includes('deck.edit'))
        throw new Error('保存资料范围需要文稿编辑权限。')
      const current = (
        await api.request<SourcePolicyRevision>(`/decks/${request.deckId}/source-policy`, {
          schema: 'SourcePolicyRevision',
        })
      ).data
      if (!eligible()) return
      if (current.deckId !== request.deckId) throw new Error('来源设置与当前文稿不一致。')
      const policy: SourcePolicy = {
        mode: 'selected_only',
        knowledgeBaseIds: (request.libraries ?? []).map((item) => item.id),
        sourceVersionIds: (request.attachments ?? []).map((item) => item.sourceVersionId),
        webSearch: false,
        knowledgeBaseImages: false,
        imageSearch: false,
        priority: ['user_material'],
      }
      const matches = (value: SourcePolicy) =>
        value.mode === policy.mode &&
        !value.webSearch &&
        !value.imageSearch &&
        !value.knowledgeBaseImages &&
        JSON.stringify(value.knowledgeBaseIds) === JSON.stringify(policy.knowledgeBaseIds) &&
        JSON.stringify(value.sourceVersionIds) === JSON.stringify(policy.sourceVersionIds) &&
        JSON.stringify(value.priority) === JSON.stringify(policy.priority)
      if (!matches(current.policy)) {
        // 已创建文稿可能在另一窗口被改过；只有用户看过冲突后再次点击，才使用新修订。
        if (
          ((!request.sourceRequest && current.revision > 1) || request.sourceConflict) &&
          conflictRevision !== current.revision
        ) {
          request.sourceConflict = true
          conflictPolicy.value = current.policy
          conflictRevision = current.revision
          saveTopicCreation(request)
          throw new Error('资料范围已变化，请核对当前设置后确认。')
        }
        const replaying = !!request.sourceRequest && !request.sourceConflict
        if (!request.sourceRequest || request.sourceConflict) {
          request.sourceRequest = {
            version: 1,
            ownerId,
            deckId: request.deckId,
            key: crypto.randomUUID(),
            etag: `"${current.revision}"`,
            body: policy,
          }
          request.sourceConflict = false
        }
        // 来源和创建各自保留原请求；中断后先GET核对，结果未知时只能重放原身份。
        saveTopicCreation(request)
        try {
          const result = (
            await api.request<SourcePolicyRevision>(`/decks/${request.deckId}/source-policies`, {
              method: 'POST',
              body: request.sourceRequest.body,
              idempotencyKey: request.sourceRequest.key,
              etag: request.sourceRequest.etag,
              schema: 'SourcePolicyRevision',
            })
          ).data
          if (!eligible()) return
          if (result.deckId !== request.deckId || !matches(result.policy))
            throw new Error('资料范围保存回执与选择不一致，请核对原请求。')
        } catch (failure) {
          if (failure instanceof ApiError && failure.status === 412) {
            request.sourceConflict = true
            conflictPolicy.value = null
            saveTopicCreation(request)
          } else if (
            failure instanceof ApiError &&
            !replaying &&
            failure.status >= 400 &&
            failure.status < 500 &&
            ![401, 403, 408, 429].includes(failure.status)
          ) {
            // 明确拒绝允许修改选择，未知结果仍锁定原键，不能把重选变成重复命令。
            request.sourceRejected = true
            saveTopicCreation(request)
          }
          throw failure
        }
      }
    }
    const conversationKey = `aippt:conversation:${ownerId}:${request.deckId}`
    // P01先交接草稿到会话；用户确认来源与整稿范围后才允许发起付费生成。
    if (!sessionStorage.getItem(conversationKey))
      sessionStorage.setItem(
        conversationKey,
        JSON.stringify({
          pending: null,
          taskId: null,
          draft: request.topic,
          attachments: request.attachments ?? [],
          targetPage: '',
          intent: 'generate',
        })
      )
    clearTopicCreation(ownerId)
    pending.value = null
    topic.value = ''
    attachments.value = []
    libraries.value = []
    emit('open', request.deckId)
  } catch (failure) {
    // 明确拒绝也保留已创建文稿的身份；不得为同一主题悄悄再建一份空稿。
    if (eligible())
      error.value = failure instanceof Error ? failure.message : '创作结果尚未确认，请核对原请求。'
  } finally {
    if (active) busy.value = false
  }
}
onBeforeUnmount(() => {
  active = false
  sourceDialog.value?.close()
})
</script>

<style scoped>
.workbench-home {
  width: 100%;
  padding: 32px var(--workspace-gutter) 40px;
}
.workbench-heading {
  margin-bottom: 24px;
}
.workbench-heading h1 {
  margin: 0 0 10px;
  font-size: 32px;
  letter-spacing: -0.03em;
}
.subcopy {
  color: #52647d;
  margin: 0;
}
.creation-hero {
  border: 1px solid #dce4f2;
  border-radius: 14px;
  background: #fff;
}
.creation-form {
  padding: 24px;
}
.creation-form h2 {
  font-size: 18px;
  margin: 0 0 16px;
}
.creation-form textarea {
  display: block;
  width: 100%;
  min-height: 112px;
  resize: vertical;
  padding: 14px 16px;
  background: #f8faff;
  border-color: #dce4f2;
  border-radius: 8px;
  line-height: 1.7;
}
.creation-actions,
.suggestions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
}
.creation-actions {
  justify-content: space-between;
}
.quiet-button,
.text-action {
  border: 0;
  background: transparent;
  color: #3157d5;
  padding: 8px 0;
}
.primary-action {
  background: #3157d5;
  border-color: #3157d5;
  color: white;
  min-width: 140px;
}
.primary-action:hover:enabled {
  background: #2649bd;
  color: white;
}
.suggestions {
  padding-top: 16px;
  border-top: 1px solid #edf0f6;
  color: #52647d;
  font-size: 14px;
}
.suggestions button {
  min-height: 32px;
  padding: 4px 12px;
  font-size: 14px;
  background: #f4f6fb;
  border-color: transparent;
  color: #52647d;
}
/* 资源入口使用工具行，避免与主要创作区域形成三张同权重卡片。 */
.quick-actions {
  display: flex;
  align-items: stretch;
  flex-wrap: wrap;
  gap: 8px;
  margin: 16px 0 32px;
}
.quick-actions button {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 12px;
  padding: 12px 16px;
  border: 1px solid transparent;
  background: transparent;
  text-align: left;
  min-width: 240px;
}
.quick-actions button:hover:enabled {
  background: #eaf0ff;
}
.quick-actions button > span:first-child {
  color: #3157d5;
  flex-shrink: 0;
}
.quick-actions strong {
  font-size: 15px;
  font-weight: 500;
}
.quick-actions svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.quick-actions small {
  display: block;
  margin-top: 3px;
  font-size: 13px;
  color: #52647d;
  white-space: normal;
}
.quick-actions button > span:last-child {
  margin-left: auto;
}
.recent-section h2 {
  margin: 0;
  font-size: 21px;
}
.availability {
  margin: 12px 0 0;
  font-size: 14px;
  color: #52647d;
  line-height: 1.7;
}

.source-selection-dialog {
  width: min(760px, calc(100vw - 80px));
}
.source-management-dialog {
  width: min(1160px, calc(100vw - 80px));
}
.source-selection-dialog > header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
}
.source-selection-dialog > header h2 {
  margin: 0;
  overflow-wrap: anywhere;
}
.source-selection-dialog > header > div {
  min-width: 0;
}
.source-selection-dialog > footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid #e1e7ef;
}
.source-selection-dialog :deep(.attachment-picker) {
  margin: 0;
  border: 0;
  padding: 0;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
