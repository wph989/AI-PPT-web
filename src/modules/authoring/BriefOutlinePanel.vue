<template>
  <section class="brief-outline-panel" aria-label="创作简报与大纲">
    <header class="panel-heading">
      <h3 ref="heading" tabindex="-1">创作简报与大纲</h3>
      <ElButton
        v-if="editing || pending || error || reloading"
        :disabled="busy"
        @click="reload"
        native-type="button"
        >读取最新</ElButton
      >
    </header>
    <p v-if="busy" role="status">正在核对简报与大纲…</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="readonly" class="muted">生成期间只读，可在对话中调整要求。</p>
    <p v-if="editing && !pending && !editEtag" class="pending-notice" role="status">
      编辑内容已保留。请比较最新状态，再决定是否按当前修订重新提交。
      <ElButton
        :disabled="busy || !canEdit || readonly"
        @click="confirmRevision"
        native-type="button"
      >
        使用当前修订继续编辑
      </ElButton>
    </p>
    <p v-if="pending" class="pending-notice" role="status">
      原保存请求待核对，已保留原内容与修订，不会自动覆盖新内容。
      <ElButton :disabled="busy || !canEdit" @click="reconcile" native-type="button"
        >核对原保存请求</ElButton
      >
    </p>
    <details :open="editing === 'brief'">
      <summary ref="briefSummary">
        创作简报{{ brief && (editing || pending) ? ` · 修订 ${brief.revision}` : '' }}
      </summary>
      <template v-if="brief">
        <form v-if="editing === 'brief' && briefDraft" @submit.prevent="save('brief')">
          <fieldset :disabled="busy || !!pending || !canEdit || readonly">
            <label>主题<input v-model="briefDraft.topic" required maxlength="500" /></label>
            <label>受众<input v-model="briefDraft.audience" required maxlength="300" /></label>
            <label
              >表达目标<textarea v-model="briefDraft.goal" required maxlength="1000" rows="3" />
            </label>
            <div class="brief-grid">
              <label>语言<input v-model="briefDraft.language" required maxlength="35" /></label>
              <label
                >期望页数<input
                  v-model.number="briefDraft.pageCount"
                  type="number"
                  min="1"
                  max="500"
                  required
              /></label>
            </div>
            <label>语气<input v-model="briefDraft.tone" required maxlength="200" /></label>
            <label>附加约束（每行一项）<textarea v-model="constraints" rows="3" /></label>
            <div class="row-actions">
              <ElButton native-type="submit" type="primary">保存简报</ElButton
              ><ElButton native-type="button" @click="cancelEdit">取消编辑</ElButton>
            </div>
          </fieldset>
        </form>
        <template v-else>
          <p class="brief-topic">{{ brief.content.topic }}</p>
          <dl>
            <dt>受众</dt>
            <dd>{{ brief.content.audience }}</dd>
            <dt>目标</dt>
            <dd>{{ brief.content.goal }}</dd>
            <dt>语言 / 页数 / 语气</dt>
            <dd>
              {{ brief.content.language }} · {{ brief.content.pageCount }} 页 ·
              {{ brief.content.tone }}
            </dd>
          </dl>
          <ul v-if="brief.content.constraints.length">
            <li v-for="(item, index) in brief.content.constraints" :key="index">{{ item }}</li>
          </ul>
          <ElButton
            :disabled="!canEdit || readonly || busy || !!pending || !!editing"
            @click="edit('brief')"
            native-type="button"
          >
            编辑简报
          </ElButton>
        </template>
      </template>
      <p v-else class="muted">暂未读取到创作简报。</p>
    </details>
    <details :open="editing === 'outline' || !!outline?.content.pages.length">
      <summary ref="outlineSummary">
        当前大纲{{ outline ? ` · ${outline.content.pages.length} 页` : '' }}
      </summary>
      <template v-if="outline">
        <form v-if="editing === 'outline' && outlineDraft" @submit.prevent="save('outline')">
          <fieldset :disabled="busy || !!pending || !canEdit || readonly">
            <article
              v-for="(item, index) in outlineDraft.pages"
              :key="item.clientItemId"
              class="outline-item"
            >
              <strong>第 {{ index + 1 }} 页</strong>
              <label>标题<input v-model="item.title" required maxlength="200" /></label>
              <label>本页目的<input v-model="item.purpose" required maxlength="1000" /></label>
              <label
                >要点（每行一项）<textarea
                  :value="item.points.join('\n')"
                  rows="3"
                  @input="item.points = lines(($event.target as HTMLTextAreaElement).value)"
                />
              </label>
              <div class="row-actions">
                <ElButton native-type="button" :disabled="index === 0" @click="move(index, -1)"
                  >上移</ElButton
                >
                <ElButton
                  native-type="button"
                  :disabled="index === outlineDraft.pages.length - 1"
                  @click="move(index, 1)"
                >
                  下移
                </ElButton>
                <ElButton native-type="button" @click="outlineDraft.pages.splice(index, 1)">
                  移除此大纲项
                </ElButton>
              </div>
            </article>
            <div class="row-actions">
              <ElButton native-type="button" @click="addPage">添加大纲项</ElButton
              ><ElButton native-type="submit" type="primary">保存大纲</ElButton
              ><ElButton native-type="button" @click="cancelEdit">取消编辑</ElButton>
            </div>
          </fieldset>
        </form>
        <template v-else>
          <ol v-if="outline.content.pages.length" class="outline-list">
            <li v-for="item in outline.content.pages" :key="item.clientItemId">
              <strong>{{ item.title }}</strong>
              <p>{{ item.purpose }}</p>
              <ul>
                <li v-for="(point, index) in item.points" :key="index">{{ point }}</li>
              </ul>
            </li>
          </ol>
          <p v-else class="muted">尚无大纲，可以先在对话中生成。</p>
          <ElButton
            :disabled="!canEdit || readonly || busy || !!pending || !!editing"
            @click="edit('outline')"
            native-type="button"
          >
            编辑大纲
          </ElButton>
        </template>
      </template>
      <p v-else class="muted">暂未读取到当前大纲。</p>
    </details>
  </section>
