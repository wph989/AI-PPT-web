<template>
  <Dialog
    open
    class="export-history max-w-3xl"
    labelledby="export-history-title"
    :trigger="trigger"
    @dismiss="emit('close')"
  >
    <header class="flex items-start justify-between gap-4 pb-4 border-b border-border">
      <div class="min-w-0">
        <h2
          id="export-history-title"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
        >
          导出历史
        </h2>
        <p class="mt-0.5 truncate text-xs text-muted-foreground">{{ deck.title }}</p>
      </div>
      <Button variant="outline" size="sm" @click="emit('close')">关闭</Button>
    </header>

    <div class="flex-1 min-h-0 overflow-y-auto py-4 space-y-4">
      <p class="text-xs text-muted-foreground">
        每份文件对应导出时的保存版本。只有已完成存储的文件可以下载。
      </p>

      <BrowserExportPanel
        v-if="canCreate"
        :deck="deck"
        @changed="refresh"
        @save-version="emit('saveVersion')"
      />
      <p v-else class="text-xs text-muted-foreground">
        当前账号没有导出权限，仍可查看并下载已发布的文件。
      </p>

      <div class="flex items-center justify-between gap-2">
        <Button variant="outline" size="sm" :disabled="records.busy" @click="refresh"
          >刷新历史</Button
        >
        <span class="text-xs text-muted-foreground tabular-nums"
          >已显示 {{ records.items.length }} 条授权记录</span
        >
      </div>

      <p v-if="records.busy" role="status" class="text-xs text-muted-foreground">
        正在读取导出记录…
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
        title="此文稿还没有导出记录。"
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
              {{ item.isHistorical ? '历史保存版本' : '当前保存版本' }}
            </Badge>
          </div>
          <dl class="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <dt class="text-muted-foreground">版本范围</dt>
              <dd class="mt-0.5 text-foreground">
                {{ item.isHistorical ? '历史快照' : '当前已保存版本' }}
              </dd>
            </div>
            <div>
              <dt class="text-muted-foreground">导出内容</dt>
              <dd class="mt-0.5 tabular-nums text-foreground">
                共 {{ inputOf(item)?.pageIds.length ?? '待确认' }} 页
              </dd>
            </div>
            <div v-if="item.manifest">
              <dt class="text-muted-foreground">文件校验</dt>
              <dd class="mt-0.5 text-[var(--status-success-fg)]">已完成存储与校验，可直接下载</dd>
            </div>
          </dl>
          <p v-if="item.error" class="text-xs text-destructive">{{ item.error.message }}</p>
          <p v-if="item.state === 'waiting_browser'" class="text-xs text-muted-foreground">
            服务器尚未收到完成登记；本地已生成的文件可从上方面板继续上传，后台不会代替浏览器生成文件。
          </p>
          <div class="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              :disabled="!!downloadReason(item) || attemptOf(item)?.state === 'pending'"
              :title="downloadReason(item) || undefined"
              @click="save(item)"
            >
              {{ attemptOf(item)?.state === 'pending' ? '获取下载链接…' : '下载 PPTX' }}
            </Button>
            <Button
              v-if="['waiting_browser', 'verifying'].includes(item.state) && canControlTask"
              variant="outline"
              size="sm"
              class="text-destructive hover:bg-destructive/10 hover:text-destructive"
              :disabled="cancellingId === item.id"
              @click="cancelExport(item)"
            >
              {{ cancellingId === item.id ? '正在取消…' : '取消导出' }}
            </Button>
            <span
              v-if="attemptOf(item)?.state === 'done'"
              role="status"
              class="text-xs text-[var(--status-success-fg)]"
            >
              已发起文件下载。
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
      <span class="text-xs text-muted-foreground tabular-nums"
        >已显示 {{ records.items.length }} 条授权记录</span
      >
      <LoadMoreButton v-if="records.nextCursor" :disabled="records.busy" @click="records.more()">
        加载更多
      </LoadMoreButton>
    </footer>
  </Dialog>
</template>
<script setup lang="ts">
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
    failureText: '导出历史读取失败，请刷新重试。',
  })
)
/** 最近一次下载是哪条记录、结果如何。 */
const download = ref<DownloadAttempt | null>(null)
const attemptOf = (item: ExportRun) => (download.value?.id === item.id ? download.value : null)
/** 发布完成后记录里才有固定的导出输入；之前先用受理时的那份。 */
const inputOf = (item: ExportRun) => item.manifest?.input ?? item.inputSnapshot
function downloadReason(item: ExportRun) {
  if (item.state !== 'completed') return '文件发布完成后才能下载'
  return item.downloadEligible ? '' : '当前账号不能下载此文件'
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
    if (!current.etag) throw new Error('任务版本回执缺失，请刷新后重试。')
    await api.request(`/tasks/${item.taskId}/controls`, {
      method: 'POST',
      etag: current.etag,
      body: { action: 'cancel', commandId: crypto.randomUUID() },
      schema: 'TaskCommand',
    })
    if (!active) return
    cancelNotice.value = '已提交取消导出请求。'
    await records.refresh()
  } catch (failure) {
    if (active)
      cancelError.value = failure instanceof Error ? failure.message : '取消导出失败，请重试。'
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
    attempt.message = failure instanceof Error ? failure.message : '文件下载失败，请重试。'
  }
}

void records.reload()
onBeforeUnmount(() => {
  active = false
})
</script>
<style scoped>
.export-history {
  width: min(880px, calc(100vw - 96px));
}
header,
footer,
.record-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}
header {
  align-items: flex-start;
}
header > div {
  min-width: 0;
  overflow-wrap: anywhere;
}
header > button {
  flex-shrink: 0;
}
.export-records {
  list-style: none;
  padding: 0;
  margin: 20px 0;
}
.export-records li {
  padding: 20px 0;
  border-top: 1px solid var(--border);
}
.record-heading span {
  color: var(--muted-foreground);
  font-size: 13px;
}
dl {
  margin: 12px 0;
}
dl > div {
  display: grid;
  grid-template-columns: 90px minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  margin: 6px 0;
  font-size: 13px;
}
dt {
  color: var(--muted-foreground);
}
dd {
  margin: 0;
  overflow-wrap: anywhere;
}
footer {
  border-top: 1px solid var(--border);
  padding-top: 16px;
  font-size: 13px;
  color: var(--muted-foreground);
}
</style>
