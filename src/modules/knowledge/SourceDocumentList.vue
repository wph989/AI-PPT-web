<template>
  <div class="min-w-0 space-y-3">
    <Alert v-if="list.error || error" tone="error" class="my-0">{{ list.error || error }}</Alert>
    <p v-if="notice" class="text-[13px] text-muted-foreground" role="status">{{ notice }}</p>

    <DataToolbar>
      <template #search>
        <form role="search" class="flex items-center gap-2" @submit.prevent="search">
          <div class="relative min-w-[200px] flex-1">
            <Search
              class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              :id="searchId"
              v-model="draft.query"
              size="sm"
              clearable
              maxlength="200"
              class="pl-8"
              :aria-label="translate('knowledge.detail.searchSources')"
              :disabled="!!writeLock || !canRead"
              :placeholder="translate('knowledge.detail.sourceSearchPlaceholder')"
              @clear="search"
            />
          </div>
          <Button variant="outline" size="sm" type="submit" :disabled="!!writeLock || !canRead">
            {{ translate('knowledge.detail.querySources') }}
          </Button>
        </form>
      </template>

      <template #filters>
        <Select
          v-model="draft.state"
          size="sm"
          class="w-[132px]"
          :aria-label="translate('knowledge.detail.sourceStatus')"
          :options="stateOptions"
          :disabled="!!writeLock"
          @change="search"
        />
        <Select
          v-model="draft.fileType"
          size="sm"
          class="w-[120px]"
          :aria-label="translate('knowledge.detail.fileType')"
          :options="fileTypeOptions"
          :disabled="!!writeLock"
          @change="search"
        />
      </template>

      <template #actions>
        <Button
          v-if="Object.values(draft).some(Boolean) || Object.values(list.filters).some(Boolean)"
          variant="ghost"
          size="sm"
          type="button"
          :disabled="!!writeLock"
          @click="clearFilters"
        >
          {{ translate('knowledge.detail.clearFilters') }}
        </Button>
        <Button
          variant="outline"
          size="sm"
          type="button"
          :disabled="!!writeLock || !canRead"
          @click="refresh"
        >
          <RefreshCw :class="['size-3.5', list.busy ? 'animate-spin' : '']" aria-hidden="true" />
          {{ translate('knowledge.detail.refreshSources') }}
        </Button>
      </template>
    </DataToolbar>

    <div class="data-table-frame">
      <table v-if="list.items.length" class="data-table">
        <thead>
          <tr>
            <th v-if="canManageSources" class="w-10">
              <Checkbox
                :model-value="allSelected"
                :indeterminate="list.selectedIds.length > 0 && !allSelected"
                :disabled="locked || !selectable.length"
                @update:model-value="selectPage"
              >
                <span class="sr-only">{{ translate('knowledge.detail.selectPageSources') }}</span>
              </Checkbox>
            </th>
            <th class="w-[38%]">{{ translate('knowledge.detail.source') }}</th>
            <th class="w-[18%]">{{ translate('knowledge.detail.status') }}</th>
            <th class="w-[16%]">{{ translate('knowledge.detail.version') }}</th>
            <th v-if="canManageSources" class="w-[84px] text-right">{{ translate('启用') }}</th>
            <th class="w-[150px] text-right">{{ translate('knowledge.detail.actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in list.items" :key="item.id">
            <td v-if="canManageSources" class="w-10">
              <Checkbox
                :model-value="list.selectedIds.includes(item.id)"
                :disabled="locked || item.status === 'deleting'"
                @update:model-value="toggleItem(item.id, $event)"
              >
                <span class="sr-only">
                  {{ translate('knowledge.detail.selectSourceLabel') }}{{ item.title }}
                </span>
              </Checkbox>
            </td>
            <td class="max-w-0">
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class="shrink-0 rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground"
                >
                  {{ item.fileType?.toUpperCase() ?? 'DOC' }}
                </span>
                <strong
                  class="truncate font-medium text-foreground cursor-pointer hover:underline"
                  :title="item.title"
                  @click="!locked && emit('versions', item, $event.currentTarget as HTMLElement)"
                >
                  {{ item.title }}
                </strong>
                <span
                  v-if="item.failureCode"
                  class="shrink-0 text-[11px] font-medium text-destructive"
                >
                  {{ item.failureCode }}
                </span>
              </div>
            </td>
            <td class="whitespace-nowrap">
              <div class="inline-flex items-center gap-1.5">
                <Badge :tone="stateTones[item.status]">{{ stateNames[item.status] }}</Badge>
                <TaskLink
                  v-if="item.activeTaskId"
                  :task-id="item.activeTaskId"
                  :can-read="actions.includes('task.read')"
                />
              </div>
            </td>
            <td class="whitespace-nowrap text-[12px] text-muted-foreground">
              {{
                item.currentVersionId
                  ? translate('knowledge.detail.hasActiveVersion')
                  : translate('knowledge.detail.noActiveVersion')
              }}
            </td>
            <td v-if="canManageSources" class="whitespace-nowrap text-right">
              <div class="inline-flex justify-end">
                <Switch
                  :model-value="item.enabled !== false"
                  :disabled="locked || item.status === 'deleting'"
                  :aria-label="`${translate('knowledge.detail.toggleSource')} ${item.title}`"
                  @update:model-value="toggle(item)"
                />
              </div>
            </td>
            <td class="whitespace-nowrap text-right">
              <div class="inline-flex items-center justify-end gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  class="h-7 px-2 text-[12px]"
                  :disabled="locked"
                  :title="lockedTitle(translate('knowledge.detail.viewVersions'))"
                  @click="emit('versions', item, $event.currentTarget as HTMLElement)"
                >
                  {{ translate('分块与版本') }}
                </Button>
                <RowActionMenu
                  v-if="canManageSources"
                  :label="`${item.title} ${translate('knowledge.detail.actions')}`"
                  :items="docMenuItems(item)"
                  @select="(key, ev) => onDocMenuSelect(item, key, ev)"
                />
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <EmptyState v-else role="status" v-bind="emptyState" class="border-0 py-10">
        <template v-if="emptyState.visual === 'no-match'" #actions>
          <Button variant="outline" size="sm" :disabled="!!writeLock" @click="clearFilters">
            {{ translate('knowledge.detail.showAllSources') }}
          </Button>
        </template>
      </EmptyState>
    </div>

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

    <CursorPager
      id="sourcedocuments-page-size"
      :page="list.pageIndex + 1"
      :count="list.items.length"
      :total="list.total"
      :selected-count="list.selectedIds.length"
      v-model:size="list.limit"
      :has-next="!!list.nextCursor"
      :disabled="locked"
      @size="list.resetPage()"
      @first="list.first()"
      @previous="list.previous()"
      @next="list.next()"
    />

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
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue'
import { RefreshCw, Search } from '@lucide/vue'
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
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import Switch from '@/components/ui/Switch.vue'
import { api, ApiError } from '../shared/api'
import TaskLink from '../tasks/TaskLink.vue'
import CursorPager from '../ui/CursorPager.vue'
import DataToolbar from '../ui/DataToolbar.vue'
import RowActionMenu, { type RowActionItem } from '../ui/RowActionMenu.vue'
import { translate } from './messages'
import { patchSource, readSource } from './source-requests'
import SourceBatchPanel from './SourceBatchPanel.vue'
import SourceDeleteDialog from './SourceDeleteDialog.vue'
import SourceRenamePanel from './SourceRenamePanel.vue'
import { useSourceList } from './use-source-list'

const props = defineProps<{
  knowledge: KnowledgeBase
  actions: string[]
  canRead: boolean
  readDenied: boolean
  canManageSources: boolean
  canUpload: boolean
  replaceBlock: string
  lockReason: string
}>()
const emit = defineEmits<{
  locked: [reason: string]
  changed: []
  loaded: []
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
const error = ref('')
const notice = ref('')
const toggling = ref(false)
const retrying = ref(false)
const batchLocked = ref(false)
const renaming = ref<SourceDocument | null>(null)
const deleting = ref<SourceDocument | null>(null)
let active = true
let renameTrigger: HTMLElement | null = null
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
const writeLock = computed(() => props.lockReason || ownLock.value)
const locked = computed(() => !!writeLock.value || list.busy)
const lockedTitle = (action: string) =>
  writeLock.value
    ? translate('knowledge.detail.actionLocked', { action, reason: writeLock.value })
    : undefined

watch(ownLock, (reason) => emit('locked', reason), { immediate: true, flush: 'sync' })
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

function docMenuItems(item: SourceDocument): RowActionItem[] {
  const deletingRow = item.status === 'deleting'
  return [
    {
      key: 'rename',
      label: translate('knowledge.detail.rename'),
      disabled: locked.value || deletingRow,
    },
    {
      key: 'replace',
      label: translate('knowledge.detail.replaceOriginal'),
      disabled: locked.value || !!props.replaceBlock || !!item.activeTaskId || deletingRow,
    },
    ...(item.failureCode || item.status === 'failed'
      ? [
          {
            key: 'retry',
            label: translate('knowledge.detail.retryParsing'),
            disabled: locked.value || !canRetry.value,
          },
        ]
      : []),
    {
      key: 'delete',
      label: translate('knowledge.detail.delete'),
      danger: true,
      separatorBefore: true,
      disabled: locked.value || deletingRow,
    },
  ]
}

function onDocMenuSelect(item: SourceDocument, key: string, origin: Event | HTMLElement | null) {
  const el = origin instanceof Event ? (origin.currentTarget as HTMLElement | null) : origin
  if (key === 'rename') rename(item, origin)
  else if (key === 'replace' && el) emit('replace', item, el)
  else if (key === 'retry') void rowRetry(item)
  else if (key === 'delete') openDelete(item, origin)
}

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
function rename(item: SourceDocument, origin: Event | HTMLElement | null) {
  if (locked.value || !props.canManageSources) return
  renameTrigger = origin instanceof Event ? (origin.currentTarget as HTMLElement | null) : origin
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
function openDelete(item: SourceDocument, origin: Event | HTMLElement | null) {
  if (locked.value || !props.canManageSources || item.status === 'deleting') return
  error.value = ''
  deleteTrigger.value =
    origin instanceof Event ? (origin.currentTarget as HTMLElement | null) : origin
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
  reload: () => list.load(),
  clear: () => list.clear(),
})
</script>