</template>
<script setup lang="ts">
import { recoverySession } from '../shared/recovery-storage'

import { ElButton } from 'element-plus'

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type {
  Accepted,
  Brief,
  BriefRevision,
  OutlineInput,
  OutlineRevision,
  Task,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { api, ApiError, isAccessDenied } from '../shared/api'
import { useBackgroundPolling } from '../shared/background-polling'
import { useSession } from '../identity/session'
import {
  authoringRecoveryKey,
  readAuthoringRequest,
  type AuthoringRequest,
} from './authoring-recovery'

const props = defineProps<{ deckId: string; readonly: boolean; revision: number }>()
const emit = defineEmits<{ changed: [] }>()
const session = useSession(),
  owner = session.me?.user.id ?? ''
const canEdit = computed(() => !!session.me?.personalActions.includes('deck.edit'))
const canReadTask = computed(() => !!session.me?.personalActions.includes('task.read'))
const brief = ref<BriefRevision | null>(null),
  outline = ref<OutlineRevision | null>(null)
const briefDraft = ref<Brief | null>(null),
  outlineDraft = ref<OutlineInput | null>(null)
const editing = ref<'brief' | 'outline' | null>(null),
  constraints = ref('')
const briefSummary = ref<HTMLElement | null>(null),
  outlineSummary = ref<HTMLElement | null>(null)
const heading = ref<HTMLElement | null>(null)
const pending = ref<AuthoringRequest | null>(null),
  busy = ref(false),
  reloading = ref(false),
  error = ref(''),
  notice = ref('')
let active = true,
  blocked = false
const valid = () =>
  active && session.me?.user.id === owner && !!session.me?.personalActions.includes('deck.read')
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
const lines = (value: string) =>
  value
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean)
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const storageKey = authoringRecoveryKey(owner, props.deckId)
const etags: Record<'brief' | 'outline', string | null> = { brief: null, outline: null }
function persist() {
  recoverySession.setItem(storageKey, JSON.stringify(pending.value))
}
function clearPending() {
  recoverySession.removeItem(storageKey)
  pending.value = null
}
function fail(value: unknown) {
  error.value = value instanceof Error ? value.message : '简报或大纲请求失败。'
  if (isAccessDenied(value)) {
    brief.value = null
    outline.value = null
    briefDraft.value = null
    outlineDraft.value = null
  }
}
async function read() {
  const [b, o] = await Promise.all([
    api.request<BriefRevision>(`/decks/${props.deckId}/brief`, { schema: 'BriefRevision' }),
    api.request<OutlineRevision>(`/decks/${props.deckId}/outline`, { schema: 'OutlineRevision' }),
  ])
  if (!valid()) return
  if (b.data.deckId !== props.deckId || o.data.deckId !== props.deckId)
    throw new Error('简报或大纲不属于当前文稿。')
  brief.value = b.data
  outline.value = o.data
  etags.brief = b.etag
  etags.outline = o.etag
}
async function load() {
  if (busy.value || !valid()) return
  busy.value = true
  error.value = ''
  try {
    await read()
    if (valid() && editing.value)
      notice.value = '已读取最新状态，保留当前编辑内容；保存仍按开始编辑时的修订校验。'
  } catch (value) {
    if (valid()) fail(value)
  } finally {
    if (valid()) busy.value = false
  }
}
async function reload() {
  reloading.value = true
  try {
    await load()
  } finally {
    reloading.value = false
  }
  await nextTick()
  // 读取成功后恢复常态布局；入口消失时把焦点交还面板标题。
  if (valid() && !editing.value && !pending.value && !error.value) heading.value?.focus()
}
const editEtag = ref<string | null>(null)
async function cancelEdit() {
  const target = editing.value === 'brief' ? briefSummary : outlineSummary
  editing.value = null
  await nextTick()
  // 表单卸载时把焦点交还所属折叠标题，避免键盘焦点掉回文档根节点。
  if (valid()) target.value?.focus()
}
function edit(kind: 'brief' | 'outline') {
  if (blocked || pending.value || !canEdit.value || props.readonly) return
  editEtag.value = etags[kind]
  if (!editEtag.value) {
    error.value = '缺少资源修订，请先读取最新状态。'
    return
  }
  editing.value = kind
  if (kind === 'brief' && brief.value) {
    briefDraft.value = clone(brief.value.content)
    constraints.value = briefDraft.value.constraints.join('\n')
  }
  if (kind === 'outline' && outline.value) outlineDraft.value = clone(outline.value.content)
}
function addPage() {
  outlineDraft.value?.pages.push({
    clientItemId: crypto.randomUUID(),
    title: '',
    purpose: '',
    points: [],
  })
}
function confirmRevision() {
  if (!editing.value || pending.value || !valid() || !canEdit.value || props.readonly) return
  editEtag.value = etags[editing.value]
  notice.value = '已选择当前修订，请确认编辑内容后再次点击保存。'
}
function move(index: number, delta: number) {
  const pages = outlineDraft.value?.pages
  if (!pages || index + delta < 0 || index + delta >= pages.length) return
  const [item] = pages.splice(index, 1)
  pages.splice(index + delta, 0, item)
}
async function save(kind: 'brief' | 'outline') {
  if (
    !valid() ||
    !canEdit.value ||
    props.readonly ||
    busy.value ||
    pending.value ||
    blocked ||
    !editEtag.value
  )
    return
  const body =
    kind === 'brief'
      ? { ...briefDraft.value!, constraints: lines(constraints.value) }
      : outlineDraft.value!
  if (publicValidator.check(kind === 'brief' ? 'Brief' : 'OutlineInput', body).length) {
    error.value = '请检查必填字段、页数和各项长度。'
    return
  }
  pending.value = {
    version: 1,
    ownerId: owner,
    deckId: props.deckId,
    kind,
    body: clone(body),
    etag: editEtag.value,
    taskId: null,
  }
  try {
    persist()
  } catch (value) {
    pending.value = null
    fail(value)
    return
  }
  await reconcile()
}
const settledStates = ['succeeded', 'failed', 'cancelled', 'skipped']
// 原保存已受理时跟进后台任务；所在工作区停用或标签页隐藏期间停表，回来后接着跟进。
const polling = useBackgroundPolling({
  nextDelay: () =>
    valid() && canEdit.value && canReadTask.value && pending.value?.taskId ? 2000 : null,
  read: () => followSave(),
})
// 等待后台结果期间只读任务状态，不占用面板也不反复改写提示；到终态或读取失败才交给完整核对说明结果。
async function followSave() {
  const taskId = pending.value?.taskId
  if (!taskId || !valid() || busy.value) return
  let settled = true
  try {
    const { data: task } = await api.request<Task>(`/tasks/${taskId}`, { schema: 'Task' })
    settled = settledStates.includes(task.state)
  } catch {
    // 失败原因由完整核对呈现。
  }
  if (valid() && pending.value?.taskId === taskId && settled) void reconcile()
}
async function reconcile() {
  if (!valid() || !pending.value || busy.value || !canEdit.value || blocked) return
  const request = clone(pending.value)
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    if (!request.taskId) {
      // 明确核对时只复用原正文与ETag；不能改用最新修订自动重放。
      const result = await api.request<Accepted>(`/decks/${props.deckId}/${request.kind}`, {
        method: 'PUT',
        body: request.body,
        etag: request.etag,
        schema: 'Accepted',
      })
      if (!valid()) return
      if (result.data.resourceId !== props.deckId) throw new Error('保存回执不属于当前文稿。')
      request.taskId = result.data.taskId
      pending.value = request
      persist()
    }
    if (!canReadTask.value) {
      notice.value = '保存已受理，当前无任务读取权限；保留原请求，待权限恢复后核对。'
      return
    }
    const { data: task } = await api.request<Task>(`/tasks/${request.taskId}`, { schema: 'Task' })
    if (!valid()) return
    if (
      task.ownerId !== owner ||
      task.deckId !== props.deckId ||
      task.capability !== 'authoring.revise'
    )
      throw new Error('保存任务身份不一致。')
    if (!settledStates.includes(task.state)) {
      notice.value = '保存已受理，正在等待后台结果。'
      return
    }
    await read()
    if (!valid()) return
    clearPending()
    if (task.state === 'succeeded') {
      editing.value = null
      notice.value = same(
        request.body,
        request.kind === 'brief' ? brief.value?.content : outline.value?.content
      )
        ? '已保存并读取当前内容。'
        : '原请求已完成，当前内容之后又有变更，请查看最新状态。'
      emit('changed')
    } else {
      error.value =
        task.error?.message ??
        '原保存未完成，已保留编辑内容。请先比较最新状态，再明确开始新的编辑。'
      // 原任务已终态才解除未知屏障，用户重新进入编辑后才会取得新的ETag。
      editEtag.value = null
    }
  } catch (value) {
    if (!valid()) return
    if (value instanceof ApiError && value.status === 412) {
      try {
        await read()
      } catch (readError) {
        // 未能读到当前状态时不能解除未知屏障，否则用户可能另发一次覆盖请求。
        if (valid()) fail(readError)
        return
      }
      if (!valid()) return
      if (
        same(request.body, request.kind === 'brief' ? brief.value?.content : outline.value?.content)
      ) {
        clearPending()
        editing.value = null
        notice.value = '原修订已过期，当前内容符合原请求，请以当前状态为准。'
      } else {
        clearPending()
        editEtag.value = null
        error.value = '原修订已过期，当前内容与原请求不同。未自动覆盖，请比较后重新确认。'
      }
    } else fail(value)
  } finally {
    if (valid()) {
      busy.value = false
      polling.schedule()
    }
  }
}
try {
  pending.value = readAuthoringRequest(owner, props.deckId)
  if (pending.value) {
    editing.value = pending.value.kind
    editEtag.value = pending.value.etag
    if (pending.value.kind === 'brief') {
      briefDraft.value = clone(pending.value.body as Brief)
      constraints.value = briefDraft.value.constraints.join('\n')
    } else outlineDraft.value = clone(pending.value.body as OutlineInput)
  }
} catch (value) {
  blocked = true
  fail(value)
}
// 逐项比较：会话被重新读取但账号和权限没变时，不重新请求简报与大纲。
watch(
  [() => props.revision, () => session.me?.user.id, () => session.me?.personalActions.join(',')],
  () => {
    if (!valid()) {
      brief.value = null
      outline.value = null
      briefDraft.value = null
      outlineDraft.value = null
      editing.value = null
      editEtag.value = null
      polling.stop()
      return
    }
    if (pending.value?.taskId) void reconcile()
    else void load()
  },
  { immediate: true }
)
onBeforeUnmount(() => {
  active = false
})
</script>
<style scoped>
.brief-outline-panel {
  border-block: 1px solid var(--ui-border);
  padding-block: 16px;
}
.panel-heading,
.row-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.panel-heading h3 {
  margin: 0;
}
details {
  margin-top: 16px;
}
summary {
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
}
label {
  display: grid;
  gap: 6px;
  margin-block: 12px;
}
input,
textarea {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
}
fieldset {
  border: 0;
  padding: 0;
  margin: 0;
  min-width: 0;
}
.brief-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
dl {
  margin-block: 12px;
}
dt {
  color: var(--ui-muted);
  font-size: 14px;
  margin-top: 8px;
}
dd {
  margin: 4px 0;
  overflow-wrap: anywhere;
}
.brief-topic {
  font-weight: 600;
}
.outline-item {
  margin-block: 12px;
  padding: 12px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
}
.outline-list {
  padding-left: 24px;
}
.outline-list > li {
  margin-block: 12px;
}
.outline-list p {
  margin-block: 6px;
}
.outline-list ul {
  padding-left: 20px;
}
.pending-notice {
  background: #eff5ff;
  padding: 12px;
  border-radius: var(--ui-radius);
}
</style>
