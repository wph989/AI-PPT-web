<template>
  <div class="min-w-0 space-y-4">
    <Alert v-if="list.error || error" tone="error">{{ list.error || error }}</Alert>
    <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
    <form role="search" class="workspace-toolbar" @submit.prevent="search">
      <SearchField
        :id="searchId"
        v-model="draft.query"
        :aria-label="translate('knowledge.detail.searchSources')"
        :disabled="!!writeLock || !canRead"
        maxlength="200"
        :placeholder="translate('knowledge.detail.sourceSearchPlaceholder')"
        @clear="search"
      />
      <Select
        v-model="draft.state"
        :aria-label="translate('knowledge.detail.sourceStatus')"
        :options="stateOptions"
        :placeholder="translate('knowledge.detail.allStatuses')"
        :disabled="!!writeLock"
        class="w-40"
      />
      <Select
        v-model="draft.fileType"
        :aria-label="translate('knowledge.detail.fileType')"
        :options="fileTypeOptions"
        :placeholder="translate('knowledge.detail.allTypes')"
        :disabled="!!writeLock"
        class="w-40"
      />
      <div class="flex flex-wrap items-center gap-2">
        <Button
          :disabled="!!writeLock || !canRead"
          :title="
            canRead
              ? lockedTitle(translate('knowledge.detail.querySources'))
              : translate('knowledge.detail.querySourcePermission')
          "
          type="submit"
          variant="outline"
          class="min-h-10"
        >
          {{ translate('knowledge.detail.querySources') }}
        </Button>
        <Button
          variant="ghost"
          :disabled="!!writeLock || !canRead"
          :title="
            canRead
              ? lockedTitle(translate('knowledge.detail.refreshSources'))
              : translate('knowledge.detail.refreshSourcePermission')
          "
          @click="refresh"
        >
          <RefreshCw class="size-4" aria-hidden="true" />
          {{ translate('knowledge.detail.refreshSources') }}
        </Button>
        <Button
          v-if="Object.values(draft).some(Boolean) || Object.values(list.filters).some(Boolean)"
          variant="ghost"
          :disabled="!!writeLock"
          @click="clearFilters"
        >
          {{ translate('knowledge.detail.clearFilters') }}
        </Button>
        <span class="text-sm tabular-nums text-muted-foreground" aria-live="polite">{{
          translate('knowledge.detail.documentLoadedCount', { count: list.items.length })
        }}</span>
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
              <span class="sr-only">{{ translate('knowledge.detail.selectPageSources') }}</span>
            </Checkbox>
          </TableHead>
          <TableHead class="min-w-[220px]">{{ translate('knowledge.detail.source') }}</TableHead>
          <TableHead class="min-w-[130px]">{{ translate('knowledge.detail.status') }}</TableHead>
          <TableHead class="min-w-[130px]">{{ translate('knowledge.detail.version') }}</TableHead>
          <TableHead class="min-w-[260px]">{{ translate('knowledge.detail.actions') }}</TableHead>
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
              <span class="sr-only"
                >{{ translate('knowledge.detail.selectSourceLabel') }}{{ item.title }}</span
              >
            </Checkbox>
          </TableCell>
          <TableCell>
            <div class="space-y-1">
              <span
                class="inline-block rounded-sm bg-[var(--status-brand-bg)] px-1.5 py-0.5 text-supporting font-semibold text-[var(--status-brand-fg)]"
              >
                {{ item.fileType?.toUpperCase() ?? translate('knowledge.detail.file') }}
              </span>
              <strong class="block text-sm font-semibold text-foreground">{{ item.title }}</strong>
              <small class="block text-xs text-muted-foreground">{{ item.assetName }}</small>
              <small v-if="item.failureCode" class="block text-xs text-destructive">
                {{ item.failureCode }} ·
                {{
                  item.currentVersionId
                    ? translate('knowledge.detail.previousVersionKept')
                    : translate('knowledge.detail.noActiveVersionYet')
                }}
              </small>
            </div>
          </TableCell>
          <TableCell class="whitespace-nowrap">
            <Badge :tone="stateTones[item.status]">{{ stateNames[item.status] }}</Badge>
            <small v-if="item.pendingVersionId" class="mt-1 block text-xs text-muted-foreground">
              {{ translate('knowledge.detail.newVersion')
              }}{{
                item.activeTaskId
                  ? translate('knowledge.detail.processing')
                  : translate('knowledge.detail.processingFailed')
              }}
            </small>
          </TableCell>
          <TableCell class="whitespace-nowrap text-muted-foreground">
            {{
              item.currentVersionId
                ? translate('knowledge.detail.hasActiveVersion')
                : translate('knowledge.detail.noActiveVersion')
            }}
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
                :title="lockedTitle(translate('knowledge.detail.viewVersions'))"
                @click="emit('versions', item, $event.currentTarget as HTMLElement)"
              >
                {{ translate('knowledge.detail.viewVersions') }}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                :disabled="locked || !canManageSources || item.status === 'deleting'"
                :title="
                  !canManageSources
                    ? translate('knowledge.detail.manageSourcePermission')
                    : item.status === 'deleting'
                      ? translate('knowledge.detail.sourceDeleting')
                      : lockedTitle(translate('knowledge.detail.rename'))
                "
                @click="rename(item, $event)"
              >
                {{ translate('knowledge.detail.rename') }}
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
                    ? translate('knowledge.detail.waitToReplace')
                    : item.status === 'deleting'
                      ? translate('knowledge.detail.sourceDeleting')
                      : lockedTitle(translate('knowledge.detail.replaceOriginal')))
                "
                @click="emit('replace', item, $event.currentTarget as HTMLElement)"
              >
                {{ translate('knowledge.detail.replaceOriginal') }}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                :disabled="locked || !canManageSources || item.status === 'deleting'"
                :title="
                  !canManageSources
                    ? translate('knowledge.detail.statePermission')
                    : item.status === 'deleting'
                      ? translate('knowledge.detail.sourceDeleting')
                      : lockedTitle(translate('knowledge.detail.toggleSource'))
                "
                @click="toggle(item)"
              >
                {{
                  item.enabled === false
                    ? translate('knowledge.detail.enable')
                    : translate('knowledge.detail.disable')
                }}
              </Button>
              <Button
                v-if="item.failureCode || item.status === 'failed'"
                variant="outline"
                size="sm"
                :disabled="locked || !canManageSources || !canRetry"
                :title="
                  !canManageSources
                    ? translate('knowledge.detail.retryManagePermission')
                    : !canRetry
                      ? translate('knowledge.detail.retryTaskPermission')
                      : lockedTitle(translate('knowledge.detail.retryParsing'))
                "
                @click="rowRetry(item)"
              >
                {{ translate('knowledge.detail.retryParsing') }}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                class="text-destructive hover:bg-destructive/10 hover:text-destructive"
                :disabled="locked || !canManageSources || item.status === 'deleting'"
                :title="
                  !canManageSources
                    ? translate('knowledge.detail.manageSourcePermission')
                    : item.status === 'deleting'
                      ? translate('knowledge.detail.sourceDeleting')
                      : lockedTitle(translate('knowledge.detail.delete')) ||
                        translate('knowledge.detail.deleteImpactHint')
                "
                @click="openDelete(item, $event)"
              >
                {{ translate('knowledge.detail.delete') }}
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
    <EmptyState v-if="!list.items.length" role="status" v-bind="emptyState">
      <template v-if="emptyState.visual === 'no-match'" #actions>
        <Button variant="outline" :disabled="!!writeLock" @click="clearFilters">{{
          translate('knowledge.detail.showAllSources')
        }}</Button>
      </template>
    </EmptyState>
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
import { RefreshCw } from '@lucide/vue'
import { translate } from './messages'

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
import EmptyState, { type EmptyStateContent } from '@/components/ui/EmptyState.vue'
import SearchField from '@/components/ui/SearchField.vue'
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
  get processing() {
    return translate('knowledge.detail.sourceProcessing')
  },
  get available() {
    return translate('knowledge.detail.available')
  },
  get failed() {
    return translate('knowledge.detail.failed')
  },
  get disabled() {
    return translate('knowledge.detail.disabled')
  },
  get deleting() {
    return translate('knowledge.detail.deleting')
  },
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
  get ready() {
    return translate('knowledge.detail.searchable')
  },
  get processing() {
    return translate('knowledge.detail.sourceProcessing')
  },
  get failed() {
    return translate('knowledge.detail.parseFailed')
  },
  get disabled() {
    return translate('knowledge.detail.disabled')
  },
}
const searchId = useId()
const stateOptions = [
  {
    get label() {
      return translate('knowledge.detail.allStatuses')
    },
    value: '',
  },
  ...Object.entries(filterStateNames).map(([value, label]) => ({ value, label })),
]
const fileTypeOptions = [
  {
    get label() {
      return translate('knowledge.detail.allTypes')
    },
    value: '',
  },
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
const emptyState = computed<EmptyStateContent>(() => {
  if (!props.canRead || props.readDenied)
    return { title: translate('knowledge.detail.sourceListDenied'), visual: 'locked' }
  if (list.busy) return { title: translate('knowledge.detail.loadingSources'), visual: 'loading' }
  if (list.error)
    return { title: translate('knowledge.detail.sourceReadFailedMessage'), visual: 'error' }
  if (Object.values(list.filters).some(Boolean))
    return { title: translate('knowledge.detail.noMatchingSources'), visual: 'no-match' }
  return {
    title: translate(
      props.canUpload ? 'knowledge.detail.noSourcesUpload' : 'knowledge.detail.noSources'
    ),
    visual: 'tray',
  }
})
const ownLock = computed(() => {
  if (toggling.value) return translate('knowledge.detail.changingSourceState')
  if (retrying.value) return translate('knowledge.detail.retryingSource')
  if (batchLocked.value) return translate('knowledge.detail.batchUnsettled')
  if (deleting.value) return translate('knowledge.detail.deleteDialogOpen')
  return renaming.value ? translate('knowledge.detail.renameUnsettled') : ''
})
// 有写入在进行或等待核对：筛选和逐行操作都先停下，避免在途请求对应的资料被换掉。
const writeLock = computed(() => props.lockReason || ownLock.value)
// 逐行操作和翻页在重读期间也先停下，读到新内容再继续。
const locked = computed(() => !!writeLock.value || list.busy)
const lockedTitle = (action: string) =>
  writeLock.value
    ? translate('knowledge.detail.actionLocked', { action, reason: writeLock.value })
    : undefined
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
  document.getElementById(searchId)?.focus()
  search()
}
function fail(failure: unknown) {
  error.value =
    failure instanceof Error ? failure.message : translate('knowledge.detail.sourceOperationFailed')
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
  notice.value = translate('knowledge.detail.sourceNameSaved')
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
  notice.value = translate('knowledge.detail.deleteSourceAccepted', {
    count: receipt.affectedCitationCount,
  })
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
      throw new Error(translate('knowledge.detail.sourceIdentityMismatch'))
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
    if (result?.status === 'failed')
      throw new Error(result.code || translate('knowledge.detail.retryParseFailed'))
    notice.value =
      result?.status === 'skipped'
        ? translate('knowledge.detail.retryNotNeeded', { title: item.title })
        : translate('knowledge.detail.retrySubmitted', { title: item.title })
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
      throw new Error(translate('knowledge.detail.sourceIdentityIncomplete'))
    if (current.data.revision !== item.revision)
      throw new Error(translate('knowledge.detail.sourceUpdated'))
    try {
      await patchSource(item.id, props.knowledge.workspaceId, current.etag, {
        enabled: item.enabled === false,
      })
    } catch (failure) {
      if (failure instanceof ApiError) throw failure
      // 没有收到回执时读回当前状态：已经是目标状态就算成功，否则提示核对。
      const actual = (await readSource(item.id, props.knowledge.workspaceId)).data
      if (actual.enabled !== (item.enabled === false))
        throw new Error(translate('knowledge.detail.sourceStateUnknown'), { cause: failure })
    }
    if (!active || !props.canManageSources) return
    notice.value =
      item.enabled === false
        ? translate('knowledge.detail.sourceEnabled')
        : translate('knowledge.detail.sourceDisabled')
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
