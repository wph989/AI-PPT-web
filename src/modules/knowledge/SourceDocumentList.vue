<template>
  <div class="min-w-0 space-y-4">
    <Alert v-if="list.error || error" tone="error">{{ list.error || error }}</Alert>
    <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
    <form class="flex flex-wrap items-end gap-3" @submit.prevent="search">
      <div class="min-w-[220px] max-w-xs flex-1 space-y-1.5">
        <label :for="ids.query" class="block text-xs font-medium text-muted-foreground"
          >搜索资料</label
        >
        <Input
          :id="ids.query"
          v-model="draft.query"
          clearable
          :disabled="!!writeLock"
          maxlength="200"
          placeholder="按资料名称搜索"
          @clear="search"
        />
      </div>
      <div class="w-44 space-y-1.5">
        <label :for="ids.state" class="block text-xs font-medium text-muted-foreground"
          >资料状态</label
        >
        <Select
          :id="ids.state"
          v-model="draft.state"
          :options="stateOptions"
          placeholder="全部状态"
          :disabled="!!writeLock"
          class="w-full"
        />
      </div>
      <div class="w-44 space-y-1.5">
        <label :for="ids.fileType" class="block text-xs font-medium text-muted-foreground"
          >文件类型</label
        >
        <Select
          :id="ids.fileType"
          v-model="draft.fileType"
          :options="fileTypeOptions"
          placeholder="全部类型"
          :disabled="!!writeLock"
          class="w-full"
        />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          :disabled="!!writeLock || !canRead"
          :title="canRead ? lockedTitle('查询资料') : '需要资料读取权限才能查询资料'"
          type="submit"
          variant="secondary"
        >
          查询资料
        </Button>
        <Button
          variant="outline"
          :disabled="!!writeLock || !canRead"
          :title="canRead ? lockedTitle('刷新资料') : '需要资料读取权限才能刷新资料'"
          @click="refresh"
        >
          刷新资料
        </Button>
        <Button
          v-if="Object.values(draft).some(Boolean) || Object.values(list.filters).some(Boolean)"
          variant="outline"
          :disabled="!!writeLock"
          @click="clearFilters"
        >
          清除筛选
        </Button>
        <span class="text-xs text-muted-foreground">{{ list.items.length }} 份已加载资料</span>
      </div>
    </form>
    <Table v-if="list.items.length">
      <TableHeader>
        <TableRow>
          <TableHead v-if="canManageSources" class="w-12">
            <Checkbox
              :model-value="allSelected"
              :indeterminate="list.selectedIds.length > 0 && !allSelected"
              :disabled="locked || !selectable.length"
              @update:model-value="selectPage"
            >
              <span class="sr-only">选择本页全部资料</span>
            </Checkbox>
          </TableHead>
          <TableHead class="min-w-[220px]">资料</TableHead>
          <TableHead class="min-w-[130px]">状态</TableHead>
          <TableHead class="min-w-[130px]">版本</TableHead>
          <TableHead class="min-w-[260px]">操作</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="item in list.items" :key="item.id">
          <TableCell v-if="canManageSources" class="w-12">
            <Checkbox
              :model-value="list.selectedIds.includes(item.id)"
              :disabled="locked || item.status === 'deleting'"
              @update:model-value="toggleItem(item.id, $event)"
            >
              <span class="sr-only">选择资料：{{ item.title }}</span>
            </Checkbox>
          </TableCell>
          <TableCell>
            <div class="space-y-1">
              <span
                class="inline-block rounded-sm bg-[var(--status-brand-bg)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--status-brand-fg)]"
              >
                {{ item.fileType?.toUpperCase() ?? '文件' }}
              </span>
              <strong class="block text-sm font-semibold text-foreground">{{ item.title }}</strong>
              <small class="block text-xs text-muted-foreground">{{ item.assetName }}</small>
              <small v-if="item.failureCode" class="block text-xs text-destructive">
                {{ item.failureCode }} ·
                {{ item.currentVersionId ? '旧有效版保留' : '未生成有效版' }}
              </small>
            </div>
          </TableCell>
          <TableCell class="whitespace-nowrap">
            <Badge :tone="stateTones[item.status]">{{ stateNames[item.status] }}</Badge>
            <small v-if="item.pendingVersionId" class="mt-1 block text-xs text-muted-foreground">
              新版{{ item.activeTaskId ? '正在处理' : '处理失败' }}
            </small>
          </TableCell>
          <TableCell class="whitespace-nowrap text-muted-foreground">
            {{ item.currentVersionId ? '有有效版本' : '尚无有效版本' }}
          </TableCell>
          <TableCell class="whitespace-nowrap">
            <div class="flex flex-wrap items-center gap-1.5">
              <TaskLink
                v-if="item.activeTaskId"
                :task-id="item.activeTaskId"
                :can-read="actions.includes('task.read')"
              />
              <Button
                variant="outline"
                size="sm"
                :disabled="locked"
                :title="lockedTitle('查看版本')"
                @click="emit('versions', item, $event.currentTarget as HTMLElement)"
              >
                查看版本
              </Button>
              <Button
                variant="ghost"
                size="sm"
                :disabled="locked || !canManageSources || item.status === 'deleting'"
                :title="
                  !canManageSources
                    ? '需要资料管理权限'
                    : item.status === 'deleting'
                      ? '资料删除处理中'
                      : lockedTitle('重命名')
                "
                @click="rename(item, $event)"
              >
                重命名
              </Button>
              <Button
                variant="ghost"
                size="sm"
                :disabled="
                  locked || !!replaceBlock || !!item.activeTaskId || item.status === 'deleting'
                "
                :title="
                  replaceBlock ||
                  (item.activeTaskId
                    ? '当前资料仍有处理任务，完成后才能替换原件'
                    : item.status === 'deleting'
                      ? '资料删除处理中'
                      : lockedTitle('替换原件'))
                "
                @click="emit('replace', item, $event.currentTarget as HTMLElement)"
              >
                替换原件
              </Button>
              <Button
                variant="ghost"
                size="sm"
                :disabled="locked || !canManageSources || item.status === 'deleting'"
                :title="
                  !canManageSources
                    ? '需要资料管理权限才能切换状态'
                    : item.status === 'deleting'
                      ? '资料删除处理中'
                      : lockedTitle('启用或停用资料')
                "
                @click="toggle(item)"
              >
                {{ item.enabled === false ? '启用' : '停用' }}
              </Button>
              <Button
                v-if="item.failureCode || item.status === 'failed'"
                variant="outline"
                size="sm"
                :disabled="locked || !canManageSources || !canRetry"
                :title="
                  !canManageSources
                    ? '需要资料管理权限才能重试解析'
                    : !canRetry
                      ? '需要任务控制权限才能重试解析'
                      : lockedTitle('重试解析')
                "
                @click="rowRetry(item)"
              >
                重试解析
              </Button>
              <Button
                variant="ghost"
                size="sm"
                class="text-destructive hover:bg-destructive/10 hover:text-destructive"
                :disabled="locked || !canManageSources || item.status === 'deleting'"
                :title="
                  !canManageSources
                    ? '需要资料管理权限'
                    : item.status === 'deleting'
                      ? '资料删除处理中'
                      : lockedTitle('删除') || '先确认资料与引用影响，再受理删除'
                "
                @click="openDelete(item, $event)"
              >
                删除
              </Button>
            </div>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
    <SourceDeleteDialog
      v-if="deleting"
      :key="deleting.id"
      :source="deleting"
      :workspace-id="knowledge.workspaceId"
      :can-manage="canManageSources"
      :can-read-task="actions.includes('task.read')"
      :trigger="deleteTrigger"
      @close="closeDelete"
      @deleted="deleted"
    />
    <SourceRenamePanel
      v-if="renaming"
      :key="renaming.id"
      :source="renaming"
      :workspace-id="knowledge.workspaceId"
      @close="closeRename"
      @changed="renamed"
      @denied="renameDenied"
    />
    <SourceBatchPanel
      v-if="canManageSources"
      :knowledge="knowledge"
      :selected="list.selected"
      :can-manage="canManageSources"
      :can-retry="canRetry"
      :can-read-task="actions.includes('task.read')"
      :disabled="!!lockReason || toggling || list.busy || !!renaming"
      @locked="batchLocked = $event"
      @completed="batchCompleted"
    />
    <EmptyState
      v-if="!list.items.length"
      role="status"
      :title="
        !canRead || readDenied
          ? '当前无法访问资料列表。'
          : list.busy
            ? '正在读取资料…'
            : list.error
              ? '资料读取失败。'
              : Object.values(list.filters).some(Boolean)
                ? '没有匹配的资料，请调整查询。'
                : canUpload
                  ? '暂无资料，上传原件后开始整理。'
                  : '当前知识库暂无资料。'
      "
    />
    <CursorPager
      id="sourcedocuments-page-size"
      :page="list.pageIndex + 1"
      :count="list.items.length"
      :total="list.total"
      v-model:size="list.limit"
      :has-next="!!list.nextCursor"
      :disabled="locked"
      @size="list.resetPage()"
      @previous="list.previous()"
      @next="list.next()"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue'
