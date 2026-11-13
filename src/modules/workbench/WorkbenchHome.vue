<template>
  <section class="design-page workbench-home" aria-labelledby="workbench-title">
    <PageHeader
      id="workbench-title"
      title="创作工作台"
      description="从一个想法开始，或继续打磨你的演示文稿。"
      ><template #actions
        ><ElButton @click="emit('navigate', 'library')"
          >全部文稿<AppIcon name="arrow" /></ElButton></template
    ></PageHeader>
    <section class="creation-workspace" aria-label="创建演示文稿">
      <ElTabs v-model="creationMode" class="creation-mode-tabs">
        <ElTabPane name="ai"
          ><template #label><AppIcon name="magic" />AI 创作</template></ElTabPane
        >
        <ElTabPane name="blank"
          ><template #label><AppIcon name="file" />空白文稿</template></ElTabPane
        >
        <ElTabPane name="import"
          ><template #label><AppIcon name="upload" />导入 PPTX</template></ElTabPane
        >
      </ElTabs>
      <div v-show="creationMode === 'ai'" class="creation-columns">
        <div class="creation-form">
          <h2 id="creation-title">你想做一份怎样的演示？</h2>
          <p class="muted">描述主题、面向的听众，以及希望传达的重点。</p>
          <label class="sr-only" for="creation-topic">演示主题</label>
          <ElInput
            ref="topicInput"
            id="creation-topic"
            v-model="topic"
            type="textarea"
            :autosize="{ minRows: 5, maxRows: 8 }"
            :disabled="busy || !!pending || invalidRecovery"
            maxlength="20000"
            placeholder="例如：为管理团队制作一份季度经营汇报，围绕业务进展、关键问题和下一步计划展开。"
          />
          <div class="suggestions" aria-label="创作示例">
            <span>快速填入</span
            ><ElButton
              v-for="suggestion in suggestions"
              :key="suggestion"
              text
              :disabled="busy || !!pending || invalidRecovery"
              @click="selectSuggestion(suggestion)"
              >{{ suggestion }}</ElButton
            >
          </div>
          <div v-if="pending?.sourceConflict" class="design-notice" role="status">
            <p>当前文稿已有不同的来源设置，请核对后确认是否使用本次选择。</p>
            <p v-if="conflictPolicy">
              当前范围：{{ conflictPolicy.knowledgeBaseIds.length }} 个知识库、{{
                conflictPolicy.sourceVersionIds.length
              }}
              个资料版本；{{
                conflictPolicy.mode === 'mixed' ? '允许联网来源' : '仅使用所选资料'
              }}。
            </p>
          </div>
          <ElAlert
            v-if="error"
            :title="error"
            type="error"
            :closable="false"
            show-icon
            role="alert"
          />
          <p v-if="pending" role="status" class="muted">原请求尚未确认，核对将复用原文稿身份。</p>
          <p v-if="pending?.sourceRejected" role="status">
            所选资料未被接受，可重新选择或移除；已创建的文稿会继续复用。
          </p>
          <div class="creation-submit-row">
            <p id="creation-availability" class="availability">
              {{
                canCreate
                  ? '先进入文稿工作区，再确认生成要求。'
                  : '当前账号尚未获得完整创作权限，请联系工作区管理员。'
              }}{{ !canSaveSources ? '保存资料范围需要文稿编辑和来源读取权限。' : '' }}
            </p>
            <ElButton
              type="primary"
              size="large"
              :loading="busy"
              :disabled="
                busy ||
                !canCreate ||
                !canSaveSources ||
                invalidRecovery ||
                (!pending && !topic.trim())
              "
              @click="start"
              aria-describedby="creation-availability"
              >{{
                busy
                  ? '正在受理…'
                  : pending?.sourceConflict
                    ? '确认使用所选资料范围'
                    : pending
                      ? '核对原创作请求'
                      : '开始创作'
              }}<AppIcon name="arrow"
            /></ElButton>
          </div>
        </div>
        <aside class="creation-resources" aria-labelledby="creation-resources-title">
          <h3 id="creation-resources-title">创作资料</h3>
          <p class="muted">结合你的知识，让内容更有依据。</p>
          <ElButton
            class="source-picker-button"
            :aria-label="
              '＋ 添加资料或知识库' + (sourceCount ? '（已选 ' + sourceCount + '）' : '')
            "
            :disabled="
              busy || (!!pending && !pending.sourceRejected) || invalidRecovery || !canChooseSources
            "
            aria-haspopup="dialog"
            @click="openSources"
            ><AppIcon name="plus" />添加资料或知识库</ElButton
          >
          <p v-if="sourceCount" class="selected-sources" role="status">
            <ElTag effect="plain">{{ libraries.length }} 个知识库</ElTag
            ><ElTag effect="plain">{{ attachments.length }} 个资料版本</ElTag
            ><ElButton
              link
              :disabled="busy || (!!pending && !pending.sourceRejected)"
              @click="clearSources"
              >移除全部资料</ElButton
            >
          </p>
          <p v-else class="resource-hint">
            {{
              canChooseSources
                ? '可选择整个知识库，也可只使用指定资料。'
                : '选择资料需要知识库、资料与资产读取权限。'
            }}
          </p>
          <div class="template-entry">
            <h3>需要统一版式？</h3>
            <p class="muted">选择个人或团队模板，建立文稿的视觉起点。</p>
            <ElButton link @click="emit('navigate', 'templates')"
              ><AppIcon name="layout" />浏览模板<AppIcon name="arrow" /></ElButton
            ><ElButton v-if="canImportTemplate" link @click="openImport"
              ><AppIcon name="upload" />导入品牌模板</ElButton
            >
          </div>
        </aside>
      </div>
      <div v-show="creationMode === 'blank'" class="creation-alternative">
        <AppIcon name="file" />
        <div>
          <h2>从一张空白画布开始</h2>
          <p class="muted">创建文稿后，在 PPTist 中编辑页面、文字、图表和图片。</p>
          <ElButton
            type="primary"
            :disabled="!session.me?.personalActions.includes('deck.create')"
            @click="emit('createBlank', $event)"
            >创建空白文稿<AppIcon name="arrow"
          /></ElButton>
        </div>
      </div>
      <div v-show="creationMode === 'import'" class="creation-alternative">
        <AppIcon name="upload" />
        <div>
          <h2>继续完善已有演示</h2>
          <p class="muted">上传 .pptx 文件，检查导入结果后保存到你的文稿。</p>
          <ElUpload
            accept=".pptx"
            :auto-upload="false"
            :show-file-list="false"
            :on-change="pickDeckImport"
            :disabled="!session.me?.personalActions.includes('deck.create')"
            ><ElButton
              id="home-import-trigger"
              type="primary"
              :disabled="!session.me?.personalActions.includes('deck.create')"
              >选择 PPTX 文件</ElButton
            ></ElUpload
          >
        </div>
      </div>
    </section>
    <section class="recent-section" aria-labelledby="recent-title">
      <DeckOverview
        recent
        @open="emit('open', $event)"
        @import-file="(file, trigger) => emit('importFile', file, trigger)"
        ><template #heading><h2 id="recent-title">最近文稿</h2></template
        ><template #browse
          ><ElButton link @click="emit('navigate', 'library')"
            >查看全部<AppIcon name="arrow" /></ElButton></template
      ></DeckOverview>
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
        <ElButton native-type="button" :disabled="sourceLocked" @click="closeSources"
          >关闭</ElButton
        >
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
        <ElButton
          class="primary"
          native-type="button"
          :disabled="sourceLocked"
          @click="closeSources"
          type="primary"
        >
          确认选择
        </ElButton>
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
import {
  ElAlert,
  ElButton,
  ElInput,
  ElTabPane,
  ElTabs,
  ElTag,
  ElUpload,
  type UploadFile,
} from 'element-plus'
import PageHeader from '../ui/PageHeader.vue'
import AppIcon from '../ui/AppIcon.vue'
const creationMode = ref('ai')
const topicInput = ref<InstanceType<typeof ElInput>>()
async function focusAiCreation() {
  // 全局入口可能重入已挂载的工作台，先显示 AI 表单才能正确交接焦点并保留主题。
  creationMode.value = 'ai'
  await nextTick()
  topicInput.value?.focus()
}
defineExpose({ focusAiCreation })
function pickDeckImport(file: UploadFile) {
  if (!file.raw || !file.name.toLowerCase().endsWith('.pptx')) {
    importNotice.value = '请选择 PPTX 格式的演示文稿。'
    return
  }
  emit('importFile', file.raw, document.getElementById('home-import-trigger') as HTMLElement)
}
const emit = defineEmits<{
  createBlank: [event: MouseEvent]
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
.creation-workspace {
  overflow: hidden;
  background: #fff;
  border: 1px solid var(--ui-border);
  border-radius: 10px;
}
.creation-mode-tabs {
  padding: 0 28px;
}
.creation-mode-tabs :deep(.el-tabs__header) {
  margin: 0;
}
.creation-mode-tabs :deep(.el-tabs__item) {
  height: 58px;
  gap: 8px;
}
.creation-mode-tabs :deep(.el-tabs__content) {
  display: none;
}
.creation-columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(250px, 28%);
}
.creation-form {
  min-width: 0;
  padding: 28px;
}
.creation-form h2 {
  font-size: 22px;
  margin-bottom: 6px;
}
.creation-form > .muted {
  margin-bottom: 20px;
}
.creation-form :deep(.el-textarea__inner) {
  padding: 15px 16px;
  font-size: 16px;
  line-height: 1.8;
  background: #fcfdff;
}
.suggestions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin-top: 10px;
  color: var(--ui-muted);
  font-size: 13px;
}
.suggestions .el-button {
  padding: 7px 9px;
  font-size: 13px;
}
.creation-submit-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--ui-border);
}
.creation-submit-row .availability {
  margin: 0;
  max-width: 48ch;
  color: var(--ui-muted);
  font-size: 13px;
  line-height: 1.7;
}
.creation-resources {
  min-width: 0;
  padding: 28px 24px;
  border-left: 1px solid var(--ui-border);
  background: #fbfcfe;
}
.creation-resources h3 {
  font-size: 16px;
  margin-bottom: 7px;
}
.creation-resources .muted {
  font-size: 13px;
}
.source-picker-button {
  width: 100%;
  margin-top: 7px;
}
.resource-hint {
  margin-top: 12px;
  color: var(--ui-muted);
  font-size: 13px;
  line-height: 1.8;
}
.selected-sources {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}
.template-entry {
  display: grid;
  justify-items: start;
  gap: 8px;
  padding-top: 24px;
  margin-top: 28px;
  border-top: 1px solid var(--ui-border);
}
.template-entry h3,
.template-entry p {
  margin: 0;
}
.template-entry .el-button {
  font-size: 13px;
}
.creation-alternative {
  display: flex;
  align-items: flex-start;
  gap: 24px;
  min-height: 330px;
  padding: 54px 40px;
}
.creation-alternative > .app-icon {
  width: 42px;
  height: 42px;
  color: var(--ui-brand);
}
.creation-alternative .el-button {
  margin-top: 18px;
}
.recent-section {
  margin-top: 34px;
}
.source-selection-dialog {
  width: min(1100px, calc(100vw - 100px));
}
.source-management-dialog {
  width: calc(100vw - 100px);
}
.source-selection-dialog footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  margin-top: 22px;
  padding-top: 18px;
  border-top: 1px solid var(--ui-border);
}
</style>
