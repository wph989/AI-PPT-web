<template>
  <section
    :class="['design-page', 'conversation-workspace', { editing: editorOpen }]"
    :aria-labelledby="editorOpen ? 'editor-title' : 'conversation-title'"
  >
    <header v-show="!editorOpen" class="design-heading conversation-heading">
      <div>
        <h1 id="conversation-title" :title="snapshot?.deck.title">
          {{ snapshot?.deck.title ?? '读取文稿…' }}
        </h1>
        <p class="muted">与 AI 梳理内容，在编辑器中打磨每一页。</p>
      </div>
      <div class="row-actions">
        <button
          v-if="snapshot && canEditDocument"
          ref="editorTrigger"
          class="primary"
          :disabled="editorOpen"
          @click="openEditor"
        >
          在线编辑
        </button>
        <ElButton
          native-type="submit"
          v-if="snapshot && !canEditDocument && canRunQuality"
          :disabled="!snapshot.deck.currentVersionId || editorUnsettled || loading"
          :title="qualityHeaderTitle"
          @click="openQualityCheck($event.currentTarget as HTMLElement)"
        >
          内容检查
        </ElButton>
        <ElButton
          native-type="submit"
          v-if="snapshot && canExport"
          @click="openExport($event.currentTarget as HTMLElement)"
        >
          导出 PPTX</ElButton
        ><ElButton native-type="submit" @click="returnToLibrary">返回文稿列表</ElButton>
      </div>
    </header>
    <p v-if="error && !(editorOpen && !snapshot)" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!canRead" role="status">当前账号没有文稿会话读取权限。</p>
    <div v-else-if="editorOpen && !snapshot" class="conversation-columns editor-open">
      <EditorStartup
        :message="error || '正在读取文稿…'"
        :failed="!!error"
        @close="closeWorkspace"
        @retry="retryWorkspace"
      />
    </div>
    <p v-else-if="loading && !snapshot" role="status">正在恢复文稿与会话…</p>
    <div
      v-else-if="snapshot"
      :class="[
        'conversation-columns',
        { 'editor-open': editorOpen, 'side-panel-collapsed': editorOpen && !sidePanelOpen },
      ]"
    >
      <!-- 收起仅隐藏辅助面板，保留消息草稿、上传状态和原生对象工具的挂载目标。 -->
      <SurfaceCard
        as="section"
        v-show="!editorOpen || sidePanelOpen"
        class="design-card conversation-panel"
        aria-label="对话记录"
      >
        <div v-if="editorOpen" class="editor-side-header">
          <div class="editor-side-tabs" role="tablist" aria-label="编辑侧面板">
            <ElButton
              native-type="submit"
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
            </ElButton>
          </div>
          <ElButton
            native-type="submit"
            class="expand-conversation"
            aria-label="展开对话"
            title="展开对话与文稿资料"
            @click="expandConversation"
          >
            <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 3H3v6m12 12h6v-6M3 3l7 7m11 11-7-7" />
            </svg>
          </ElButton>
          <ElButton
            native-type="button"
            class="collapse-side-panel"
            aria-label="收起辅助面板"
            title="扩大画布"
            @click="closeSidePanel"
            ><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" /></svg
          ></ElButton>
        </div>
        <div
          ref="history"
          v-show="!editorOpen || sideTab === 'AI助手'"
          id="side-panel-AI助手"
          :role="editorOpen ? 'tabpanel' : 'region'"
          :aria-labelledby="editorOpen ? 'side-tab-AI助手' : undefined"
          aria-label="消息记录"
          tabindex="0"
          class="conversation-history"
          @scroll="trackScroll"
        >
          <div ref="historyContent">
            <h2 v-if="!visibleMessages.length">AI 创作助手</h2>
            <p v-if="messagesLoading" role="status">正在读取对话记录…</p>
            <ol class="message-list">
              <li v-for="message in visibleMessages" :key="message.id" :class="message.role">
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
            <ConversationOutgoingMessage
              v-if="outgoing && !messages.some((message) => message.id === outgoing?.id)"
              :text="outgoing.text"
              :sending="sending"
              :accepted="!!outgoing.id"
              :pending="!!pending"
            />
            <p v-if="!visibleMessages.length && !outgoing && !loading" class="muted">
              还没有对话。可以先说明这份文稿的目标与受众。
            </p>
            <ConversationProgress
              :task="task"
              :awaiting="!!outgoing?.id"
              :sending="sending"
              :interrupted="streamInterrupted"
            />
            <section
              v-if="decisions.length || decisionError"
              class="proposal-panel"
              aria-label="助手待确认问题"
            >
              <h3>需要你的决定</h3>
              <p v-if="decisionError" class="error" role="alert">{{ decisionError }}</p>
              <SurfaceCard
                variant="row"
                v-for="decision in decisions"
                :key="decision.decisionId"
                class="proposal-card"
              >
                <p>{{ decision.message }}</p>
                <div class="row-actions">
                  <ElButton
                    native-type="submit"
                    v-for="option in decision.options"
                    :key="option"
                    :disabled="sending || !!pending || !canWrite || loading || !!decisionError"
                    @click="answerDecision(decision, option)"
                  >
                    {{ option }}
                  </ElButton>
                </div>
                <p class="muted">也可以在下方补充新的要求；新要求会取代当前问题。</p>
              </SurfaceCard>
            </section>
            <p v-if="pending" role="status" class="pending-notice">
              上次消息受理结果待确认。原消息和目标已保留，核对完成后才能发送新指令。
            </p>
            <section
              v-if="proposals.length"
              class="proposal-panel"
              aria-labelledby="proposal-title"
            >
              <header class="proposal-header">
                <div>
                  <h3 id="proposal-title">待确认提案</h3>
                  <p class="muted">提案只会提交受限差异，应用前会再次核对当前文稿基准。</p>
                </div>

                <ElButton native-type="submit" :disabled="proposalLoading" @click="loadProposals"
                  >刷新提案</ElButton
                >
              </header>
              <SurfaceCard
                variant="row"
                v-for="proposal in proposals"
                :key="proposal.id"
                class="proposal-card"
              >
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
                  <pre class="proposal-changes">{{
                    JSON.stringify(proposal.patches, null, 2)
                  }}</pre>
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
                  <ElButton
                    type="primary"
                    native-type="submit"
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
                  </ElButton>
                  <ElButton
                    native-type="submit"
                    :disabled="!!proposalBusy || !canApply || !!pendingProposal"
                    @click="dismissProposal(proposal)"
                  >
                    放弃提案
                  </ElButton>
                </div>
              </SurfaceCard>
            </section>
            <p v-if="pendingProposal" class="pending-notice" role="status">
              提案应用结果尚未确认，已保留原操作身份；核对完成后才能应用其他提案。
            </p>
            <p v-if="editorOpen && editorUnsettled" class="pending-notice" role="status">
              画布尚有未确认编辑，请先保存正文，再确认应用提案。
            </p>
          </div>
        </div>
        <div
          v-if="!atLatest && (!editorOpen || sideTab === 'AI助手')"
          class="conversation-latest"
          role="status"
        >
          <ElButton native-type="button" @click="jumpToLatest">
            <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 4v16m-6-6 6 6 6-6" />
            </svg>
            <span>{{ hasNewMessages ? '有新消息 · 查看最新' : '回到最新消息' }}</span>
          </ElButton>
        </div>
        <div v-show="!editorOpen || sideTab === 'AI助手'" class="conversation-composer">
          <form @submit.prevent="send">
            <div class="composer-options">
              <div class="composer-sources">
                <ElButton
                  id="conversation-knowledge-trigger"
                  native-type="button"
                  :disabled="
                    !!pending || sending || !canEditDocument || (!!task && !terminal(task))
                  "
                  :title="
                    task && !terminal(task)
                      ? '本轮正在使用已选来源，完成后可更改知识库'
                      : '选择生成PPT时使用的知识库'
                  "
                  @click="knowledgePickerOpen = true"
                >
                  <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 4h6v16H4zm6 0h6v16h-6zm7 1 3-1 3 15-3 1z" />
                  </svg>
                  {{
                    snapshot.sourcePolicy.policy.knowledgeBaseIds.length
                      ? `知识库 · 已选 ${snapshot.sourcePolicy.policy.knowledgeBaseIds.length} 个`
                      : '选择知识库'
                  }}
                </ElButton>
              </div>
              <details class="message-options">
                <summary>
                  消息附件<span v-if="attachments.length"> · 已选 {{ attachments.length }} 个</span>
                </summary>
                <ConversationAttachments v-model="attachments" :disabled="!!pending || sending" />
              </details>
              <p v-if="templateSelection" class="muted" role="status">
                待提案模板：{{ templateSelection.versionId }} ·
                {{ templateSelection.workspaceId ? '团队模板' : '个人模板'
                }}<ElButton
                  native-type="button"
                  :disabled="!!pending || sending"
                  @click="templateSelection = null"
                >
                  清除模板选择
                </ElButton>
              </p>
            </div>
            <label for="conversation-input">消息</label>
            <textarea
              id="conversation-input"
              v-model="draft"
              rows="4"
              maxlength="20000"
              :disabled="!!pending || sending"
              placeholder="告诉我你想做什么，例如：用所选知识库生成一份产品介绍PPT"
              @keydown="composerKeydown"
            />
            <div class="row-actions">
              <span class="composer-key-hint muted">Enter 发送 · Shift+Enter 换行</span>
              <ElButton
                type="primary"
                v-if="pending"
                class="primary"
                native-type="button"
                :disabled="sending || !canWrite"
                @click="retry"
              >
                核对上次消息
              </ElButton>
              <ElButton
                type="primary"
                native-type="submit"
                v-else
                class="primary"
                :disabled="
                  sending || loading || !canWrite || !draft.trim() || (!!acceptedTaskId && !task)
                "
              >
                {{ sending ? '正在发送…' : task && !terminal(task) ? '追加要求' : '发送消息' }}
              </ElButton>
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
            <ElButton native-type="submit" :disabled="loading" @click="refresh">刷新会话</ElButton>
          </div>
          <div id="editor-document-tools"></div>
        </section>
      </SurfaceCard>
      <SurfaceCard
        as="aside"
        v-if="editorOpen"
        class="design-card embedded-editor-panel"
        aria-label="在线编辑器"
      >
        <EditorWorkspace
          ref="editorWorkspace"
          :embedded="true"
          :deck-id="deckId"
          :trigger="editorTrigger"
          :initial-snapshot="editorInitialSnapshot"
          :server-revision="snapshot.documentModel.contentRevision"
          :can-export="canExport"
          :deck-version-id="snapshot.deck.currentVersionId"
          :can-quality="canRunQuality && !editorUnsettled"
          :panel-open="sidePanelOpen"
          :active-panel="sideTab"
          @close="closeWorkspace"
          @changed="refreshAfterEdit"
          @unsettled="editorUnsettled = $event"
          @panel="showSidePanel"
          @export="openExport"
          @quality-check="openQualityCheck"
          @image-tools="openImageTools"
        />
      </SurfaceCard>
      <Teleport to="#editor-document-tools" :disabled="!editorOpen" defer>
        <SurfaceCard as="aside" class="design-card document-summary" aria-label="当前文稿">
          <h2>当前文稿</h2>
          <p class="muted">
            {{ snapshot.documentModel.slideOrder.length }} 页 · 内容修订
            {{ snapshot.documentModel.contentRevision }} ·
            {{ snapshot.writeControl.mode === 'editable' ? '可编辑' : '正文只读' }}
          </p>
          <div v-if="!editorOpen" class="row-actions context-actions">
            <ElButton
              native-type="submit"
              v-if="canEditDocument"
              :disabled="sending || !!pending || snapshot.writeControl.mode !== 'editable'"
              @click="openTemplatePicker"
            >
              更换模板
            </ElButton>
            <ElButton native-type="submit" :disabled="loading" @click="refresh">刷新会话</ElButton>
          </div>
          <ElTabs v-model="contextTab" class="context-tabs" aria-label="文稿资料定位"
            ><ElTabPane label="页面概览" name="pages" /><ElTabPane
              label="简报与大纲"
              name="brief" /><ElTabPane label="资料来源" name="sources"
          /></ElTabs>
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
          <div v-show="contextTab === 'brief'" class="context-section">
            <BriefOutlinePanel
              :key="deckId"
              :deck-id="deckId"
              :readonly="snapshot.writeControl.mode !== 'editable'"
              :revision="snapshot.deck.revision"
              @changed="refresh"
            />
          </div>
          <details v-show="contextTab === 'pages'" class="context-section page-overview" open>
            <summary>页面概览 · {{ snapshot.documentModel.slideOrder.length }} 页</summary>
            <ol class="page-list">
              <li v-for="(id, index) in snapshot.documentModel.slideOrder" :key="id">
                <strong>第 {{ index + 1 }} 页</strong>
                <p>{{ pageText(id) || '当前页没有文本内容' }}</p>
              </li>
            </ol>
            <p v-if="!snapshot.documentModel.slideOrder.length" class="muted">正文尚无页面。</p>
          </details>
          <div v-show="contextTab === 'sources'" class="context-section">
            <SourcePolicyPanel
              v-if="!knowledgePickerOpen"
              :key="deckId"
              :deck-id="deckId"
              :image-target="imageTarget"
              @changed="refresh"
            />
            <CitationPanel
              v-if="!editorOpen || sideTab === '资料'"
              :key="deckId"
              :deck-id="deckId"
              :revision="snapshot.deck.revision"
              :workspace-id="taskWorkspaceId ?? undefined"
            />
          </div>
        </SurfaceCard>
      </Teleport>
    </div>
    <ConversationKnowledgePicker
      v-model="knowledgePickerOpen"
      :deck-id="deckId"
      @changed="refresh"
    />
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
import { recoverySession } from '../shared/recovery-storage'

