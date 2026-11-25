<template>
  <section class="design-page download-records" aria-labelledby="download-records-title">
    <PageHeader
      id="download-records-title"
      title="下载记录"
      description="查找已发布的 PPTX 文件。新建导出和继续上传请进入对应文稿的导出历史。"
    >
      <template #actions
        ><ElButton @click="emit('back')"><AppIcon name="back" />返回文稿列表</ElButton></template
      >
    </PageHeader>
    <form class="download-toolbar" aria-label="搜索下载记录" @submit.prevent="search">
      <label class="sr-only" for="download-search">搜索文件或文稿</label>
      <ElInput
        id="download-search"
        v-model="draft"
        :disabled="busy || !canRead"
        maxlength="200"
        placeholder="搜索文件或文稿名称"
      />
      <ElButton native-type="submit" :disabled="busy || !canRead"
        ><AppIcon name="search" />搜索</ElButton
      >
      <ElButton :disabled="busy || !canRead" @click="refresh">刷新记录</ElButton>
      <ElButton v-if="draft || query" :disabled="busy || !canRead" @click="clear"
        >清除搜索</ElButton
      >
    </form>
    <p v-if="!canRead" class="design-notice" role="status">当前账号没有文稿和导出历史读取权限。</p>
    <div v-else-if="busy" class="download-loading">
      <ElSkeleton :rows="4" animated />
      <p role="status">正在读取下载记录…</p>
    </div>
    <div v-else-if="error" class="load-error" role="alert">
      <p>{{ error }}</p>
      <ElButton @click="expired ? refresh() : load()">{{
        expired ? '从第一页重新读取' : '重新读取记录'
      }}</ElButton>
    </div>
    <template v-else>
      <p v-if="downloadError" class="error" role="alert">{{ downloadError }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p class="download-summary muted">
        {{
          total === null ? `本页 ${items.length} 份文件` : `共 ${total} 份文件`
        }}，按发布时间从新到旧排列。
      </p>
      <ResourceTable v-if="items.length" :data="items" row-key="id">
        <DownloadColumn label="文件与文稿" min-width="290"
          ><template #default="{ row }">
            <strong class="download-filename" :title="row.filename">{{
              row.filename
            }}</strong><small class="download-deck-title" :title="row.deckTitle">{{
              row.deckTitle
            }}</small>
          </template></DownloadColumn
        >
        <DownloadColumn label="导出内容" min-width="135"
          ><template #default="{ row }">
            {{ row.pageCount }} 页<small>内容修订 {{ row.contentRevision }}</small>
          </template></DownloadColumn
        >
        <DownloadColumn label="保存版本" min-width="135"
          ><template #default="{ row }">
            <span>{{ row.isHistorical ? '历史版本' : '当前版本' }}</span>
          </template></DownloadColumn
        >
        <DownloadColumn label="发布时间" min-width="180"
          ><template #default="{ row }">{{ formatTime(row.publishedAt) }}</template></DownloadColumn
        >
        <DownloadColumn label="大小" width="110"
          ><template #default="{ row }">{{ formatSize(row.sizeBytes) }}</template></DownloadColumn
        >
        <DownloadColumn label="操作" width="160"
          ><template #default="{ row }">
            <ElButton
              :disabled="!row.downloadEligible || !!downloading"
              :title="!row.downloadEligible ? '需要文件所在范围的下载权限' : undefined"
              :aria-label="`下载 PPTX：${row.filename}`"
              :data-export-id="row.id"
              @click="download(row)"
            >
              {{ downloading === row.id ? '获取链接…' : '下载 PPTX' }}
            </ElButton>
            <small v-if="!row.downloadEligible">需要下载权限</small>
          </template></DownloadColumn
        >
      </ResourceTable>
      <div v-else class="design-empty" role="status">
        <h2>{{ query ? '没有匹配的文件' : '还没有已发布的文件' }}</h2>
        <p>
          {{
            query
              ? '调整文件或文稿名称后重新搜索。'
              : '在文稿的导出历史中生成并发布 PPTX，完成后即可在这里下载。'
          }}
        </p>
        <ElButton v-if="query" @click="clear">清除搜索</ElButton>
        <ElButton v-else @click="emit('back')">查看我的文稿</ElButton>
      </div>
      <CursorPager
        id="download-page-size"
        :page="history.length + 1"
        :count="items.length"
        :total="total"
        :size="size"
        :has-next="!!nextCursor"
        :disabled="busy"
        @previous="previous"
        @next="next"
        @size="changeSize"
      />
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElButton, ElInput, ElSkeleton, ElTableColumn } from 'element-plus'
import type { DownloadTicket, ExportDownloadItem, ExportDownloadList } from '@aippt/protocol/types'
import PageHeader from '../ui/PageHeader.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import CursorPager from '../ui/CursorPager.vue'
import AppIcon from '../ui/AppIcon.vue'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
const DownloadColumn = ElTableColumn<ExportDownloadItem>
const emit = defineEmits<{ back: [] }>()
const session = useSession()
const owner = session.me?.user.id
const canRead = computed(
  () =>
    session.me?.user.id === owner &&
    ['deck.read', 'export.read'].every((action) => session.me?.personalActions.includes(action))
)
const location = new URLSearchParams(window.location.hash.split('?')[1])
const draft = ref(location.get('q')?.slice(0, 200) ?? ''),
  query = ref(draft.value.trim())
