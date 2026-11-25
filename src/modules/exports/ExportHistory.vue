<template>
  <dialog
    ref="dialog"
    class="export-history resource-dialog"
    aria-labelledby="export-history-title"
    @cancel.prevent="close"
  >
    <header>
      <div>
        <h2 id="export-history-title" tabindex="-1" ref="heading">导出历史</h2>
        <p class="muted">{{ deck.title }}</p>
      </div>
      <ElButton @click="close" native-type="button">关闭</ElButton>
    </header>
    <p class="muted">每份文件对应导出时的保存版本。只有已完成存储的文件可以下载。</p>
    <BrowserExportPanel
      v-if="canCreate"
      :deck="deck"
      @published="load(false)"
      @save-version="emit('saveVersion')"
    />
    <ElButton :disabled="busy" @click="load(false)" native-type="button">刷新历史</ElButton>
    <p v-if="busy" role="status">正在读取导出记录…</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!busy && !error && !items.length" role="status" class="design-empty">
      此文稿还没有导出记录。
    </p>
    <ol v-if="items.length" class="export-records">
      <li v-for="item in items" :key="item.id" :data-export-id="item.id">
        <div class="record-heading">
          <strong>{{ names[item.state] }}</strong><span>{{
            item.isHistorical ? '历史保存版本' : '当前保存版本'
          }}</span>
        </div>
        <dl>
          <div>
            <dt>保存版本</dt>
            <dd>{{ item.source.deckVersionId }}</dd>
          </div>
          <div>
            <dt>导出内容</dt>
            <dd>
              {{ (item.manifest?.input ?? item.inputSnapshot)?.pageIds.length ?? '待确认' }} 页 ·
              内容修订
              {{ (item.manifest?.input ?? item.inputSnapshot)?.contentRevision ?? '待确认' }}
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
        <div class="row-actions">
          <ElButton
            :disabled="
              !item.downloadEligible || item.state !== 'completed' || downloading === item.id
            "
            @click="download(item)"
            native-type="button"
          >
            {{ downloading === item.id ? '获取下载链接…' : '下载 PPTX' }}
          </ElButton>
        </div>
      </li>
    </ol>
    <footer>
      <span>已显示 {{ items.length }} 条授权记录</span
      ><LoadMoreButton :disabled="busy || !cursor" @click="load(true)" native-type="button"
        >加载更多</LoadMoreButton
      >
    </footer>
  </dialog>
</template>
<script setup lang="ts">
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { ElButton } from 'element-plus'

import { computed, defineAsyncComponent, nextTick, onMounted, onBeforeUnmount, ref } from 'vue'
import type { Deck, ExportList, ExportRun, DownloadTicket } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
const BrowserExportPanel = defineAsyncComponent(() => import('./BrowserExportPanel.vue'))
const session = useSession()
const canCreate = computed(() =>
  ['deck.read', 'export.read', 'export.create', 'asset.create', 'asset.owner'].every((action) =>
    session.me?.personalActions.includes(action)
  )
)
const props = defineProps<{ deck: Deck; trigger: HTMLElement | null }>()
const emit = defineEmits<{ close: []; saveVersion: [] }>()
const dialog = ref<HTMLDialogElement>(),
  heading = ref<HTMLElement>()
const items = ref<ExportRun[]>([]),
  cursor = ref<string | null>(null),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  downloading = ref('')
let generation = 0
const names = {
  waiting_browser: '等待浏览器文件',
  verifying: '正在验证文件',
  completed: '已完成',
  failed: '导出失败',
  canceled: '已取消',
}
async function load(append: boolean) {
  if (busy.value || (append && !cursor.value)) return
  const current = ++generation
  busy.value = true
  error.value = ''
  if (!append) {
    items.value = []
    cursor.value = null
  }
  try {
    const query = new URLSearchParams({ limit: '10' })
    if (append && cursor.value) query.set('cursor', cursor.value)
    const { data } = await api.request<ExportList>(`/decks/${props.deck.id}/exports?${query}`, {
      schema: 'ExportList',
    })
    if (current !== generation) return
    items.value = append ? [...items.value, ...data.items] : data.items
    cursor.value = data.nextCursor
  } catch (failure) {
    if (current === generation)
      error.value = failure instanceof Error ? failure.message : '导出历史读取失败，请刷新重试。'
  } finally {
    if (current === generation) busy.value = false
  }
}
async function download(item: ExportRun) {
  const current = generation
  downloading.value = item.id
  error.value = ''
  notice.value = ''
  try {
    const { data } = await api.request<DownloadTicket>(`/exports/${item.id}/download`, {
      schema: 'DownloadTicket',
    })
    if (current !== generation) return
    if (
      data.assetId !== item.manifest?.finalAssetId ||
      data.sha256 !== item.manifest?.finalSha256 ||
      data.deckVersionId !== item.source.deckVersionId
    )
      throw new Error('下载文件与历史记录不一致，请刷新后重试。')
    const url = new URL(data.url, window.location.origin)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
      throw new Error('下载链接无效。')
    const link = document.createElement('a')
    link.href = url.href
    link.download = data.filename
    link.rel = 'noopener noreferrer'
    link.click()
    notice.value = '已发起文件下载。'
  } catch (failure) {
    if (current === generation)
      error.value = failure instanceof Error ? failure.message : '文件下载失败，请重试。'
  } finally {
    if (current === generation) downloading.value = ''
  }
}
function close() {
  generation++
  dialog.value?.close()
  props.trigger?.focus()
  emit('close')
}
onMounted(async () => {
  await nextTick()
  dialog.value?.showModal()
  heading.value?.focus()
  void load(false)
})
// dialog提供原生焦点圈定和Escape语义；卸载使迟到请求无法改变已关闭或切换的面板。
onBeforeUnmount(() => {
  generation++
  dialog.value?.close()
  props.trigger?.focus()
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
