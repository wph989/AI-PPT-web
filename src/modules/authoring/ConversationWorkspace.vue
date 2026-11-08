<template>
  <section
    :class="['design-page', 'conversation-workspace', { editing: editorOpen }]"
    :aria-labelledby="editorOpen ? 'editor-title' : 'conversation-title'"
  >
    <header v-show="!editorOpen" class="design-heading">
      <div>
        <p class="eyebrow">{{ editorOpen ? '页序 / PAGECRAFT' : 'PAGECRAFT / 文稿会话' }}</p>
        <h1 id="conversation-title">{{ snapshot?.deck.title ?? '读取文稿…' }}</h1>
      </div>
      <div class="row-actions">
        <button v-if="snapshot && canEditDocument" :disabled="editorOpen" @click="openEditor">
          在线编辑
        </button>
        <button
          v-if="snapshot && !canEditDocument && canRunQuality"
          :disabled="!snapshot.deck.currentVersionId || editorUnsettled || loading"
          :title="qualityHeaderTitle"
          @click="openQualityCheck($event.currentTarget as HTMLElement)"
        >
          内容检查
        </button>
        <button
          v-if="snapshot && canEditDocument"
          :disabled="
            editorOpen || sending || !!pending || snapshot.writeControl.mode !== 'editable'
          "
          @click="openTemplatePicker"
        >
          更换模板
        </button>
        <button :disabled="loading" @click="refresh">刷新会话</button
        ><button
          v-if="snapshot && canExport"
          @click="openExport($event.currentTarget as HTMLElement)"
        >
          导出 PPTX</button
        ><button @click="returnToLibrary">返回文稿列表</button>
      </div>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!canRead" role="status">当前账号没有文稿会话读取权限。</p>
    <p v-else-if="loading && !snapshot" role="status">正在恢复文稿与会话…</p>
    <div v-else-if="snapshot" :class="['conversation-columns', { 'editor-open': editorOpen }]">
      <section class="design-card conversation-panel" aria-label="对话记录">
        <div v-if="editorOpen" class="editor-side-tabs" role="tablist" aria-label="编辑侧面板">
          <button
            v-for="tab in sideTabs"
            :key="tab"
            role="tab"
            :id="`side-tab-${tab}`"
            :aria-controls="`side-panel-${tab}`"
            :tabindex="sideTab === tab ? 0 : -1"
            :aria-selected="sideTab === tab"
            @keydown="tabKeydown($event, (index) => (sideTab = sideTabs[index]))"
            @click="sideTab = tab"
          >
            {{ tab }}
          </button>
        </div>
        <div
          v-show="!editorOpen || sideTab === 'AI助手'"
          id="side-panel-AI助手"
          :role="editorOpen ? 'tabpanel' : undefined"
          :aria-labelledby="editorOpen ? 'side-tab-AI助手' : undefined"
          class="conversation-history"
        >
          <h2>与你一起梳理表达</h2>
          <p class="muted">可以问答或提交修改提案；页面草稿在后台生成，采用成功后才算已保存。</p>
          <ol class="message-list">
            <li v-for="message in messages" :key="message.id" :class="message.role">
              <header>
                <strong>{{ roles[message.role] }}</strong
                ><time :datetime="message.createdAt">{{ date(message.createdAt) }}</time>
              </header>
              <p>{{ message.text }}</p>
              <p v-if="message.proposal" class="muted">
                提案状态：{{ proposalNames[message.proposal.status] }}
              </p>
            </li>
          </ol>
          <p v-if="!messages.length && !loading" class="muted">
            还没有对话。可以先说明这份文稿的目标与受众。
          </p>
          <div v-if="task" class="task-status" role="status">
            <strong>{{ taskNames[task.state] }}</strong>
            <p v-if="task.error" class="error">{{ task.error.message }}</p>
            <p v-if="task.waitReason === 'external_reconciliation'">
              模型请求结果待核对，系统不会重复发送该请求。
            </p>
            <p v-if="task.progress.pageProgress">
              已保存 {{ task.progress.pageProgress.adoptedPages }} /
              {{ task.progress.pageProgress.plannedPages }} 页 · 待转换
              {{ task.progress.pageProgress.awaitingConversionPages }} 页 · 失败
              {{ task.progress.pageProgress.failedPages }} 页
            </p>
            <p v-if="task.waitReason === 'frontend_conversion'">
              后台已保存草稿，正在等待页面转换。
            </p>
            <p v-else-if="task.waitReason === 'user_decision'">
              请回答下方问题，助手将继续本次任务。
            </p>
            <p v-else-if="!terminal(task)">任务将在后台继续；可在任务与队列中查看详情和控制。</p>
          </div>
          <section
            v-if="decisions.length || decisionError"
            class="proposal-panel"
            aria-label="助手待确认问题"
          >
            <h3>需要你的决定</h3>
            <p v-if="decisionError" class="error" role="alert">{{ decisionError }}</p>
            <article v-for="decision in decisions" :key="decision.decisionId" class="proposal-card">
              <p>{{ decision.message }}</p>
              <div class="row-actions">
                <button
                  v-for="option in decision.options"
                  :key="option"
                  :disabled="sending || !!pending || !canWrite || loading || !!decisionError"
                  @click="answerDecision(decision, option)"
                >
                  {{ option }}
                </button>
              </div>
              <p class="muted">也可以在下方补充新的要求；新要求会取代当前问题。</p>
            </article>
          </section>
          <p v-if="pending" role="status" class="pending-notice">
            上次消息受理结果待确认。原消息和目标已保留，核对完成后才能发送新指令。
          </p>
          <section v-if="proposals.length" class="proposal-panel" aria-labelledby="proposal-title">
            <header class="proposal-header">
              <div>
                <h3 id="proposal-title">待确认提案</h3>
                <p class="muted">提案只会提交受限差异，应用前会再次核对当前文稿基准。</p>
              </div>

              <button :disabled="proposalLoading" @click="loadProposals">刷新提案</button>
            </header>
            <article v-for="proposal in proposals" :key="proposal.id" class="proposal-card">
              <div class="proposal-card-header">
                <strong>{{ proposal.summary }}</strong>
                <span :class="['proposal-status', proposal.status]">{{
                  proposalNames[proposal.status]
                }}</span>
              </div>
              <p class="muted">
                {{
                  proposal.impact === 'high'
                    ? '高影响操作，需要确认。'
                    : '低影响操作，仍需确认后写入。'
                }}
              </p>
              <details>
                <summary>查看修改范围与内容（{{ proposal.patches.length }} 项）</summary>
                <p class="muted">
                  目标：{{
                    proposal.target.scope === 'deck'
                      ? '整份文稿'
                      : proposal.target.scope === 'page'
                        ? '指定页面'
                        : '指定对象'
                  }}
                  · 基准修订 {{ proposal.basis.contentRevision }}
                </p>
                <pre class="proposal-changes">{{ JSON.stringify(proposal.patches, null, 2) }}</pre>
              </details>
              <ProposalPreviewPanel
                v-if="proposal.status === 'awaiting_confirmation'"
                :key="`${proposal.id}:${proposal.revision}`"
                :proposal="proposal"
                :disabled="!canApply || !!proposalBusy || !!pendingProposal"
                @ready="(preview) => (proposalPreviews[proposal.id] = preview)"
              />
              <div
                v-if="
                  proposal.status === 'awaiting_confirmation' ||
                  pendingProposal?.messageId === proposal.messageId
                "
                class="row-actions"
              >
                <button
                  class="primary"
                  :disabled="
                    !!proposalBusy ||
                    !canApply ||
                    (!pendingProposal && !proposalPreviews[proposal.id]) ||
                    (!!pendingProposal && pendingProposal.messageId !== proposal.messageId)
                  "
                  @click="applyProposal(proposal)"
                >
                  {{
                    proposalBusy === proposal.id
                      ? '正在应用…'
                      : pendingProposal?.messageId === proposal.messageId
                        ? '核对并完成原操作'
                        : '确认应用'
                  }}
                </button>
                <button
                  :disabled="!!proposalBusy || !canApply || !!pendingProposal"
                  @click="dismissProposal(proposal)"
                >
                  放弃提案
                </button>
              </div>
            </article>
          </section>
          <p v-if="pendingProposal" class="pending-notice" role="status">
            提案应用结果尚未确认，已保留原操作身份；核对完成后才能应用其他提案。
          </p>
          <p v-if="editorOpen && editorUnsettled" class="pending-notice" role="status">
            画布尚有未确认编辑，请先保存正文，再确认应用提案。
          </p>
        </div>
        <div v-show="!editorOpen || sideTab === 'AI助手'" class="conversation-composer">
          <form @submit.prevent="send">
            <label for="conversation-target">本次对话目标</label>
            <select id="conversation-target" v-model="targetPage" :disabled="!!pending || sending">
              <option value="">整份文稿</option>
              <option
                v-for="(id, index) in snapshot.documentModel.slideOrder"
                :key="id"
                :value="id"
              >
                第 {{ index + 1 }} 页
              </option>
            </select>
            <details class="message-options">
              <summary>
                消息附件<span v-if="attachments.length"> · 已选 {{ attachments.length }} 个</span>
              </summary>
              <ConversationAttachments v-model="attachments" :disabled="!!pending || sending" />
            </details>
            <!-- 创作方式影响发送语义，不能与低频附件一起折叠隐藏。 -->
            <label for="conversation-intent">本次创作方式</label>
            <select id="conversation-intent" v-model="intent" :disabled="!!pending || sending">
              <option value="explain">问答与讨论</option>
              <option value="outline_only">先生成大纲</option>
              <option value="generate">整稿生成</option>
              <option value="revise">修改所选范围</option>
            </select>
            <p v-if="intent === 'generate'" class="muted">
              整稿生成期间正文只读；发送前请在资料区确认来源范围。
            </p>
            <p v-if="templateSelection" class="muted" role="status">
              待提案模板：{{ templateSelection.versionId }} ·
              {{ templateSelection.workspaceId ? '团队模板' : '个人模板'
              }}<button
                type="button"
                :disabled="!!pending || sending"
                @click="templateSelection = null"
              >
                清除模板选择
              </button>
            </p>
            <label for="conversation-input">消息</label>
            <textarea
              id="conversation-input"
              v-model="draft"
              rows="4"
              maxlength="20000"
              :disabled="!!pending || sending"
              placeholder="例如：这份文稿的叙事是否清晰？"
            />
            <div class="row-actions">
              <button
                v-if="pending"
                class="primary"
                type="button"
                :disabled="sending || !canWrite"
                @click="retry"
              >
                核对上次消息
              </button>
              <button
                v-else
                class="primary"
                :disabled="
                  sending || loading || !canWrite || !draft.trim() || (!!acceptedTaskId && !task)
                "
              >
                {{ sending ? '正在发送…' : task && !terminal(task) ? '追加要求' : '发送消息' }}
              </button>
              <span v-if="!canWrite" class="muted">当前账号没有创作或模型使用权限。</span>
            </div>
          </form>
        </div>
        <section
          v-show="editorOpen && sideTab === '对象'"
          class="editor-side-content"
          id="side-panel-对象"
          role="tabpanel"
          aria-labelledby="side-tab-对象"
          aria-label="对象属性"
        >
          <div id="editor-object-tools"></div>
          <p v-if="snapshot.writeControl.mode !== 'editable'" role="status">
            生成期间对象属性只读。
          </p>
        </section>
        <section
          v-show="editorOpen && sideTab === '资料'"
          class="editor-side-content"
          id="side-panel-资料"
          role="tabpanel"
          aria-labelledby="side-tab-资料"
          aria-label="简报、大纲与来源设置"
        >
          <div class="row-actions">
            <button :disabled="loading" @click="refresh">刷新会话</button>
          </div>
          <div id="editor-document-tools"></div>
        </section>
      </section>
      <aside v-if="editorOpen" class="design-card embedded-editor-panel" aria-label="在线编辑器">
        <EditorWorkspace
          ref="editorWorkspace"
          :embedded="true"
          :deck-id="deckId"
          :trigger="editorTrigger"
          :server-revision="snapshot.documentModel.contentRevision"
          :can-export="canExport"
          :deck-version-id="snapshot.deck.currentVersionId"
          :can-quality="canRunQuality && !editorUnsettled"
          @close="editorOpen = false"
          @changed="refresh"
          @unsettled="editorUnsettled = $event"
          @panel="sideTab = $event"
          @export="openExport"
          @quality-check="openQualityCheck"
        />
      </aside>
      <Teleport to="#editor-document-tools" :disabled="!editorOpen" defer>
        <aside class="design-card document-summary" aria-label="当前文稿">
          <h2>当前文稿</h2>
          <p class="muted">
            {{ snapshot.documentModel.slideOrder.length }} 页 · 内容修订
            {{ snapshot.documentModel.contentRevision }} ·
            {{ snapshot.writeControl.mode === 'editable' ? '可编辑' : '正文只读' }}
          </p>
          <PageDraftPanel
            v-if="
              task?.capability === 'agent.execute' &&
              taskWorkspaceId !== undefined &&
              (task.progress.pageProgress || task.waitReason === 'frontend_conversion')
            "
            :key="task.id"
            :deck-id="deckId"
            :task="task"
            :workspace-id="taskWorkspaceId ?? undefined"
          />
          <CitationPanel
            v-if="!editorOpen || sideTab === '资料'"
            :key="deckId"
            :deck-id="deckId"
            :revision="snapshot.deck.revision"
            :workspace-id="taskWorkspaceId ?? undefined"
          />
          <BriefOutlinePanel
            :key="deckId"
            :deck-id="deckId"
            :readonly="snapshot.writeControl.mode !== 'editable'"
            :revision="snapshot.deck.revision"
            @changed="refresh"
          />
          <ol class="page-list">
            <li v-for="(id, index) in snapshot.documentModel.slideOrder" :key="id">
              <button
                :aria-pressed="targetPage === id"
                :disabled="!!pending || sending"
                @click="targetPage = id"
              >
                第 {{ index + 1 }} 页
              </button>
              <p>{{ pageText(id) || '当前页没有文本内容' }}</p>
            </li>
          </ol>
          <p v-if="!snapshot.documentModel.slideOrder.length" class="muted">正文尚无页面。</p>
          <SourcePolicyPanel :key="deckId" :deck-id="deckId" @changed="refresh" />
        </aside>
      </Teleport>
    </div>
    <TemplateChangePicker
      v-if="templatePickerOpen"
      :trigger="templatePickerTrigger"
      @close="templatePickerOpen = false"
      @selected="chooseTemplate"
    />
    <ExportHistory
      v-if="exportOpen && snapshot && canExport"
      :deck="snapshot.deck"
      :trigger="exportTrigger"
      @save-version="goSaveVersion"
      @close="exportOpen = false"
    />
    <QualityCheckDialog
      v-if="qualityCheckOpen && snapshot && snapshot.deck.currentVersionId"
      :deck-id="deckId"
      :deck-version-id="snapshot.deck.currentVersionId"
      :trigger="qualityCheckTrigger"
      :model="snapshot.documentModel"
      :can-locate="canLocateCurrent"
      @locate="locateFinding"
      @close="qualityCheckOpen = false"
    />
  </section>
