<template>
  <ModalDialog
    class="export-history resource-dialog"
    labelledby="export-history-title"
    :trigger="trigger"
    @dismiss="emit('close')"
  >
    <header>
      <div>
        <h2 id="export-history-title" tabindex="-1">导出历史</h2>
        <p class="muted">{{ deck.title }}</p>
      </div>
      <ElButton native-type="button" @click="emit('close')">关闭</ElButton>
    </header>
    <p class="muted">每份文件对应导出时的保存版本。只有已完成存储的文件可以下载。</p>
    <BrowserExportPanel
      v-if="canCreate"
      :deck="deck"
      @changed="refresh"
      @save-version="emit('saveVersion')"
    />
    <p v-else class="muted">当前账号没有导出权限，仍可查看并下载已发布的文件。</p>
    <ElButton :disabled="records.busy" native-type="button" @click="refresh">刷新历史</ElButton>
    <p v-if="records.busy" role="status">正在读取导出记录…</p>
    <p v-if="records.error" class="error" role="alert">{{ records.error }}</p>
    <p
      v-if="!records.busy && !records.error && !records.items.length"
      role="status"
      class="design-empty"
    >
      此文稿还没有导出记录。
    </p>
    <ol v-if="records.items.length" class="export-records">
      <li v-for="item in records.items" :key="item.id" :data-export-id="item.id">
        <div class="record-heading">
          <strong>{{ exportStateNames[item.state] }}</strong>
          <span>{{ item.isHistorical ? '历史保存版本' : '当前保存版本' }}</span>
        </div>
        <dl>
          <div>
            <dt>保存版本</dt>
            <dd>{{ item.source.deckVersionId }}</dd>
          </div>
          <div>
            <dt>导出内容</dt>
            <dd>
              {{ inputOf(item)?.pageIds.length ?? '待确认' }} 页 · 内容修订
              {{ inputOf(item)?.contentRevision ?? '待确认' }}
            </dd>
          </div>
          <div v-if="item.manifest">
            <dt>文件摘要</dt>
            <dd>{{ item.manifest.finalSha256 }}</dd>
          </div>
        </dl>
        <p v-if="item.error" class="error">{{ item.error.message }}</p>
        <p v-if="item.state === 'waiting_browser'" class="muted">
          服务器尚未收到完成登记；本地已生成的文件可从上方面板继续上传，后台不会代替浏览器生成文件。
        </p>
        <!-- 下载的结果显示在这条记录自己的按钮旁边：列表很长时不必回到顶部去找。 -->
        <div class="row-actions">
          <ElButton
            :disabled="!!downloadReason(item) || attemptOf(item)?.state === 'pending'"
            :title="downloadReason(item) || undefined"
            native-type="button"
            @click="save(item)"
          >
            {{ attemptOf(item)?.state === 'pending' ? '获取下载链接…' : '下载 PPTX' }}
          </ElButton>
          <span v-if="attemptOf(item)?.state === 'done'" role="status">已发起文件下载。</span>
        </div>
        <p v-if="attemptOf(item)?.state === 'failed'" class="error" role="alert">
          {{ attemptOf(item)?.message }}
        </p>
      </li>
    </ol>
    <footer>
      <span>已显示 {{ records.items.length }} 条授权记录</span>
      <LoadMoreButton v-if="records.nextCursor" :disabled="records.busy" @click="records.more()">
        加载更多
      </LoadMoreButton>
    </footer>
  </ModalDialog>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, reactive, ref } from 'vue'
import { ElButton } from 'element-plus'
import type { Deck, ExportList, ExportRun } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import ModalDialog from '../ui/ModalDialog.vue'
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
  border-top: 1px solid #e1e7ef;
}
.record-heading span {
  color: #52647d;
  font-size: 15px;
}
dl {
  margin: 12px 0;
}
dl > div {
  display: grid;
  grid-template-columns: 90px minmax(0, 1fr);
  gap: 12px;
  margin: 6px 0;
  font-size: 15px;
}
dt {
  color: #52647d;
}
dd {
  margin: 0;
  overflow-wrap: anywhere;
}
footer {
  border-top: 1px solid #e1e7ef;
  padding-top: 16px;
  font-size: 15px;
  color: #52647d;
}
</style>