import SurfaceCard from '../ui/SurfaceCard.vue'
import ConversationProgress from './ConversationProgress.vue'
import ConversationKnowledgePicker from './ConversationKnowledgePicker.vue'
import ConversationOutgoingMessage from './ConversationOutgoingMessage.vue'
import { useConversationEvents } from './use-conversation-events'
import { ElButton, ElTabs, ElTabPane } from 'element-plus'
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onMounted,
  onActivated,
  onDeactivated,
  onBeforeUnmount,
  ref,
  shallowRef,
  watch,
} from 'vue'
import EditorStartup from '../editor/EditorStartup.vue'
import { loadEditorWorkspace } from '../editor/load-editor-workspace'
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
import { sourcePolicyRecoveryKey } from '../knowledge/source-policy-recovery'
import { indexElements } from '@aippt/protocol/model'
import { useImageTools } from './image-tools'
import { api, ApiError } from '../shared/api'
import { tabKeydown } from '../shared/tab-keyboard'
import { findingLocation, firstFindingTarget } from './finding-location'
import { hasMessageContent, useConversationHistory } from './use-conversation-history'
import { createScopedReader } from '../shared/resource-scope'
import { useSession } from '../identity/session'
import BriefOutlinePanel from './BriefOutlinePanel.vue'
import { restoreAttachments, type ConversationAttachment } from './conversation-attachments'
const ConversationAttachments = defineAsyncComponent(() => import('./ConversationAttachments.vue'))
const attachments = ref<ConversationAttachment[]>([])
const contextTab = ref('brief')
// 草稿转换/渲染只在实际页面任务中加载，避免普通问答与管理页承担编辑器渲染依赖。
const PageDraftPanel = defineAsyncComponent(() => import('./PageDraftPanel.vue'))
const EditorWorkspace = defineAsyncComponent({
  loader: loadEditorWorkspace,
  loadingComponent: EditorStartup,
  errorComponent: EditorStartup,
  delay: 0,
})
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
const knowledgePickerOpen = ref(false)
const proposalPreviews = ref<Record<string, { candidateSha256: string; etag: string } | null>>({})
const props = defineProps<{ deckId: string; saveVersionRequest?: number }>(),
  emit = defineEmits<{ close: []; editing: [boolean] }>()
