<template>
  <section class="brief-outline-panel space-y-3" :aria-label="translate('authoring.briefOutline')">
    <header class="flex items-center justify-between gap-2">
      <h3
        ref="heading"
        tabindex="-1"
        class="text-sm font-semibold text-foreground focus:outline-none"
      >
        {{ translate('authoring.briefOutline') }}
      </h3>
      <Button
        v-if="editing || pending || error || reloading"
        variant="outline"
        size="sm"
        :disabled="busy"
        @click="reload"
      >
        {{ translate('authoring.reloadLatest') }}
      </Button>
    </header>
    <p v-if="busy" role="status" class="text-xs text-muted-foreground">
      {{ translate('authoring.checkingBriefOutline') }}
    </p>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <p v-if="notice" role="status" class="text-xs text-[var(--status-success-fg)]">{{ notice }}</p>

    <Alert v-if="editing && !pending && !editEtag" tone="info" live-role="status">
      {{ translate('authoring.revisionConflict') }}
      <template #actions>
        <Button
          size="sm"
          variant="outline"
          :disabled="busy || !canEdit || readonly"
          @click="confirmRevision"
        >
          {{ translate('authoring.continueWithRevision') }}
        </Button>
      </template>
    </Alert>

    <Alert v-if="pending" tone="warning" live-role="status">
      {{ translate('authoring.pendingSave') }}
      <template #actions>
        <Button size="sm" variant="outline" :disabled="busy || !canEdit" @click="reconcile">
          {{ translate('authoring.reconcileSave') }}
        </Button>
      </template>
    </Alert>

    <Accordion v-model="openPanels" class="bg-card">
      <AccordionItem ref="briefItemRef" value="brief">
        <template #title>
          {{ translate('authoring.brief') }}{{ brief && pending ? ` · ${brief.revision}` : '' }}
        </template>
        <template v-if="brief">
          <form v-if="editing === 'brief' && briefDraft" @submit.prevent="save('brief')">
            <fieldset
              class="grid gap-3 border-0 p-0 m-0"
              :disabled="busy || !!pending || !canEdit || readonly"
            >
              <label class="grid gap-1 text-xs font-medium text-foreground">
                {{ translate('authoring.topic') }}
                <Input
                  v-model="briefDraft.topic"
                  size="sm"
                  :disabled="busy || !!pending || !canEdit || readonly"
                  required
                  :maxlength="500"
                />
              </label>
              <label class="grid gap-1 text-xs font-medium text-foreground">
                {{ translate('authoring.audience') }}
                <Input
                  v-model="briefDraft.audience"
                  size="sm"
                  :disabled="busy || !!pending || !canEdit || readonly"
                  required
                  :maxlength="300"
                />
              </label>
              <label class="grid gap-1 text-xs font-medium text-foreground">
                {{ translate('authoring.goal') }}
                <Textarea
                  v-model="briefDraft.goal"
                  :disabled="busy || !!pending || !canEdit || readonly"
                  :rows="3"
                  required
                  :maxlength="1000"
                />
              </label>
              <div class="grid grid-cols-1 gap-3 @sm/side:grid-cols-2">
                <label class="grid gap-1 text-xs font-medium text-foreground">
                  {{ translate('authoring.language') }}
                  <Input
                    v-model="briefDraft.language"
                    size="sm"
                    :disabled="busy || !!pending || !canEdit || readonly"
                    required
                    :maxlength="35"
                  />
                </label>
                <label class="grid gap-1 text-xs font-medium text-foreground">
                  {{ translate('authoring.pageCount') }}
                  <Input
                    v-model="briefDraft.pageCount"
                    size="sm"
                    :disabled="busy || !!pending || !canEdit || readonly"
                    type="number"
                    min="1"
                    max="500"
                    required
                    @update:model-value="briefDraft.pageCount = Number($event) || 1"
                  />
                </label>
              </div>
              <label class="grid gap-1 text-xs font-medium text-foreground">
                {{ translate('authoring.tone') }}
                <Input
                  v-model="briefDraft.tone"
                  size="sm"
                  :disabled="busy || !!pending || !canEdit || readonly"
                  required
                  :maxlength="200"
                />
              </label>
              <label class="grid gap-1 text-xs font-medium text-foreground">
                {{ translate('authoring.constraints') }}
                <Textarea
                  v-model="constraints"
                  :disabled="busy || !!pending || !canEdit || readonly"
                  :rows="3"
                />
              </label>
              <div class="flex flex-wrap items-center gap-2 pt-1">
                <Button type="submit" size="sm">{{ translate('authoring.saveBrief') }}</Button>
                <Button variant="outline" size="sm" @click="cancelEdit">{{
                  translate('authoring.cancelEdit')
                }}</Button>
              </div>
            </fieldset>
          </form>
          <div v-else class="space-y-3 text-xs">
            <p class="text-sm font-medium text-foreground">{{ brief.content.topic }}</p>
            <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 m-0">
              <dt class="text-muted-foreground">{{ translate('authoring.audience') }}</dt>
              <dd class="m-0 text-foreground">{{ brief.content.audience }}</dd>
              <dt class="text-muted-foreground">{{ translate('authoring.goal') }}</dt>
              <dd class="m-0 text-foreground">{{ brief.content.goal }}</dd>
              <dt class="text-muted-foreground">{{ translate('authoring.briefSummary') }}</dt>
              <dd class="m-0 text-foreground">
                {{ brief.content.language }} · {{ brief.content.pageCount }} ·
                {{ brief.content.tone }}
              </dd>
            </dl>
            <ul
              v-if="brief.content.constraints.length"
              class="list-disc pl-4 space-y-0.5 text-muted-foreground"
            >
              <li v-for="(item, index) in brief.content.constraints" :key="index">{{ item }}</li>
            </ul>
            <Button
              variant="outline"
              size="sm"
              :disabled="!canEdit || readonly || busy || !!pending || !!editing"
              @click="edit('brief')"
            >
              {{ translate('authoring.editBrief') }}
            </Button>
          </div>
        </template>
        <p v-else class="text-xs text-muted-foreground">
          {{ translate('authoring.briefUnavailable') }}
        </p>
      </AccordionItem>

      <AccordionItem ref="outlineItemRef" value="outline">
        <template #title>
          {{ translate('authoring.outline')
          }}{{ outline ? ` · ${outline.content.pages.length}` : '' }}
        </template>
        <template v-if="outline">
          <form v-if="editing === 'outline' && outlineDraft" @submit.prevent="save('outline')">
            <fieldset
              class="space-y-3 border-0 p-0 m-0"
              :disabled="busy || !!pending || !canEdit || readonly"
            >
              <article
                v-for="(item, index) in outlineDraft.pages"
                :key="item.clientItemId"
                class="rounded-xl border border-border bg-card p-3 space-y-2.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
              >
                <strong class="block text-xs font-semibold text-foreground">{{
                  translate('authoring.pageNumber').replace('{number}', String(index + 1))
                }}</strong>
                <label class="grid gap-1 text-xs font-medium text-foreground">
                  {{ translate('authoring.pageTitle') }}
                  <Input
                    v-model="item.title"
                    size="sm"
                    :disabled="busy || !!pending || !canEdit || readonly"
                    required
                    :maxlength="200"
                  />
                </label>
                <label class="grid gap-1 text-xs font-medium text-foreground">
                  {{ translate('authoring.pagePurpose') }}
                  <Input
                    v-model="item.purpose"
                    size="sm"
                    :disabled="busy || !!pending || !canEdit || readonly"
                    required
                    :maxlength="1000"
                  />
                </label>
                <label class="grid gap-1 text-xs font-medium text-foreground">
                  {{ translate('authoring.keyPoints') }}
                  <Textarea
                    :model-value="item.points.join('\n')"
                    :disabled="busy || !!pending || !canEdit || readonly"
                    :rows="3"
                    @update:model-value="item.points = lines($event)"
                  />
                </label>
                <div class="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    :disabled="index === 0"
                    @click="move(index, -1)"
                  >
                    {{ translate('authoring.moveUp') }}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    :disabled="index === outlineDraft.pages.length - 1"
                    @click="move(index, 1)"
                  >
                    {{ translate('authoring.moveDown') }}
                  </Button>
                  <Button
                    variant="destructive-outline"
                    size="sm"
                    @click="outlineDraft.pages.splice(index, 1)"
                  >
                    {{ translate('authoring.removeOutlineItem') }}
                  </Button>
                </div>
              </article>
              <div class="flex flex-wrap items-center gap-2 pt-1">
                <Button variant="outline" size="sm" @click="addPage">{{
                  translate('authoring.addOutlineItem')
                }}</Button>
                <Button type="submit" size="sm">{{ translate('authoring.saveOutline') }}</Button>
                <Button variant="outline" size="sm" @click="cancelEdit">{{
                  translate('authoring.cancelEdit')
                }}</Button>
              </div>
            </fieldset>
          </form>
          <div v-else class="space-y-3 text-xs">
            <ol v-if="outline.content.pages.length" class="space-y-2.5">
              <li
                v-for="item in outline.content.pages"
                :key="item.clientItemId"
                class="rounded-lg bg-secondary px-3 py-2 space-y-1"
              >
                <strong class="block text-foreground font-medium">{{ item.title }}</strong>
                <p class="text-muted-foreground">{{ item.purpose }}</p>
                <ul class="list-disc pl-4 text-muted-foreground space-y-0.5">
                  <li v-for="(point, index) in item.points" :key="index">{{ point }}</li>
                </ul>
              </li>
            </ol>
            <p v-else class="text-muted-foreground">{{ translate('authoring.outlineEmpty') }}</p>
            <Button
              variant="outline"
              size="sm"
              :disabled="!canEdit || readonly || busy || !!pending || !!editing"
              @click="edit('outline')"
            >
              {{ translate('authoring.editOutline') }}
            </Button>
          </div>
        </template>
        <p v-else class="text-xs text-muted-foreground">
          {{ translate('authoring.outlineUnavailable') }}
        </p>
      </AccordionItem>
    </Accordion>
  </section>
