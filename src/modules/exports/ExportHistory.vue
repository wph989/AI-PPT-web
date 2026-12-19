<template>
  <Dialog
    open
    class="export-history w-[min(860px,calc(100vw-64px))] max-w-none"
    labelledby="export-history-title"
    :trigger="trigger"
    @dismiss="emit('close')"
  >
    <header class="flex shrink-0 items-start justify-between gap-4 border-b border-border pb-3.5">
      <div class="min-w-0">
        <DialogTitle
          as="h2"
          id="export-history-title"
          tabindex="-1"
          class="text-base font-semibold tracking-tight text-foreground focus:outline-none"
        >
          {{ translate('exports.history') }}
        </DialogTitle>
        <p class="mt-0.5 truncate text-xs text-muted-foreground">{{ deck.title }}</p>
      </div>
      <Button variant="outline" size="sm" @click="emit('close')">{{
        translate('exports.close')
      }}</Button>
    </header>

    <div class="flex-1 min-h-0 overflow-y-auto py-4 space-y-4">
      <BrowserExportPanel
        v-if="canCreate"
        :deck="deck"
        @changed="refresh"
        @save-version="emit('saveVersion')"
      />
      <p v-else class="text-xs text-muted-foreground">
        {{ translate('exports.historyReadonly') }}
      </p>

      <div class="flex items-center justify-between gap-2">
        <h3 class="m-0 text-sm font-semibold text-foreground">
          {{ translate('exports.history') }}
        </h3>
        <Button variant="outline" size="sm" :disabled="records.busy" @click="refresh">{{
          translate('exports.refreshHistory')
        }}</Button>
      </div>

      <p v-if="records.busy" role="status" class="text-xs text-muted-foreground">
        {{ translate('exports.loadingHistory') }}
      </p>
      <Alert v-if="records.error || cancelError" tone="error">
        {{ records.error || cancelError }}
      </Alert>
      <p v-if="cancelNotice" role="status" class="text-xs text-[var(--status-success-fg)]">
        {{ cancelNotice }}
      </p>

      <p
        v-if="!records.busy && !records.error && !records.items.length"
        role="status"
        class="py-3 text-supporting text-muted-foreground"
      >
        {{ translate('exports.noHistory') }}
      </p>

      <ol v-if="records.items.length" class="space-y-2.5">
        <li
          v-for="item in records.items"
          :key="item.id"
          :data-export-id="item.id"
          class="rounded-lg border border-border bg-card p-3.5 space-y-2.5"
        >
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-2">
              <strong class="text-[13px] font-semibold text-foreground">{{
                exportStateNames[item.state]
              }}</strong>
              <Badge :tone="item.isHistorical ? 'warning' : 'success'" effect="soft">
                {{
                  item.isHistorical
                    ? translate('exports.historicalVersion')
                    : translate('exports.currentSavedVersion')
                }}
              </Badge>
              <span class="text-xs text-muted-foreground tabular-nums">
                ·
                {{
                  translate('exports.pageCount', {
                    count: inputOf(item)?.pageIds.length ?? translate('exports.unconfirmed'),
                  })
                }}
              </span>
              <span v-if="item.manifest" class="text-xs text-[var(--status-success-fg)]">
                · {{ translate('exports.verified') }}
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                :disabled="!!downloadReason(item) || attemptOf(item)?.state === 'pending'"
                :title="downloadReason(item) || undefined"
                @click="save(item)"
              >
                {{
                  attemptOf(item)?.state === 'pending'
                    ? translate('exports.gettingLink')
                    : translate('exports.downloadPptx')
                }}
              </Button>
              <Button
                v-if="['waiting_browser', 'verifying'].includes(item.state) && canControlTask"
                variant="outline"
                size="sm"
                class="text-destructive hover:bg-destructive/10 hover:text-destructive"
                :disabled="cancellingId === item.id"
                @click="cancelExport(item)"
              >
                {{
                  cancellingId === item.id
                    ? translate('exports.canceling')
                    : translate('exports.cancelExport')
                }}
              </Button>
            </div>
          </div>

          <p v-if="item.error" class="m-0 text-xs text-destructive">{{ item.error.message }}</p>
          <p v-if="item.state === 'waiting_browser'" class="m-0 text-xs text-muted-foreground">
            {{ translate('exports.waitingFileHint') }}
          </p>
          <span
            v-if="attemptOf(item)?.state === 'done'"
            role="status"
            class="block text-xs text-[var(--status-success-fg)]"
          >
            {{ translate('exports.downloadStarted') }}
          </span>
          <p
            v-if="attemptOf(item)?.state === 'failed'"
            class="m-0 text-xs text-destructive"
            role="alert"
          >
            {{ attemptOf(item)?.message }}
          </p>
        </li>
      </ol>
    </div>

    <CursorPager
      id="export-history-page-size"
      :page="records.pageIndex + 1"
      :count="records.items.length"
      :total="records.total"
      :size="records.limit"
      :has-next="!!records.nextCursor"
      :disabled="records.busy"
      @size="resize"
      @first="records.first"
      @previous="records.previous"
      @next="records.next"
    />
  </Dialog>