</template>
<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onMounted,
  onActivated,
  onDeactivated,
  onBeforeUnmount,
  ref,
  watch,
} from 'vue'
import type {
  AgentMissingDecision,
  AgentPlanSummary,
  DocWriteElement,
  Message,
  MessageAccepted,
  MessageInput,
  MessageList,
  Proposal,
  ProposalApplicationInput,
  ProposalList,
  DocumentOperationReceipt,
  Finding,
  Task,
  WorkspaceSnapshot,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { indexElements } from '@aippt/protocol/model'
import { api, ApiError } from '../shared/api'
import { tabKeydown } from '../shared/tab-keyboard'
import { findingLocation, firstFindingTarget } from './finding-location'
import { createScopedReader } from '../shared/resource-scope'
import { useSession } from '../identity/session'
import BriefOutlinePanel from './BriefOutlinePanel.vue'
import { restoreAttachments, type ConversationAttachment } from './conversation-attachments'
const ConversationAttachments = defineAsyncComponent(() => import('./ConversationAttachments.vue'))
const attachments = ref<ConversationAttachment[]>([])
// 草稿转换/渲染只在实际页面任务中加载，避免普通问答与管理页承担编辑器渲染依赖。
const PageDraftPanel = defineAsyncComponent(() => import('./PageDraftPanel.vue'))
const EditorWorkspace = defineAsyncComponent(() => import('../editor/EditorWorkspace.vue'))
const ExportHistory = defineAsyncComponent(() => import('../exports/ExportHistory.vue'))
const QualityCheckDialog = defineAsyncComponent(() => import('./QualityCheckDialog.vue'))
const exportOpen = ref(false),
  exportTrigger = ref<HTMLElement | null>(null)
const qualityCheckOpen = ref(false),
  qualityCheckTrigger = ref<HTMLElement | null>(null)
const canExport = computed(() =>
  ['deck.read', 'export.read'].every((action) => session.me?.personalActions.includes(action))
)
const canRunQuality = computed(() =>
  ['deck.read', 'quality.run', 'quality.read'].every((action) =>
    session.me?.personalActions.includes(action)
  )
)
const canLocateCurrent = computed(
  () => canRead.value && canEditDocument.value && !editorUnsettled.value
)
const qualityHeaderTitle = computed(() =>
  !snapshot.value?.deck.currentVersionId
    ? '请先在编辑器中保存历史版本'
    : editorUnsettled.value
      ? '正文尚有未确认编辑，请先完成保存'
      : '检查当前已保存版本，不修改正文'
)
function openExport(trigger: HTMLElement) {
  if (!canExport.value) return
  // 只交接已保存版本；画布未保存编辑继续留在原工作区，不作为本次导出输入。
  exportTrigger.value = trigger
  exportOpen.value = true
}
async function goSaveVersion() {
  if (!canEditDocument.value || !session.me?.personalActions.includes('deck.save')) return
  exportOpen.value = false
  editorOpen.value = true
  await nextTick()
  await waitForEditor()
  await editorWorkspace.value?.focusSaveVersion()
}
async function waitForEditor() {
  // 异步编辑模块首次加载时 ref 尚未建立，撤权或关闭后停止交接。
  for (
    let attempt = 0;
    attempt < 100 && !editorWorkspace.value && canRead.value && editorOpen.value;
    attempt++
  )
    await new Promise((resolve) => setTimeout(resolve, 50))
}
function openQualityCheck(trigger: HTMLElement) {
  if (!canRunQuality.value || !snapshot.value?.deck.currentVersionId || editorUnsettled.value)
    return
  qualityCheckTrigger.value = trigger
  qualityCheckOpen.value = true
}
async function locateFinding(finding: Finding) {
  const current = snapshot.value
  if (
    !current ||
    !canLocateCurrent.value ||
    !findingLocation(finding, current.documentModel, current.deck.currentVersionId ?? undefined)
      .available
  )
    return
  editorOpen.value = true
  sideTab.value = finding.target.scope === 'object' ? '对象' : '资料'
  await nextTick()
  await waitForEditor()
  if (snapshot.value !== current || !canLocateCurrent.value) return
  const { pageId, objectIds } = firstFindingTarget(finding, current.documentModel)
  const found = await editorWorkspace.value?.locate(pageId, objectIds)
  notice.value = found
    ? '已定位首个检查位置，可通过右下角返回检查结果。'
    : '目标已变化，请刷新正文后重新检查。'
}
const SourcePolicyPanel = defineAsyncComponent(() => import('../knowledge/SourcePolicyPanel.vue'))
const CitationPanel = defineAsyncComponent(() => import('../knowledge/CitationPanel.vue'))
const ProposalPreviewPanel = defineAsyncComponent(() => import('./ProposalPreviewPanel.vue'))
const TemplateChangePicker = defineAsyncComponent(
  () => import('../templates/TemplateChangePicker.vue')
)
const templatePickerOpen = ref(false),
  templatePickerTrigger = ref<HTMLElement | null>(null)
const templateSelection = ref<{ versionId: string; workspaceId?: string } | null>(null)
const proposalPreviews = ref<Record<string, { candidateSha256: string; etag: string } | null>>({})
const props = defineProps<{ deckId: string; saveVersionRequest?: number }>(),
  emit = defineEmits<{ close: []; editing: [boolean] }>()
const session = useSession()
const editorOpen = ref(false),
  editorTrigger = ref<HTMLElement | null>(null)
const editorWorkspace = ref<InstanceType<typeof EditorWorkspace>>(),
  editorUnsettled = ref(false)
const sideTabs = ['AI助手', '对象', '资料'] as const
const sideTab = ref<(typeof sideTabs)[number]>('AI助手')
watch(editorOpen, async (opened) => {
  if (!opened) editorUnsettled.value = false
  emit('editing', opened)
  if (!opened) {
    // 入口在全屏编辑期间被隐藏且禁用，须等布局恢复后再归还键盘焦点。
    await nextTick()
    editorTrigger.value?.focus()
  }
})
async function returnToLibrary() {
  if (editorOpen.value && editorWorkspace.value && !(await editorWorkspace.value.requestClose()))
    return
  emit('close')
}
const canEditDocument = computed(() =>
  ['deck.read', 'deck.edit'].every((action) => session.me?.personalActions.includes(action))
)
function openEditor(event: Event) {
  if (!canEditDocument.value) return
  editorTrigger.value = event.currentTarget as HTMLElement
  sideTab.value = 'AI助手'
  editorOpen.value = true
}
function openTemplatePicker(event: Event) {
  templatePickerTrigger.value = event.currentTarget as HTMLElement
  templatePickerOpen.value = true
}
function chooseTemplate(versionId: string, workspaceId: string | undefined) {
  templateSelection.value = { versionId, workspaceId }
  intent.value = 'revise'
  targetPage.value = ''
  draft.value = `请将整份文稿更换为模板版本 ${versionId}。保留原正文、来源、锁定对象和手工覆盖，先说明页面、固定元素、槽位及手调影响，生成提案供我预览确认。`
  templatePickerOpen.value = false
  persist()
}
const canRead = computed(() =>
  ['deck.read', 'authoring.read'].every((action) => session.me?.personalActions.includes(action))
)
const canWrite = computed(
  () =>
    canRead.value &&
    ['authoring.write', 'ai.use', 'task.read'].every((action) =>
      session.me?.personalActions.includes(action)
    )
)
const canApply = computed(
  () =>
    canRead.value && !!session.me?.personalActions.includes('deck.edit') && !editorUnsettled.value
)
const snapshot = ref<WorkspaceSnapshot | null>(null),
  messages = ref<Message[]>([]),
  task = ref<Task | null>(null),
  proposals = ref<Proposal[]>([])
watch(
  () => snapshot.value?.deck.title,
  (title) => {
    if (title) document.title = `${title} - 页序`
  }
)
const loading = ref(false),
  sending = ref(false),
  error = ref(''),
  notice = ref(''),
  draft = ref(''),
  targetPage = ref('')
const intent = ref<NonNullable<MessageInput['intentHint']>>('explain')
interface Pending {
  key: string
  body: MessageInput
  workspaceId?: string
}
const pending = ref<Pending | null>(null)
const decisions = ref<AgentMissingDecision[]>([]),
  decisionError = ref('')
const pendingProposal = ref<{
  messageId: string
  body: ProposalApplicationInput
  key: string
  etag?: string
} | null>(null)
const acceptedTaskId = ref<string | null>(null)
// undefined表示旧会话或其他标签页发现的任务尚未核对范围；null才表示已确认的个人范围。
const taskWorkspaceId = ref<string | null | undefined>(undefined)
const proposalLoading = ref(false),
  proposalBusy = ref<string | null>(null)
const storageKey = `aippt:conversation:${session.me?.user.id}:${props.deckId}`
const roles = { user: '你', assistant: '创作助手', system: '系统' }
const taskNames = {
  queued: '等待处理',
  running: '助手正在处理',
  pause_requested: '正在暂停',
  pausing: '正在暂停',
  paused: '已暂停',
  cancel_requested: '正在取消',
  cancelling: '正在取消',
  waiting: '等待所需条件',
  succeeded: '本次处理完成',
  failed: '本次处理失败',
  cancelled: '已取消',
  skipped: '已跳过',
}
const proposalNames: Record<Proposal['status'], string> = {
  preparing: '准备中',
  awaiting_confirmation: '待确认',
  applying: '应用中',
  applied: '已应用',
  dismissed: '已放弃',
  stale: '已失效',
  failed: '失败',
}
let generation = 0,
  active = true,
  timer: ReturnType<typeof setTimeout> | undefined
let polling = false
const terminal = (value: Task) =>
  ['succeeded', 'failed', 'cancelled', 'skipped'].includes(value.state)
function date(value: string) {
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}
function persist() {
  // 请求身份按账号和文稿隔离，只保存在本标签页；页面重开不会把未知写入换成新消息。
  sessionStorage.setItem(
    storageKey,
    JSON.stringify({
      pending: pending.value,
      taskId: acceptedTaskId.value,
      taskWorkspaceId: taskWorkspaceId.value,
      draft: draft.value,
      targetPage: targetPage.value,
      intent: intent.value,
      attachments: attachments.value,
      pendingProposal: pendingProposal.value,
      templateSelection: templateSelection.value,
    })
  )
}
function failure(value: unknown) {
  error.value = value instanceof Error ? value.message : '会话请求失败，请刷新重试。'
  if (value instanceof ApiError && [401, 403, 404].includes(value.status)) {
    snapshot.value = null
    messages.value = []
    task.value = null
    decisions.value = []
    decisionError.value = ''
  }
}
async function refresh() {
  if (!canRead.value || loading.value) return
  const current = ++generation
  loading.value = true
  error.value = ''
  try {
    const workspace = (
      await api.request<WorkspaceSnapshot>(`/decks/${props.deckId}/workspace`, {
        schema: 'WorkspaceSnapshot',
      })
    ).data
    const restored: Message[] = []
    let cursor: string | null = null
    do {
      const query = new URLSearchParams({ limit: '100' })
      if (cursor) query.set('cursor', cursor)
      const page = (
        await api.request<MessageList>(`/decks/${props.deckId}/messages?${query}`, {
          schema: 'MessageList',
        })
      ).data
      if (current !== generation) return
      restored.push(...page.items)
      cursor = page.nextCursor
    } while (cursor)
    if (current !== generation) return
    snapshot.value = workspace
    messages.value = restored
    if (
      !acceptedTaskId.value &&
      workspace.activeTaskIds.length &&
      session.me?.personalActions.includes('task.read')
    ) {
      // 工作区同时列出导出等任务；逐个核对能力和文稿，避免误绑后阻挡新消息。
      for (const id of workspace.activeTaskIds) {
        let result: Task
        try {
          result = (await api.request<Task>(`/tasks/${id}`, { schema: 'Task' })).data
        } catch (value) {
          // 目录读取后任务可能已被清理；其余授权或网络失败仍按原策略呈现。
          if (value instanceof ApiError && value.status === 404) continue
          throw value
        }
        if (!active || current !== generation) return
        if (
          result.capability !== 'agent.execute' ||
          result.deckId !== props.deckId ||
          terminal(result)
        )
          continue
        acceptedTaskId.value = id
        taskWorkspaceId.value = undefined
        persist()
        void poll()
        break
      }
    }
    await loadProposals()
  } catch (value) {
    if (current === generation) failure(value)
  } finally {
    if (current === generation) loading.value = false
  }
}
async function loadProposals() {
  if (!canRead.value || proposalLoading.value) return
  const current = generation
  proposalLoading.value = true
  try {
    const result = (
      await api.request<ProposalList>(`/decks/${props.deckId}/proposals?limit=100`, {
        schema: 'ProposalList',
      })
    ).data
    if (active && current === generation) proposals.value = result.items
  } catch (value) {
    if (!active || current !== generation) return
    // 提案读取失败不能清空消息中的提案状态，避免把网络失败显示成没有提案。
    if (value instanceof ApiError && [401, 403, 404].includes(value.status)) proposals.value = []
    else failure(value)
  } finally {
    proposalLoading.value = false
  }
}
function operationSequenceKey() {
  return `aippt:authoring-operation:${session.me?.user.id}:${props.deckId}`
}
function nextOperationContext() {
  const key = operationSequenceKey()
  const saved = Number(sessionStorage.getItem(key) ?? '0')
  const clientInstanceId = sessionStorage.getItem(`${key}:client`) ?? crypto.randomUUID()
  sessionStorage.setItem(`${key}:client`, clientInstanceId)
  const clientSequence = Number.isSafeInteger(saved) && saved >= 0 ? saved + 1 : 1
  return { clientInstanceId, clientSequence, undoGroupId: crypto.randomUUID() }
}
async function applyProposal(proposal: Proposal) {
  if (
    proposalBusy.value ||
    !canApply.value ||
    (pendingProposal.value && pendingProposal.value.messageId !== proposal.messageId)
  )
    return
  proposalBusy.value = proposal.id
  error.value = ''
  try {
    if (!pendingProposal.value) {
      const preview = proposalPreviews.value[proposal.id]
      if (!preview) throw new Error('请先核对所有修改页面的实际预览。')
      const body: ProposalApplicationInput = {
        operationId: crypto.randomUUID(),
        confirmed: true,
        candidateSha256: preview.candidateSha256,
        basis: proposal.basis,
        manualContext: nextOperationContext(),
      }
      pendingProposal.value = {
        messageId: proposal.messageId,
        body,
        key: `proposal-${body.operationId}`,
        etag: preview.etag,
      }
      persist()
    }
    const command = pendingProposal.value
    // 响应丢失先读持久回执；404后仍复用原操作ID，不能用新ID再次修改正文。
    let receipt: DocumentOperationReceipt | null = null
    try {
      receipt = (
        await api.request<DocumentOperationReceipt>(
          `/document-operations/${command.body.operationId}`,
          { schema: 'DocumentOperationReceipt' }
        )
      ).data
    } catch (value) {
      if (!(value instanceof ApiError && value.status === 404)) throw value
    }
    if (!receipt && !command.etag) {
      // 旧恢复记录先查回执；确实未受理时补读版本，仍保留原摘要、正文与操作身份。
      const { etag } = await api.request<Proposal>(`/messages/${command.messageId}/proposal`, {
        schema: 'Proposal',
      })
      if (!etag) throw new Error('提案缺少版本标识，请重新读取后再确认。')
      command.etag = etag
      persist()
    }
    receipt ??= (
      await api.request<DocumentOperationReceipt>(
        `/messages/${proposal.messageId}/proposal/applications`,
        {
          method: 'POST',
          body: command.body,
          idempotencyKey: command.key,
          etag: command.etag,
          schema: 'DocumentOperationReceipt',
        }
      )
    ).data
    sessionStorage.setItem(
      operationSequenceKey(),
      String(command.body.manualContext!.clientSequence)
    )
    pendingProposal.value = null
    persist()
    notice.value =
      receipt.status === 'committed'
        ? '提案已应用，文稿正在刷新。'
        : `提案未应用：${receipt.error.message}`
    await refresh()
  } catch (value) {
    if (value instanceof ApiError && value.status < 500 && ![408, 429].includes(value.status)) {
      // 409可能已持久拒绝并消耗序号，仍先查询回执后再释放原操作身份。
      const command = pendingProposal.value
      if (command) {
        try {
          const receipt = (
            await api.request<DocumentOperationReceipt>(
              `/document-operations/${command.body.operationId}`,
              { schema: 'DocumentOperationReceipt' }
            )
          ).data
          sessionStorage.setItem(
            operationSequenceKey(),
            String(command.body.manualContext!.clientSequence)
          )
          notice.value =
            receipt.status === 'committed' ? '原提案操作已应用。' : receipt.error.message
          pendingProposal.value = null
        } catch (check) {
          if (check instanceof ApiError && check.status === 404) pendingProposal.value = null
        }
      }
      persist()
    }
    failure(value)
    await loadProposals()
  } finally {
    proposalBusy.value = null
  }
}
async function dismissProposal(proposal: Proposal) {
  if (proposalBusy.value || !canApply.value || pendingProposal.value) return
  proposalBusy.value = proposal.id
  try {
    const { etag } = await api.request<Proposal>(`/messages/${proposal.messageId}/proposal`, {
      schema: 'Proposal',
    })
    if (!etag) throw new Error('提案缺少版本标识，请重新读取后再放弃。')
    await api.request(`/messages/${proposal.messageId}/proposal/dismissals`, {
      method: 'POST',
      body: {},
      idempotencyKey: `dismiss-${proposal.id}-${crypto.randomUUID()}`,
      etag,
    })
    await loadProposals()
  } catch (value) {
    failure(value)
  } finally {
    proposalBusy.value = null
  }
}
async function poll() {
  if (
    !active ||
    !acceptedTaskId.value ||
    polling ||
    !session.me?.personalActions.includes('task.read')
  )
    return
  polling = true
  clearTimeout(timer)
  const current = generation,
    id = acceptedTaskId.value
  try {
    const result = (await api.request<Task>(`/tasks/${id}`, { schema: 'Task' })).data
    if (!active || current !== generation || acceptedTaskId.value !== id) return
    if (result.capability !== 'agent.execute' || result.deckId !== props.deckId) {
      // 兼容旧版误存的任务绑定；只释放错误绑定，保留未知消息身份、附件和草稿。
      acceptedTaskId.value = null
      taskWorkspaceId.value = undefined
      task.value = null
      decisions.value = []
      decisionError.value = ''
      persist()
      await refresh()
      return
    }
    task.value = result
    decisionError.value = ''
    if (
      (!terminal(result) || taskWorkspaceId.value === undefined) &&
      result.capability === 'agent.execute' &&
      result.planVersion !== null
    ) {
      try {
        const path = `/decks/${props.deckId}/plans/${result.planVersion}`
        const planResult =
          taskWorkspaceId.value === undefined
            ? await createScopedReader(
                () => active && current === generation && canRead.value
              )<AgentPlanSummary>(path, 'AgentPlanSummary', 'ai.use', (plan) => plan.taskId === id)
            : {
                ...(await api.request<AgentPlanSummary>(path, {
                  schema: 'AgentPlanSummary',
                  workspaceId: taskWorkspaceId.value ?? undefined,
                })),
                workspaceId: taskWorkspaceId.value,
              }
        if (!active || current !== generation || acceptedTaskId.value !== id) return
        const plan = planResult.data
        if (plan.taskId !== id) throw new Error('会话目标已变化，请刷新会话。')
        taskWorkspaceId.value = planResult.workspaceId
        decisions.value = terminal(result)
          ? []
          : plan.pendingDecisions.filter((decision) => decision.status === 'waiting')
      } catch (value) {
        if (!active || current !== generation || acceptedTaskId.value !== id) return
        if (value instanceof ApiError && [401, 403, 404].includes(value.status))
          decisions.value = []
        decisionError.value =
          value instanceof Error ? value.message : '待确认问题读取失败，请刷新会话。'
      }
    } else decisions.value = []
    persist()
    // 后台运行时也核对消息和提案快照，不能等终态才呈现连续对话的结果。
    await refresh()
  } catch (value) {
    if (active && current === generation) failure(value)
  } finally {
    polling = false
    if (active && acceptedTaskId.value && (!task.value || !terminal(task.value)))
      timer = setTimeout(() => void poll(), 5000)
  }
}
async function retry() {
  if (!pending.value || sending.value || !canWrite.value) return
  const command = pending.value,
    current = generation
  sending.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = (
      await api.request<MessageAccepted>(`/decks/${props.deckId}/messages`, {
        method: 'POST',
        body: command.body,
        idempotencyKey: command.key,
        workspaceId: command.workspaceId,
        schema: 'MessageAccepted',
      })
    ).data
    // 即使用户离开视图，已受理身份仍须保存；不可用新键重发同一消息。
    pending.value = null
    acceptedTaskId.value = result.taskId
    taskWorkspaceId.value = command.workspaceId ?? null
    if (!command.body.respondsToDecisionId || draft.value === command.body.text) draft.value = ''
    if (!command.body.respondsToDecisionId) attachments.value = []
    templateSelection.value = null
    task.value = null
    decisions.value = []
    persist()
    if (current !== generation || !active) return
    notice.value = '消息已受理，助手正在后台处理。'
    await refresh()
    if (session.me?.personalActions.includes('task.read')) {
      clearTimeout(timer)
      void poll()
    }
  } catch (value) {
    // 5xx、响应无效和断连不能证明未受理，保留原键、正文、目标与基准。
    if (value instanceof ApiError && value.status < 500 && ![408, 429].includes(value.status))
      pending.value = null
    persist()
    if (current === generation && active) failure(value)
  } finally {
    sending.value = false
  }
}
async function answerDecision(decision: AgentMissingDecision, option: string) {
  if (
    decisionError.value ||
    !decisions.value.some(
      (entry) => entry.decisionId === decision.decisionId && entry.basisHash === decision.basisHash
    )
  )
    return
  await send({ decision, text: option })
}
async function send(answer?: { decision: AgentMissingDecision; text: string } | Event) {
  const selected = answer && 'decision' in answer ? answer : undefined
  if (
    !snapshot.value ||
    pending.value ||
    (acceptedTaskId.value && !task.value) ||
    !(selected?.text ?? draft.value).trim() ||
    !canWrite.value
  )
    return
  if (task.value && !terminal(task.value) && taskWorkspaceId.value === undefined) {
    error.value = '正在核对原任务的资源范围，请稍后刷新会话。'
    return
  }
  if (
    task.value &&
    !terminal(task.value) &&
    templateSelection.value &&
    (templateSelection.value.workspaceId ?? null) !== taskWorkspaceId.value
  ) {
    error.value = '所选模板与当前任务的资源范围不同，请先结束当前任务。'
    return
  }
  if (targetPage.value && !snapshot.value.documentModel.slideOrder.includes(targetPage.value)) {
    error.value = '目标页面已变化，请刷新并重新选择。'
    return
  }
  const model = snapshot.value.documentModel
  const workspaceId =
    task.value && !terminal(task.value)
      ? taskWorkspaceId.value
      : templateSelection.value?.workspaceId
  pending.value = {
    key: crypto.randomUUID(),
    ...(workspaceId ? { workspaceId } : {}),
    body: {
      clientMessageId: crypto.randomUUID(),
      text: selected?.text ?? draft.value,
      ...(selected
        ? {
            respondsToDecisionId: selected.decision.decisionId,
            decisionBasisHash: selected.decision.basisHash,
          }
        : {}),
      intentHint: intent.value,
      attachmentIds: selected ? [] : attachments.value.map((item) => item.assetId),
      target: selected
        ? { scope: 'deck' }
        : targetPage.value && intent.value !== 'generate'
          ? { scope: 'page', pageIds: [targetPage.value] }
          : { scope: 'deck' },
      basis: {
        contentRevision: model.contentRevision,
        // 冻结消息发送时的对象及关系基准；服务端仅保留实际补丁读取的对象，
        // 无关手改可以合并，目标变化仍必须返回冲突。
        elementRevisions: [...indexElements(model).values()].map(({ element }) => ({
          elementId: element.elementId,
          elementRevision: element.elementRevision,
        })),
        structureRevision: model.structureRevision,
        environmentRevision: model.environmentRevision,
      },
    },
  }
  persist()
  await retry()
}
function pageText(id: string) {
  const read = (element: DocWriteElement): string =>
    element.kind === 'text'
      ? element.content.paragraphs
          .map((p) => p.runs.map((r) => (r.kind === 'text' ? r.text : '\n')).join(''))
          .join('\n')
      : element.kind === 'group'
        ? element.content.children.map(read).join('\n')
        : ''
  return (
    snapshot.value?.documentModel.pages
      .find((page) => page.slideId === id)
      ?.elements.map(read)
      .filter(Boolean)
      .join('\n') ?? ''
  )
}
watch([draft, targetPage, intent, attachments], persist)
let handledSaveRequest = 0
watch(
  () => [props.saveVersionRequest, snapshot.value] as const,
  ([request, current]) => {
    if (!request || !current || request === handledSaveRequest) return
    handledSaveRequest = request
    void goSaveVersion()
  }
)
onMounted(async () => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as {
      pending?: Pending
      draft?: string
      taskId?: string
      taskWorkspaceId?: string | null
      targetPage?: string
      intent?: MessageInput['intentHint']
      attachments?: ConversationAttachment[]
      pendingProposal?: {
        messageId: string
        body: ProposalApplicationInput
        key: string
        etag?: string
      }
      templateSelection?: { versionId: string; workspaceId?: string }
    } | null
    if (saved?.pending && !publicValidator.check('MessageInput', saved.pending.body).length)
      pending.value = saved.pending
    draft.value = saved?.draft ?? ''
    templateSelection.value = saved?.templateSelection ?? null
    attachments.value = restoreAttachments(saved?.attachments)
    targetPage.value = saved?.targetPage ?? ''
    if (saved?.intent && ['explain', 'outline_only', 'generate', 'revise'].includes(saved.intent))
      intent.value = saved.intent
    acceptedTaskId.value = saved?.taskId ?? null
    if (
      saved?.taskWorkspaceId === null ||
      (typeof saved?.taskWorkspaceId === 'string' && /^[a-f\d-]{36}$/i.test(saved.taskWorkspaceId))
    )
      taskWorkspaceId.value = saved.taskWorkspaceId
    if (
      saved?.pendingProposal &&
      !publicValidator.check('ProposalApplicationInput', saved.pendingProposal.body).length
    )
      pendingProposal.value = saved.pendingProposal
  } catch {
    error.value = '本地会话恢复记录无效，请保留当前内容并刷新。'
  }
  await refresh()
  // 恢复记录与跨窗口发现共用同一核对入口，不能先显示未经能力核对的任务。
  if (acceptedTaskId.value && active && canRead.value) void poll()
})
onActivated(() => {
  active = true
  if (acceptedTaskId.value) void poll()
})
function stop() {
  active = false
  generation++
  loading.value = false
  clearTimeout(timer)
}
onDeactivated(stop)
onBeforeUnmount(stop)
</script>
<style scoped>
.proposal-changes {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 280px;
  overflow-y: auto;
  font-size: 13px;
  padding: 16px;
  background: #f4f7fb;
}
.conversation-columns {
  display: grid;
  grid-template-columns: minmax(420px, 1fr) minmax(0, 1.2fr);
  gap: 24px;
  align-items: start;
}
.conversation-columns.editor-open {
  /* 宽屏给对话和资料更多阅读空间，同时为原生画布保留主体区域。 */
  grid-template-columns: minmax(0, 1fr) clamp(360px, 24vw, 400px);
  grid-template-rows: 64px 130px minmax(0, 1fr) 28px;
  gap: 0;
  flex: 1;
  min-height: 0;
  align-items: stretch;
}
.conversation-workspace.editing {
  /* P05 使用专用编辑布局，避免工作台侧栏和页面留白挤占原生画布。 */
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  padding: 0;
  background: #f4f6fb;
}
.editing > .design-heading {
  flex-shrink: 0;
  margin: 0;
  min-height: 70px;
  padding: 12px 24px;
  background: #fff;
  border-bottom: 1px solid #dbe3f1;
}
.editing > .design-heading .eyebrow {
  margin: 0 0 4px;
  font-size: 11px;
}
.editing > .design-heading h1 {
  font-size: 21px;
  margin: 0;
}
.editing > p {
  margin: 8px 24px;
}
.conversation-columns.editor-open .conversation-panel {
  grid-column: 2;
  grid-row: 3;
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 0;
  border: 0;
  border-left: 1px solid #dbe3f1;
  border-radius: 0;
  overflow: hidden;
  margin: 0;
}
.editor-open .conversation-history {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 20px 16px;
}
.editor-open .conversation-history > h2 {
  margin-top: 0;
  font-size: 18px;
}
.editor-open .conversation-history > .muted {
  font-size: 13px;
}
.editor-open .message-list {
  max-height: none;
  overflow: visible;
}
.editor-open .conversation-composer {
  flex-shrink: 0;
  padding: 12px 16px 16px;
  border-top: 1px solid #dbe3f1;
  max-height: 55%;
  overflow-y: auto;
}
.editor-open .document-summary {
  padding: 12px 0;
  border: 0;
}
.document-tools {
  margin: 16px 0;
}
.embedded-editor-panel {
  order: 1;
  min-width: 0;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  overflow: hidden;
}
.editor-open .embedded-editor-panel {
  display: contents;
}
.editor-side-tabs {
  display: flex;
  flex-shrink: 0;
  min-height: 44px;
  border-bottom: 1px solid #dbe3f1;
}
.editor-side-tabs button {
  flex: 1;
  border: 0;
  border-radius: 0;
  background: #fff;
  font-size: 15px;
}
.editor-side-tabs button[aria-selected='true'] {
  color: #3157d5;
  box-shadow: inset 0 -2px #3157d5;
  font-weight: 600;
}
.editor-side-content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
}
.editor-side-content:has(#editor-object-tools) {
  padding: 0;
}
.editor-side-content :deep(.toolbar) {
  width: 100%;
  min-height: 100%;
  border-left: 0;
}
.editor-side-content :deep([aria-disabled='true']) {
  /* 原生工具迁出画布容器后仍需明确呈现云端保存门禁。 */
  opacity: 0.45;
  cursor: not-allowed;
}
.editor-open form > label {
  margin: 0 0 6px;
  font-size: 13px;
  color: #52647d;
}
.editor-open .message-options {
  margin: 10px 0;
  font-size: 13px;
}
.message-options {
  margin-top: 14px;
}
.message-options summary {
  color: #3157d5;
  cursor: pointer;
}
.editor-open textarea {
  height: 88px;
  min-height: 88px;
  margin-top: 8px;
  resize: vertical;
}
.editor-open label[for='conversation-target'] {
  display: inline-block;
  width: 82px;
  vertical-align: middle;
}
.editor-open #conversation-target {
  width: calc(100% - 82px);
  min-height: 34px;
  padding: 5px 8px;
  font-size: 13px;
}
.editor-open label[for='conversation-input'] {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.editor-open form > .row-actions {
  justify-content: flex-end;
  margin-top: 8px;
}
.editor-open form > .row-actions button {
  min-height: 34px;
  padding: 6px 12px;
}
.message-list,
.page-list {
  list-style: none;
  padding: 0;
  margin: 20px 0;
}
.message-list {
  max-height: 440px;
  overflow-y: auto;
}
.message-list li {
  padding: 16px;
  margin-bottom: 12px;
  background: #f4f6fa;
  border-radius: 8px;
}
.message-list li.user {
  background: #eef2ff;
}
.message-list header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}
time {
  color: #52647d;
  font-size: 13px;
}
.message-list p,
.page-list p {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
form label {
  display: block;
  margin: 14px 0 6px;
}
form .row-actions {
  margin-top: 12px;
}
.task-status,
.pending-notice {
  border-left: 3px solid #3157d5;
  padding: 12px 16px;
  background: #f4f7ff;
}
.proposal-panel {
  margin: 18px 0;
  padding: 16px;
  border: 1px solid #d7e0ef;
  border-radius: 8px;
  background: #fbfcff;
}
.proposal-header,
.proposal-card-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
.proposal-header h3 {
  margin: 0;
}
.proposal-header p {
  margin: 6px 0 0;
}
.proposal-card {
  margin-top: 12px;
  padding: 14px;
  border: 1px solid #e1e7ef;
  border-radius: 8px;
  background: #fff;
}
.proposal-card p {
  margin: 8px 0;
}
.proposal-status {
  flex: 0 0 auto;
  padding: 3px 8px;
  border-radius: 999px;
  color: #27446f;
  background: #e9effa;
  font-size: 13px;
}
.proposal-status.applied {
  color: #17613a;
  background: #e5f5eb;
}
.proposal-status.dismissed,
.proposal-status.stale,
.proposal-status.failed {
  color: #7d2c2c;
  background: #fbe9e9;
}
.task-status p {
  margin: 6px 0 0;
  font-size: 15px;
}
.page-list li {
  border: 1px solid #e1e7ef;
  padding: 20px;
  margin-bottom: 16px;
  border-radius: 8px;
}
.page-list button {
  margin-bottom: 12px;
}
.page-list p {
  margin-bottom: 0;
}
.page-list button[aria-pressed='true'] {
  border-color: #3157d5;
  color: #3157d5;
}
</style>
