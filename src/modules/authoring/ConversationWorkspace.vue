<template>
  <section class="design-page conversation-workspace" aria-labelledby="conversation-title">
    <header class="design-heading">
      <div>
        <p class="eyebrow">PAGECRAFT / 文稿会话</p>
        <h1 id="conversation-title">{{ snapshot?.deck.title ?? '读取文稿…' }}</h1>
      </div>
      <div class="row-actions">
        <button :disabled="loading" @click="refresh">刷新会话</button
        ><button @click="emit('close')">返回文稿列表</button>
      </div>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!canRead" role="status">当前账号没有文稿会话读取权限。</p>
    <p v-else-if="loading && !snapshot" role="status">正在恢复文稿与会话…</p>
    <div v-else-if="snapshot" class="conversation-columns">
      <section class="design-card conversation-panel" aria-label="对话记录">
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
          <p v-if="task.waitReason === 'frontend_conversion'">后台已保存草稿，正在等待页面转换。</p>
          <p v-else-if="!terminal(task)">任务将在后台继续；可在任务与队列中查看详情和控制。</p>
        </div>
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
        <form @submit.prevent="send">
          <label for="conversation-target">本次对话目标</label>
          <select id="conversation-target" v-model="targetPage" :disabled="!!pending || sending">
            <option value="">整份文稿</option>
            <option v-for="(id, index) in snapshot.documentModel.slideOrder" :key="id" :value="id">
              第 {{ index + 1 }} 页
            </option>
          </select>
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
                sending ||
                loading ||
                !canWrite ||
                !draft.trim() ||
                (!!acceptedTaskId && !task) ||
                (!!task && !terminal(task))
              "
            >
              {{ sending ? '正在发送…' : '发送消息' }}
            </button>
            <span v-if="!canWrite" class="muted">当前账号没有创作或模型使用权限。</span>
          </div>
        </form>
      </section>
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
            (task.progress.pageProgress || task.waitReason === 'frontend_conversion')
          "
          :key="task.id"
          :deck-id="deckId"
          :task="task"
        />
        <template v-if="snapshot.brief"
          ><h3>创作简报</h3>
          <p>{{ snapshot.brief.content.topic }}</p>
          <p class="muted">
            受众：{{ snapshot.brief.content.audience || '未填写' }}<br />目标：{{
              snapshot.brief.content.goal || '未填写'
            }}
          </p></template
        >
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
      </aside>
    </div>
  </section>
</template>
<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onMounted,
  onActivated,
  onDeactivated,
  onBeforeUnmount,
  ref,
  watch,
} from 'vue'
import type {
  DocWriteElement,
  Message,
  MessageAccepted,
  MessageInput,
  MessageList,
  Proposal,
  ProposalApplicationInput,
  ProposalList,
  DocumentOperationReceipt,
  Task,
  WorkspaceSnapshot,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
// 草稿转换/渲染只在实际页面任务中加载，避免普通问答与管理页承担编辑器渲染依赖。
const PageDraftPanel = defineAsyncComponent(() => import('./PageDraftPanel.vue'))
const props = defineProps<{ deckId: string }>(),
  emit = defineEmits<{ close: [] }>()
const session = useSession()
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
  () => canRead.value && !!session.me?.personalActions.includes('deck.edit')
)
const snapshot = ref<WorkspaceSnapshot | null>(null),
  messages = ref<Message[]>([]),
  task = ref<Task | null>(null),
  proposals = ref<Proposal[]>([])
const loading = ref(false),
  sending = ref(false),
  error = ref(''),
  notice = ref(''),
  draft = ref(''),
  targetPage = ref('')