</template>
<script setup lang="ts">
import { recoverySession } from '../shared/recovery-storage'

import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Textarea from '@/components/ui/Textarea.vue'
import { useLocale } from '../i18n'

import {
  computed,
  nextTick,
  onBeforeUnmount,
  ref,
  toRaw,
  watch,
  type ComponentPublicInstance,
} from 'vue'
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
const { translate } = useLocale()
const canEdit = computed(() => !!session.me?.personalActions.includes('deck.edit'))
const canReadTask = computed(() => !!session.me?.personalActions.includes('task.read'))
const brief = ref<BriefRevision | null>(null),
  outline = ref<OutlineRevision | null>(null)
const briefDraft = ref<Brief | null>(null),
  outlineDraft = ref<OutlineInput | null>(null)
const editing = ref<'brief' | 'outline' | null>(null),
  constraints = ref('')
const briefItemRef = ref<ComponentPublicInstance | null>(null),
  outlineItemRef = ref<ComponentPublicInstance | null>(null)
const openPanels = ref<string[]>([])
function ensurePanelOpen(name: 'brief' | 'outline') {
  if (!openPanels.value.includes(name)) openPanels.value = [...openPanels.value, name]
}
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
  return structuredClone(toRaw(value))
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
  error.value = value instanceof Error ? value.message : translate('authoring.requestFailed')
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
    throw new Error(translate('authoring.resourceMismatch'))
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
    if (valid() && editing.value) notice.value = translate('authoring.loadedKeepingDraft')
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
  const target = editing.value === 'brief' ? briefItemRef : outlineItemRef
  editing.value = null
  await nextTick()
  // 表单卸载时把焦点交还所属折叠标题，避免键盘焦点掉回文档根节点。
  if (valid()) {
    const header = (target.value?.$el as HTMLElement | undefined)?.querySelector<HTMLElement>(
      'button'
    )
    header?.focus()
  }
}
function edit(kind: 'brief' | 'outline') {
  if (blocked || pending.value || !canEdit.value || props.readonly) return
  editEtag.value = etags[kind]
  if (!editEtag.value) {
    error.value = translate('authoring.missingRevision')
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
  notice.value = translate('authoring.revisionSelected')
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
    error.value = translate('authoring.validationFailed')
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
      if (result.data.resourceId !== props.deckId)
        throw new Error(translate('authoring.receiptMismatch'))
      request.taskId = result.data.taskId
      pending.value = request
      persist()
    }
    if (!canReadTask.value) {
      notice.value = translate('authoring.acceptedNoTaskAccess')
      return
    }
    const { data: task } = await api.request<Task>(`/tasks/${request.taskId}`, { schema: 'Task' })
    if (!valid()) return
    if (
      task.ownerId !== owner ||
      task.deckId !== props.deckId ||
      task.capability !== 'authoring.revise'
    )
      throw new Error(translate('authoring.taskMismatch'))
    if (!settledStates.includes(task.state)) {
      notice.value = translate('authoring.waitingTask')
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
        ? translate('authoring.saved')
        : translate('authoring.savedThenChanged')
      emit('changed')
    } else {
      error.value = task.error?.message ?? translate('authoring.saveFailed')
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
        notice.value = translate('authoring.revisionExpiredSame')
      } else {
        clearPending()
        editEtag.value = null
        error.value = translate('authoring.revisionExpiredChanged')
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
watch(
  editing,
  (kind, previous) => {
    if (kind) ensurePanelOpen(kind)
    else if (previous === 'brief') {
      openPanels.value = openPanels.value.filter((name) => name !== 'brief')
    } else if (previous === 'outline' && !outline.value?.content.pages.length) {
      openPanels.value = openPanels.value.filter((name) => name !== 'outline')
    }
  },
  { immediate: true }
)
watch(
  () => !!outline.value?.content.pages.length,
  (hasPages) => {
    if (hasPages) ensurePanelOpen('outline')
  },
  { immediate: true }
)
onBeforeUnmount(() => {
  active = false
})
</script>
<style scoped>
.brief-outline-panel {
  border-block: 1px solid var(--border);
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
.brief-outline-collapse {
  margin-top: 16px;
}
.brief-outline-collapse :deep(.el-collapse-item__header) {
  font-size: 16px;
  font-weight: 600;
}
label {
  display: grid;
  gap: 6px;
  margin-block: 12px;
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
  color: var(--muted-foreground);
  font-size: 13px;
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
  background: var(--secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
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
</style>