const session = useSession()
const editorOpen = ref(
    ['deck.read', 'deck.edit', 'authoring.read'].every((action) =>
      session.me?.personalActions.includes(action)
    )
  ),
  editorTrigger = ref<HTMLElement | null>(null)
const editorInitialSnapshot = shallowRef<WorkspaceSnapshot>()
let initialEntry = true
const editorWorkspace = ref<InstanceType<typeof EditorWorkspace>>(),
  editorUnsettled = ref(false)
const sideTabs = ['AI助手', '对象', '资料'] as const
const sideTab = ref<(typeof sideTabs)[number]>('AI助手')
const sidePanelOpen = ref(true)
const { imageTarget, openImageTools } = useImageTools(contextTab, () => showSidePanel('资料'))
function showSidePanel(tab: (typeof sideTabs)[number]) {
  sideTab.value = tab
  sidePanelOpen.value = true
  // 面板切换后重算原生画布尺寸，避免仍按收起前的宽度缩放。
  void nextTick(() => window.dispatchEvent(new Event('resize')))
}
async function closeSidePanel() {
  sidePanelOpen.value = false
  await nextTick()
  document.getElementById('editor-assistant-trigger')?.focus()
  window.dispatchEvent(new Event('resize'))
}
watch(
  editorOpen,
  async (opened) => {
    if (!opened) {
      editorUnsettled.value = false
      editorInitialSnapshot.value = undefined
    }
    emit('editing', opened)
    if (!opened) {
      // 入口在全屏编辑期间被隐藏且禁用，须等布局恢复后再归还键盘焦点。
      await nextTick()
      editorTrigger.value?.focus()
    }
  },
  { immediate: true }
)
async function expandConversation() {
  // 模块等待或失败时还没有画布草稿，已读取的会话应仍可展开。
  if (editorWorkspace.value && !(await editorWorkspace.value.requestClose())) return
  editorOpen.value = false
  await nextTick()
  editorTrigger.value?.focus()
}
async function returnToLibrary() {
  if (!(await requestLeave())) return
  closeWorkspace()
}
async function requestLeave() {
  // 壳层导航和浏览器后退都必须先安全落盘，再卸载原生画布与全局快捷键。
  if (editorOpen.value && editorWorkspace.value && !(await editorWorkspace.value.requestClose()))
    return false
  editorOpen.value = false
  await nextTick()
  return true
}
defineExpose({ requestLeave })
function closeWorkspace() {
  // 先卸载原生画布再离开缓存工作区，避免隐藏编辑器继续保留快捷键和状态轮询。
  editorOpen.value = false
  emit('close')
}
const canEditDocument = computed(() =>
  ['deck.read', 'deck.edit'].every((action) => session.me?.personalActions.includes(action))
)
function openEditor(event: Event) {
  if (!canEditDocument.value) return
  editorTrigger.value = event.currentTarget as HTMLElement
  sideTab.value = 'AI助手'
  sidePanelOpen.value = true
  editorOpen.value = true
}
function openTemplatePicker(event: Event) {
  templatePickerTrigger.value = event.currentTarget as HTMLElement
  templatePickerOpen.value = true
}
function chooseTemplate(versionId: string, workspaceId: string | undefined) {
  templateSelection.value = { versionId, workspaceId }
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
const visibleMessages = computed(() => messages.value.filter(hasMessageContent))
const {
  history,
  content: historyContent,
  atLatest,
  hasNewMessages,
  trackScroll,
  scrollToLatest,
  jumpToLatest,
} = useConversationHistory(
  computed(() => visibleMessages.value[visibleMessages.value.length - 1]?.id),
  computed(() => !editorOpen.value || sideTab.value === 'AI助手')
)
watch(
  () => snapshot.value?.deck.title,
  (title) => {
    if (title) document.title = `${title} - 页序`
  }
)
const loading = ref(false),
  messagesLoading = ref(false),
  sending = ref(false),
  error = ref(''),
  notice = ref(''),
  draft = ref('')
const outgoing = ref<{ id?: string; text: string } | null>(null)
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
let refreshQueued = false
let messagesLoaded = false
let polling = false
let pollQueued = false
const {
  interrupted: streamInterrupted,
  connect: watchTask,
  disconnect: closeTaskStream,
} = useConversationEvents(
  () => acceptedTaskId.value,
  () => active && canRead.value,
  () => {
    if (polling) pollQueued = true
    else void poll()
  }
)
const terminal = (value: Task) =>
  ['succeeded', 'failed', 'cancelled', 'skipped'].includes(value.state)
function date(value: string) {
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}
function persist() {
  // 请求身份按账号和文稿隔离，只保存在本标签页；页面重开不会把未知写入换成新消息。
  recoverySession.setItem(
    storageKey,
    JSON.stringify({
      pending: pending.value,
      taskId: acceptedTaskId.value,
      taskWorkspaceId: taskWorkspaceId.value,
      draft: draft.value,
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
    editorInitialSnapshot.value = undefined
    initialEntry = true
    messages.value = []
    messagesLoaded = false
    task.value = null
    decisions.value = []
    decisionError.value = ''
    closeTaskStream()
  }
}
async function refreshAfterEdit() {
  if (!active || !canRead.value) return
  const current = generation
  try {
    const result = (
      await api.request<WorkspaceSnapshot>(`/decks/${props.deckId}/workspace`, {
        schema: 'WorkspaceSnapshot',
      })
    ).data
    // 保存后的版本入口独立更新，慢聊天记录不能使历史版本及导出信息一直停留在旧状态。
    if (
      active &&
      canRead.value &&
      current === generation &&
      result.documentModel.contentRevision >= (snapshot.value?.documentModel.contentRevision ?? 0)
    ) {
      snapshot.value = result
    }
  } catch (value) {
    if (active && current === generation) failure(value)
  }
}
function invalidateRefresh() {
  // 旧请求仍可能返回；清理等待状态时同步推进代次，避免迟到结果写回新一轮读取。
  generation++
  loading.value = false
  messagesLoading.value = false
  refreshQueued = false
}
function retryWorkspace() {
  if (!active || !canRead.value) return
  // 正文失败后的显式重试不能排在慢聊天之后；新代次独立恢复正文和消息。
  invalidateRefresh()
  void refresh()
}
async function refresh() {
  if (!active || !canRead.value) return
  if (loading.value) {
    // 恢复旧任务绑定可能发生在消息仍在读取时；接续刷新，不能丢掉重新发现创作任务的请求。
    refreshQueued = true
    return
  }
  const current = ++generation
  let revoked = false
  loading.value = true
  error.value = ''
  const reportFailure = (value: unknown) => {
    if (!active || current !== generation) return
    if (value instanceof ApiError && [401, 403, 404].includes(value.status)) revoked = true
    failure(value)
  }
  const readWorkspace = async () => {
    const workspace = (
      await api.request<WorkspaceSnapshot>(`/decks/${props.deckId}/workspace`, {
        schema: 'WorkspaceSnapshot',
      })
    ).data
    if (!active || !canRead.value || current !== generation || revoked) return
    // 正文不等待聊天分页；首次快照只交接一次，重新打开编辑器仍读取最新授权状态。
    if (initialEntry) {
      initialEntry = false
      if (editorOpen.value) editorInitialSnapshot.value = workspace
    }
    snapshot.value = workspace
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
          if (value instanceof ApiError && value.status === 404) continue
          throw value
        }
        if (!active || current !== generation || revoked) return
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
  }
  const readMessages = async () => {
    messagesLoaded = false
    messagesLoading.value = true
    try {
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
        if (!active || current !== generation || revoked) return
        restored.push(...page.items)
        cursor = page.nextCursor
      } while (cursor)
      if (!active || current !== generation || revoked) return
      messages.value = restored
      messagesLoaded = true
    } finally {
      if (current === generation) messagesLoading.value = false
    }
  }
  try {
    // 等待两个读取都收束后再释放刷新门禁，防止失败分支与下一轮请求交错写入。
    await Promise.allSettled([
      readWorkspace().catch(reportFailure),
      readMessages().catch(reportFailure),
    ])
  } catch (value) {
    if (current === generation) failure(value)
  } finally {
    if (current === generation) {
      loading.value = false
      if (refreshQueued && active && canRead.value) {
        refreshQueued = false
        void refresh()
      }
    }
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
  const saved = Number(recoverySession.getItem(key) ?? '0')
  const clientInstanceId = recoverySession.getItem(`${key}:client`) ?? crypto.randomUUID()
  recoverySession.setItem(`${key}:client`, clientInstanceId)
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
    recoverySession.setItem(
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
          recoverySession.setItem(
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
    if (terminal(result)) closeTaskStream()
    else watchTask(id)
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
      timer = setTimeout(() => void poll(), pollQueued ? 0 : streamInterrupted.value ? 1500 : 5000)
    pollQueued = false
  }
}
async function retry() {
  if (!pending.value || sending.value || !canWrite.value) return
  const command = pending.value,
    current = generation
  sending.value = true
  error.value = ''
  notice.value = ''
  outgoing.value = { text: command.body.text }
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
    outgoing.value = { id: result.messageId, text: command.body.text }
    if (!command.body.respondsToDecisionId || draft.value === command.body.text) draft.value = ''
    if (!command.body.respondsToDecisionId) attachments.value = []
    templateSelection.value = null
    task.value = null
    decisions.value = []
    persist()
    if (current !== generation || !active) return
    scrollToLatest()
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
    sending.value ||
    pending.value ||
    (acceptedTaskId.value && !task.value) ||
    !(selected?.text ?? draft.value).trim() ||
    !canWrite.value
  )
    return
  // 来源保存结果未知时沿原请求核对，不能用旧知识库范围开始新一轮创作。
  if (
    session.me &&
    recoverySession.getItem(sourcePolicyRecoveryKey(session.me.user.id, props.deckId))
  ) {
    error.value = '知识库来源保存结果待核对，请打开知识库选择并完成原保存请求。'
    return
  }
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
      // 范围和执行方式由Agent依据自然语言选择，输入区不预设只能问答或指定页面。
      intentHint: 'auto',
      attachmentIds: selected ? [] : attachments.value.map((item) => item.assetId),
      target: { scope: 'deck' },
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
function composerKeydown(event: KeyboardEvent) {
  // 中文输入法的确认键不能当作发送；Shift+Enter保留原生换行。
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
  event.preventDefault()
  if (!sending.value && !loading.value) void send()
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
watch([draft, attachments], persist)
watch(canRead, (allowed) => {
  if (allowed) {
    // 缓存中的隐藏工作区等到激活再读；当前工作区恢复权限后立即取得新授权快照。
    if (active) {
      editorOpen.value = canEditDocument.value
      void refresh()
      if (acceptedTaskId.value) void poll()
    }
    return
  }
  invalidateRefresh()
  snapshot.value = null
  messages.value = []
  messagesLoaded = false
  editorInitialSnapshot.value = undefined
  initialEntry = true
  editorOpen.value = false
  clearTimeout(timer)
  closeTaskStream()
})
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
    const saved = JSON.parse(recoverySession.getItem(storageKey) ?? 'null') as {
      pending?: Pending
      draft?: string
      taskId?: string
      taskWorkspaceId?: string | null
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
  // 从目录重新进入缓存文稿时仍以编辑为主入口，不继承上次临时展开的对话视图。
  if (canRead.value && canEditDocument.value) editorOpen.value = true
  // 浏览器历史可能只重置父级状态，子组件值未变化时也需恢复壳层焦点边界。
  emit('editing', editorOpen.value)
  // 正文可能早于聊天抵达；被停用打断的消息不能因已有正文快照而跳过补读。
  if ((!snapshot.value || !messagesLoaded) && !loading.value) void refresh()
  if (acceptedTaskId.value) void poll()
})
function stop() {
  editorOpen.value = false
  active = false
  invalidateRefresh()
  clearTimeout(timer)
  closeTaskStream()
}
onDeactivated(stop)
onBeforeUnmount(stop)
</script>
<style scoped src="./conversation-workspace.css"></style>