interface Pending {
  key: string
  body: MessageInput
}
const pending = ref<Pending | null>(null)
const pendingProposal = ref<{
  messageId: string
  body: ProposalApplicationInput
  key: string
} | null>(null)
const acceptedTaskId = ref<string | null>(null)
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
      draft: draft.value,
      targetPage: targetPage.value,
      pendingProposal: pendingProposal.value,
    })
  )
}
function failure(value: unknown) {
  error.value = value instanceof Error ? value.message : '会话请求失败，请刷新重试。'
  if (value instanceof ApiError && [401, 403, 404].includes(value.status)) {
    snapshot.value = null
    messages.value = []
    task.value = null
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
      // 会话重开不依赖旧标签页；权威工作区中的任务仍可继续交接持久草稿。
      acceptedTaskId.value = workspace.activeTaskIds[0]
      persist()
      void poll()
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
  proposalLoading.value = true
  try {
    const result = (
      await api.request<ProposalList>(`/decks/${props.deckId}/proposals?limit=100`, {
        schema: 'ProposalList',
      })
    ).data
    proposals.value = result.items
  } catch (value) {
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
      const body: ProposalApplicationInput = {
        operationId: crypto.randomUUID(),
        confirmed: true,
        basis: proposal.basis,
        manualContext: nextOperationContext(),
      }
      pendingProposal.value = {
        messageId: proposal.messageId,
        body,
        key: `proposal-${body.operationId}`,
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
    receipt ??= (
      await api.request<DocumentOperationReceipt>(
        `/messages/${proposal.messageId}/proposal/applications`,
        {
          method: 'POST',
          body: command.body,
          idempotencyKey: command.key,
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
    await api.request(`/messages/${proposal.messageId}/proposal/dismissals`, {
      method: 'POST',
      body: {},
      idempotencyKey: `dismiss-${proposal.id}-${crypto.randomUUID()}`,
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
    task.value = result
    persist()
    if (terminal(result)) await refresh()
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
        schema: 'MessageAccepted',
      })
    ).data
    // 即使用户离开视图，已受理身份仍须保存；不可用新键重发同一消息。
    pending.value = null
    acceptedTaskId.value = result.taskId
    draft.value = ''
    task.value = null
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
async function send() {
  if (
    !snapshot.value ||
    pending.value ||
    (acceptedTaskId.value && !task.value) ||
    !draft.value.trim() ||
    !canWrite.value ||
    (task.value && !terminal(task.value))
  )
    return
  if (targetPage.value && !snapshot.value.documentModel.slideOrder.includes(targetPage.value)) {
    error.value = '目标页面已变化，请刷新并重新选择。'
    return
  }
  const model = snapshot.value.documentModel
  pending.value = {
    key: crypto.randomUUID(),
    body: {
      clientMessageId: crypto.randomUUID(),
      text: draft.value,
      intentHint: 'explain',
      target: targetPage.value ? { scope: 'page', pageIds: [targetPage.value] } : { scope: 'deck' },
      basis: {
        contentRevision: model.contentRevision,
        elementRevisions: [],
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
watch([draft, targetPage], persist)
onMounted(async () => {
  let taskId: string | null = null
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as {
      pending?: Pending
      draft?: string
      taskId?: string
      targetPage?: string
      pendingProposal?: { messageId: string; body: ProposalApplicationInput; key: string }
    } | null
    if (saved?.pending && !publicValidator.check('MessageInput', saved.pending.body).length)
      pending.value = saved.pending
    draft.value = saved?.draft ?? ''
    targetPage.value = saved?.targetPage ?? ''
    taskId = saved?.taskId ?? null
    acceptedTaskId.value = taskId
    if (
      saved?.pendingProposal &&
      !publicValidator.check('ProposalApplicationInput', saved.pendingProposal.body).length
    )
      pendingProposal.value = saved.pendingProposal
  } catch {
    error.value = '本地会话恢复记录无效，请保留当前内容并刷新。'
  }
  await refresh()
  if (taskId && active && canRead.value && session.me?.personalActions.includes('task.read')) {
    try {
      task.value = (await api.request<Task>(`/tasks/${taskId}`, { schema: 'Task' })).data
      void poll()
    } catch (value) {
      failure(value)
    }
  }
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
  grid-template-columns: minmax(390px, 0.9fr) minmax(0, 1.4fr);
  gap: 24px;
  align-items: start;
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