const initialSize = Number(location.get('limit'))
const size = ref([10, 20, 50].includes(initialSize) ? initialSize : 10)
const items = ref<ExportDownloadItem[]>([]),
  total = ref<number | null>(null)
const cursor = ref<string | null>(null),
  nextCursor = ref<string | null>(null),
  history = ref<(string | null)[]>([])
const busy = ref(false),
  error = ref(''),
  expired = ref(false),
  notice = ref(''),
  downloadError = ref(''),
  downloading = ref('')
let generation = 0,
  active = true
function saveLocation() {
  const params = new URLSearchParams({ limit: String(size.value) })
  if (query.value) params.set('q', query.value)
  window.history.replaceState(window.history.state, '', `#/downloads?${params}`)
}
async function load() {
  if (!canRead.value || busy.value) return
  const current = ++generation
  busy.value = true
  error.value = ''
  expired.value = false
  notice.value = ''
  downloadError.value = ''
  downloading.value = ''
  items.value = []
  total.value = null
  nextCursor.value = null
  try {
    const params = new URLSearchParams({ limit: String(size.value) })
    if (query.value) params.set('q', query.value)
    if (cursor.value) params.set('cursor', cursor.value)
    const { data } = await api.request<ExportDownloadList>(`/exports?${params}`, {
      schema: 'ExportDownloadList',
    })
    if (!active || current !== generation || !canRead.value) return
    items.value = data.items
    total.value = data.totalCount
    nextCursor.value = data.nextCursor
  } catch (failure) {
    if (active && current === generation) {
      expired.value = failure instanceof ApiError && failure.code === 'CURSOR_INVALID'
      error.value = failure instanceof Error ? failure.message : '下载记录读取失败，请重试。'
    }
  } finally {
    if (active && current === generation) busy.value = false
  }
}
function refresh() {
  if (busy.value) return
  cursor.value = null
  history.value = []
  saveLocation()
  void load()
}
function search() {
  query.value = draft.value.trim()
  refresh()
}
function clear() {
  draft.value = ''
  query.value = ''
  refresh()
}
function changeSize(value: number) {
  size.value = value
  refresh()
}
function next() {
  if (!nextCursor.value || busy.value) return
  history.value.push(cursor.value)
  cursor.value = nextCursor.value
  void load()
}
function previous() {
  if (!history.value.length || busy.value) return
  cursor.value = history.value.pop() ?? null
  void load()
}
async function download(item: ExportDownloadItem) {
  if (!canRead.value || !item.downloadEligible || downloading.value) return
  const current = generation
  downloading.value = item.id
  downloadError.value = ''
  notice.value = ''
  try {
    const { data } = await api.request<DownloadTicket>(`/exports/${item.id}/download`, {
      schema: 'DownloadTicket',
      ...(item.resourceWorkspaceId ? { workspaceId: item.resourceWorkspaceId } : {}),
    })
    if (!active || current !== generation || !canRead.value) return
    // 汇总页仍绑定用户选中的文件，不能将刷新后的另一份导出或旧团队上下文交给下载动作。
    if (
      data.assetId !== item.finalAssetId ||
      data.sha256 !== item.finalSha256 ||
      data.deckVersionId !== item.deckVersionId
    )
      throw new Error('下载文件与记录不一致，请刷新记录后重试。')
    const url = new URL(data.url, window.location.origin)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
      throw new Error('下载链接无效，请重试。')
    const link = document.createElement('a')
    link.href = url.href
    link.download = data.filename
    link.rel = 'noopener noreferrer'
    link.click()
    notice.value = `已发起下载：${item.filename}`
  } catch (failure) {
    if (active && current === generation)
      downloadError.value = failure instanceof Error ? failure.message : '文件下载失败，请重试。'
  } finally {
    if (active && current === generation) downloading.value = ''
  }
}
function formatTime(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value))
}
function formatSize(value: number) {
  return value < 1024
    ? `${value} B`
    : value < 1024 * 1024
      ? `${(value / 1024).toFixed(1)} KB`
      : `${(value / 1024 / 1024).toFixed(1)} MB`
}
watch(
  () => JSON.stringify([session.me?.user.id, session.me?.personalActions, session.workspaces]),
  () => {
    // 权限更新清除旧资源和迟到请求；重新读取服务器投影，不沿用旧下载资格。
    generation++
    busy.value = false
    items.value = []
    total.value = null
    nextCursor.value = null
    downloading.value = ''
    error.value = ''
    downloadError.value = ''
    notice.value = ''
    if (canRead.value) refresh()
  }
)
onMounted(async () => {
  await nextTick()
  document.getElementById('download-records-title')?.focus()
  void load()
})
onBeforeUnmount(() => {
  active = false
  generation++
})
</script>
<style scoped>
.download-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 24px;
  flex-wrap: wrap;
}
.download-toolbar .el-input {
  width: 360px;
}
.download-summary {
  margin-bottom: 16px;
}
.download-filename {
  font-weight: 500;
}
.download-records :deep(.download-filename),
.download-records :deep(.download-deck-title) {
  /* 长名称保留完整悬停文本，列表中限制两行，避免一个文稿名称撑高整条下载记录。 */
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.download-loading {
  padding: 24px 0;
}
</style>
