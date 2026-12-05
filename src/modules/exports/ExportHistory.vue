<template>
  <Dialog
    open
    class="export-history w-[min(880px,calc(100vw-96px))] max-w-none"
    labelledby="export-history-title"
    :trigger="trigger"
    @dismiss="emit('close')"
  >
    <header class="flex shrink-0 items-start justify-between gap-4 pb-4 border-b border-border">
      <div class="min-w-0">
        <DialogTitle
          as="h2"
          id="export-history-title"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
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
        <Button variant="outline" size="sm" :disabled="records.busy" @click="refresh">{{
          translate('exports.refreshHistory')
        }}</Button>
        <span class="text-xs text-muted-foreground tabular-nums">{{
          translate('exports.recordCount', { count: records.items.length })
        }}</span>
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

      <EmptyState
        v-if="!records.busy && !records.error && !records.items.length"
        role="status"
        :title="translate('exports.noHistory')"
      />

      <ol v-if="records.items.length" class="space-y-3">
        <li
          v-for="item in records.items"
          :key="item.id"
          :data-export-id="item.id"
          class="rounded-xl border border-border bg-card p-4 space-y-3"
        >
          <div class="flex items-center justify-between gap-3">
            <strong class="text-sm font-semibold text-foreground">{{
              exportStateNames[item.state]
            }}</strong>
            <Badge :tone="item.isHistorical ? 'warning' : 'success'" effect="soft">
              {{
                item.isHistorical
                  ? translate('exports.historicalVersion')
                  : translate('exports.currentSavedVersion')
              }}
            </Badge>
          </div>
          <dl class="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <dt class="text-muted-foreground">{{ translate('exports.versionScope') }}</dt>
              <dd class="mt-0.5 text-foreground">
                {{
                  item.isHistorical
                    ? translate('exports.historicalSnapshot')
                    : translate('exports.currentVersion')
                }}
              </dd>
            </div>
            <div>
              <dt class="text-muted-foreground">{{ translate('exports.contents') }}</dt>
              <dd class="mt-0.5 tabular-nums text-foreground">
                {{
                  translate('exports.pageCount', {
                    count: inputOf(item)?.pageIds.length ?? translate('exports.unconfirmed'),
                  })
                }}
              </dd>
            </div>
            <div v-if="item.manifest">
              <dt class="text-muted-foreground">{{ translate('exports.fileVerification') }}</dt>
              <dd class="mt-0.5 text-[var(--status-success-fg)]">
                {{ translate('exports.verified') }}
              </dd>
            </div>
          </dl>
          <p v-if="item.error" class="text-xs text-destructive">{{ item.error.message }}</p>
          <p v-if="item.state === 'waiting_browser'" class="text-xs text-muted-foreground">
            {{ translate('exports.waitingFileHint') }}
          </p>
          <div class="flex flex-wrap items-center gap-2">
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
            <span
              v-if="attemptOf(item)?.state === 'done'"
              role="status"
              class="text-xs text-[var(--status-success-fg)]"
            >
              {{ translate('exports.downloadStarted') }}
            </span>
          </div>
          <p
            v-if="attemptOf(item)?.state === 'failed'"
            class="text-xs text-destructive"
            role="alert"
          >
            {{ attemptOf(item)?.message }}
          </p>
        </li>
      </ol>
    </div>

    <footer class="flex items-center justify-between gap-3 pt-3 border-t border-border">
      <span class="text-xs text-muted-foreground tabular-nums">{{
        translate('exports.recordCount', { count: records.items.length })
      }}</span>
      <LoadMoreButton v-if="records.nextCursor" :disabled="records.busy" @click="records.more()">
        {{ translate('exports.loadMore') }}
      </LoadMoreButton>
    </footer>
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
import EmptyState from '@/components/ui/EmptyState.vue'
import { useSession } from '../identity/session'
import { api } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { downloadExport } from './export-download'
import { exportCreateActions, exportStateNames } from './export-state'

// 导出面板带着整套生成与上传逻辑，只有能导出的账号才需要加载。
const BrowserExportPanel = defineAsyncComponent(() => import('./BrowserExportPanel.vue'))

interface DownloadAttempt {
  id: string
  state: 'pending' | 'done' | 'failed'
  message: string
}

/** 一份文稿的导出历史：有导出权限时上方是导出面板，下方是已有的导出记录和下载入口。 */
const props = defineProps<{
  deck: Deck
  /** 打开窗口的按钮：关闭后焦点回到它上面。 */
  trigger: HTMLElement | null
}>()
const emit = defineEmits<{
  close: []
  /** 还没有保存版本：请外面带用户去保存一份历史版本。 */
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
  useAppendList<ExportRun>({
    canRead: () => true,
    async read(cursor) {
      const query = new URLSearchParams({ limit: '10' })
      if (cursor) query.set('cursor', cursor)
      const { data } = await api.request<ExportList>(`/decks/${props.deck.id}/exports?${query}`, {
        schema: 'ExportList',
      })
      return data
    },
    key: (item) => item.id,
    get failureText() {
      return translate('exports.historyReadFailed')
    },
  })
)
/** 最近一次下载是哪条记录、结果如何。 */
const download = ref<DownloadAttempt | null>(null)
const attemptOf = (item: ExportRun) => (download.value?.id === item.id ? download.value : null)
/** 发布完成后记录里才有固定的导出输入；之前先用受理时的那份。 */
const inputOf = (item: ExportRun) => item.manifest?.input ?? item.inputSnapshot
function downloadReason(item: ExportRun) {
  if (item.state !== 'completed') return translate('exports.waitUntilPublished')
  return item.downloadEligible ? '' : translate('exports.downloadDenied')
}

/** 跟进记录的变化：已经展开的后续页留着，上一次下载的结果不再显示。 */
function refresh() {
  // 还在取链接的下载不受影响：重读列表不会让它失去归属。
  if (download.value?.state !== 'pending') download.value = null
  void records.refresh()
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
    await records.refresh()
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
  // 关闭窗口，或者又点了另一条记录的下载，这一次就不再算数。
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

void records.reload()
onBeforeUnmount(() => {
  active = false
})
</script>