import type {
  KnowledgeBase,
  SourceBatchResult,
  SourceDeletionAccepted,
  SourceDocument,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge, { type BadgeTone } from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import { api, ApiError } from '../shared/api'
import CursorPager from '../ui/CursorPager.vue'
import TaskLink from '../tasks/TaskLink.vue'
import SourceBatchPanel from './SourceBatchPanel.vue'
import SourceDeleteDialog from './SourceDeleteDialog.vue'
import SourceRenamePanel from './SourceRenamePanel.vue'
import { patchSource, readSource } from './source-requests'
import { useSourceList } from './use-source-list'

// 知识库的文档列表：筛选、分页、勾选，以及逐份的重命名、启停和批量操作。
const props = defineProps<{
  knowledge: KnowledgeBase
  actions: string[]
  canRead: boolean
  readDenied: boolean
  /** 可以重命名、启停和删除资料。 */
  canManageSources: boolean
  /** 可以添加原件；只影响空列表时的引导文字。 */
  canUpload: boolean
  /** 不能替换原件的原因（权限或上传状态）；空串表示可以。 */
  replaceBlock: string
  /** 工作区里别处有写入在进行或等待核对时的原因；空串表示没有。 */
  lockReason: string
}>()
const emit = defineEmits<{
  /** 本列表自己的写入或待核对（启停、批量、重命名）；空串表示没有。 */
  locked: [reason: string]
  changed: []
  /** 列表读取成功。 */
  loaded: []
  /** 读取或写入失败；是否属于撤权由工作区判断。 */
  failed: [failure: unknown]
  replace: [item: SourceDocument, trigger: HTMLElement]
  versions: [item: SourceDocument, trigger: HTMLElement]
  renamed: [item: SourceDocument]
}>()
const stateNames: Record<SourceDocument['status'], string> = {
  processing: '处理中',
  available: '可用',
  failed: '失败',
  disabled: '已停用',
  deleting: '删除中',
}
const stateTones: Record<SourceDocument['status'], BadgeTone> = {
  processing: 'brand',
  available: 'success',
  failed: 'danger',
  disabled: 'neutral',
  deleting: 'warning',
}
// 筛选状态来自公开契约；新版失败与旧有效版可用可以同时成立。
const filterStateNames = {
  ready: '可检索',
  processing: '处理中',
  failed: '解析失败',
  disabled: '已停用',
}
const ids = { query: useId(), state: useId(), fileType: useId() }
const stateOptions = [
  { label: '全部状态', value: '' },
  ...Object.entries(filterStateNames).map(([value, label]) => ({ value, label })),
]
const fileTypeOptions = [
  { label: '全部类型', value: '' },
  ...['pdf', 'docx', 'pptx', 'txt', 'md'].map((type) => ({
    label: type.toUpperCase(),
    value: type,
  })),
]
const list = reactive(
  useSourceList({
    knowledge: () => props.knowledge,
    canRead: () => props.canRead,
    loaded: () => emit('loaded'),
    failed: (failure) => emit('failed', failure),
  })
)
const draft = reactive({ query: '', state: '', fileType: '' })
const error = ref(''),
  notice = ref(''),
  toggling = ref(false),
  retrying = ref(false),
  batchLocked = ref(false),
  renaming = ref<SourceDocument | null>(null),
  deleting = ref<SourceDocument | null>(null)
let active = true,
  renameTrigger: HTMLElement | null = null
const deleteTrigger = ref<HTMLElement | null>(null)
const canRetry = computed(() => props.actions.includes('task.control'))
const ownLock = computed(() => {
  if (toggling.value) return '正在启用或停用资料'
  if (retrying.value) return '正在提交资料重新解析'
  if (batchLocked.value) return '批量操作还没有结束或等待核对'
  if (deleting.value) return '资料删除确认窗口仍处于打开状态'
  return renaming.value ? '资料重命名还没有保存或取消' : ''
})
// 有写入在进行或等待核对：筛选和逐行操作都先停下，避免在途请求对应的资料被换掉。
const writeLock = computed(() => props.lockReason || ownLock.value)
// 逐行操作和翻页在重读期间也先停下，读到新内容再继续。
const locked = computed(() => !!writeLock.value || list.busy)
const lockedTitle = (action: string) =>
  writeLock.value ? `暂时不能${action}：${writeLock.value}。` : undefined
// 分区切换不卸载批量和重命名面板；切库则须等待原操作完成，避免丢失未确认请求。
watch(ownLock, (reason) => emit('locked', reason), { immediate: true, flush: 'sync' })
// 失去资料管理资格时销毁管理面板，使其在途响应失效，并解除它留下的锁。
watch(
  () => props.canManageSources,
  (allowed) => {
    if (allowed) return
    renaming.value = null
    deleting.value = null
    list.selectedIds = []
    batchLocked.value = false
  },
  { flush: 'sync' }
)
const selectable = computed(() => list.items.filter((item) => item.status !== 'deleting'))
const allSelected = computed(
  () =>
    !!selectable.value.length &&
    selectable.value.every((item) => list.selectedIds.includes(item.id))
)
function selectPage(checked: unknown) {
  list.selectedIds = checked === true ? selectable.value.map((item) => item.id) : []
}
function toggleItem(id: string, checked: unknown) {
  const exists = list.selectedIds.includes(id)
  if (checked === true && !exists) list.selectedIds = [...list.selectedIds, id]
  else if (checked !== true && exists)
    list.selectedIds = list.selectedIds.filter((item) => item !== id)
}
function search() {
  if (writeLock.value || !props.canRead) return
  error.value = ''
  list.apply({ ...draft, query: draft.query.trim() })
}
function refresh() {
  if (writeLock.value || !props.canRead) return
  error.value = ''
  void list.load()
}
function clearFilters() {
  Object.assign(draft, { query: '', state: '', fileType: '' })
  search()
}
function fail(failure: unknown) {
  error.value = failure instanceof Error ? failure.message : '资料操作失败'
  emit('failed', failure)
}
function rename(item: SourceDocument, event: Event) {
  if (locked.value || !props.canManageSources) return
  renameTrigger = event.currentTarget as HTMLElement
  renaming.value = item
}
async function closeRename() {
  renaming.value = null
  await nextTick()
  renameTrigger?.focus()
}
async function renamed(item: SourceDocument) {
  list.replace(item)
  notice.value = '资料名称已保存。'
  await closeRename()
  emit('renamed', item)
  emit('changed')
}
async function renameDenied() {
  await closeRename()
  await list.load()
}
function openDelete(item: SourceDocument, event: Event) {
  if (locked.value || !props.canManageSources || item.status === 'deleting') return
  error.value = ''
  deleteTrigger.value = event.currentTarget as HTMLElement
  deleting.value = item
}
function closeDelete() {
  deleting.value = null
}
async function deleted(receipt: SourceDeletionAccepted) {
  list.selectedIds = list.selectedIds.filter((id) => id !== receipt.resourceId)
  notice.value = `已受理删除资料（受影响引用 ${receipt.affectedCitationCount} 处）。`
  await list.load()
  emit('changed')
}
async function rowRetry(item: SourceDocument) {
  if (locked.value || !props.canManageSources || !canRetry.value) return
  retrying.value = true
  error.value = ''
  try {
    const current = await readSource(item.id, props.knowledge.workspaceId)
    if (!active || !props.canManageSources) return
    if (current.data.id !== item.id || current.data.knowledgeBaseId !== props.knowledge.id)
      throw new Error('资料身份信息不一致，请重新读取。')
    const { data } = await api.request<SourceBatchResult>(
      `/knowledge-bases/${props.knowledge.id}/sources:batch`,
      {
        method: 'POST',
        body: {
          action: 'retry_failed',
          items: [{ id: item.id, expectedRevision: current.data.revision }],
        },
        idempotencyKey: crypto.randomUUID(),
        schema: 'SourceBatchResult',
        ...(props.knowledge.workspaceId ? { workspaceId: props.knowledge.workspaceId } : {}),
      }
    )
    if (!active || !props.canManageSources) return
    const result = data.items[0]
    if (result?.status === 'failed') throw new Error(result.code || '重试解析失败，请稍后重试。')
    notice.value =
      result?.status === 'skipped'
        ? `“${item.title}”当前无需重试。`
        : `已提交“${item.title}”重新解析。`
    await list.load()
    emit('changed')
  } catch (failure) {
    if (active) fail(failure)
  } finally {
    if (active) retrying.value = false
  }
}
async function batchCompleted(failedIds: string[]) {
  list.selectedIds = failedIds
  await list.load()
  emit('changed')
}
async function toggle(item: SourceDocument) {
  if (locked.value || !props.canManageSources) return
  toggling.value = true
  error.value = ''
  try {
    const current = await readSource(item.id, props.knowledge.workspaceId)
    if (!active || !props.canManageSources) return
    if (
      current.data.id !== item.id ||
      current.data.knowledgeBaseId !== props.knowledge.id ||
      !current.etag
    )
      throw new Error('资料身份或修订信息不完整，请重新读取。')
    if (current.data.revision !== item.revision) throw new Error('资料已经更新，请刷新后核对。')
    try {
      await patchSource(item.id, props.knowledge.workspaceId, current.etag, {
        enabled: item.enabled === false,
      })
    } catch (failure) {
      if (failure instanceof ApiError) throw failure
      // 没有收到回执时读回当前状态：已经是目标状态就算成功，否则提示核对。
      const actual = (await readSource(item.id, props.knowledge.workspaceId)).data
      if (actual.enabled !== (item.enabled === false))
        throw new Error('启停请求结果尚未确认，请刷新资料核对状态。', { cause: failure })
    }
    if (!active || !props.canManageSources) return
    notice.value = item.enabled === false ? '资料已启用。' : '资料已停用，新检索不会选择该资料。'
    emit('changed')
    await list.load()
  } catch (failure) {
    if (active) fail(failure)
  } finally {
    toggling.value = false
  }
}
onMounted(() => void list.load())
onBeforeUnmount(() => {
  active = false
  emit('locked', '')
})
defineExpose({
  /** 重读当前页。 */
  reload: () => list.load(),
  /** 读取被拒后立即清空已读内容。 */
  clear: () => list.clear(),
})
</script>