</template>
<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { translate } from './messages'
import { computed, defineAsyncComponent, onBeforeUnmount, reactive, ref } from 'vue'
import type { Deck, ExportList, ExportRun, Task } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { useSession } from '../identity/session'
import { api } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'
import CursorPager from '../ui/CursorPager.vue'
import { downloadExport } from './export-download'
import { exportCreateActions, exportStateNames } from './export-state'

const BrowserExportPanel = defineAsyncComponent(() => import('./BrowserExportPanel.vue'))

interface DownloadAttempt {
  id: string
  state: 'pending' | 'done' | 'failed'
  message: string
}

const props = defineProps<{
  deck: Deck
  trigger: HTMLElement | null
}>()
const emit = defineEmits<{
  close: []
  saveVersion: []
}>()
const session = useSession()
const canCreate = computed(() =>
  exportCreateActions.every((action) => session.me?.personalActions.includes(action))
)
const canControlTask = computed(
  () =>
    !!session.me?.personalActions.includes('task.control') &&
    !!session.me?.personalActions.includes('task.read')
)
const cancellingId = ref('')
const cancelError = ref('')
const cancelNotice = ref('')
let active = true

const records = reactive(
  useCursorList<ExportRun>({
    canRead: () => true,
    async read(cursor, limit) {
      const query = new URLSearchParams({ limit: String(limit) })
      if (cursor) query.set('cursor', cursor)
      const { data } = await api.request<ExportList>(`/decks/${props.deck.id}/exports?${query}`, {
        schema: 'ExportList',
      })
      return data
    },
    get failureText() {
      return translate('exports.historyReadFailed')
    },
  })
)

function resize(nextLimit: number) {
  records.limit = nextLimit
  records.resetPage()
}

const download = ref<DownloadAttempt | null>(null)
const attemptOf = (item: ExportRun) => (download.value?.id === item.id ? download.value : null)
const inputOf = (item: ExportRun) => item.manifest?.input ?? item.inputSnapshot
function downloadReason(item: ExportRun) {
  if (item.state !== 'completed') return translate('exports.waitUntilPublished')
  return item.downloadEligible ? '' : translate('exports.downloadDenied')
}

function refresh() {
  if (download.value?.state !== 'pending') download.value = null
  void records.load()
}
async function cancelExport(item: ExportRun) {
  if (cancellingId.value || !canControlTask.value || !item.taskId) return
  cancellingId.value = item.id
  cancelError.value = ''
  cancelNotice.value = ''
  try {
    const current = await api.request<Task>(`/tasks/${item.taskId}`, { schema: 'Task' })
    if (!active) return
    if (!current.etag) throw new Error(translate('exports.missingTaskRevision'))
    await api.request(`/tasks/${item.taskId}/controls`, {
      method: 'POST',
      etag: current.etag,
      body: { action: 'cancel', commandId: crypto.randomUUID() },
      schema: 'TaskCommand',
    })
    if (!active) return
    cancelNotice.value = translate('exports.cancelRequested')
    await records.load()
  } catch (failure) {
    if (active)
      cancelError.value =
        failure instanceof Error ? failure.message : translate('exports.cancelFailed')
  } finally {
    if (active) cancellingId.value = ''
  }
}
async function save(item: ExportRun) {
  download.value = { id: item.id, state: 'pending', message: '' }
  const attempt = download.value
  const current = () => active && download.value === attempt
  try {
    const started = await downloadExport(
      {
        exportId: item.id,
        assetId: item.manifest?.finalAssetId,
        sha256: item.manifest?.finalSha256,
        deckVersionId: item.source.deckVersionId,
      },
      current
    )
    if (started) attempt.state = 'done'
  } catch (failure) {
    if (!current()) return
    attempt.state = 'failed'
    attempt.message =
      failure instanceof Error ? failure.message : translate('exports.downloadFailed')
  }
}

void records.load()
onBeforeUnmount(() => {
  active = false
})
</script>
