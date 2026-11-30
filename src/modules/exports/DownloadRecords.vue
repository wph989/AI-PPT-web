<template>
  <section class="design-page download-records" aria-labelledby="download-records-title">
    <PageHeader
      id="download-records-title"
      title="下载记录"
      description="查找已发布的 PPTX 文件。新建导出和继续上传请进入对应文稿的导出历史。"
    >
      <template #actions>
        <ElButton @click="emit('back')"><AppIcon name="back" />返回文稿列表</ElButton>
      </template>
    </PageHeader>
    <form class="download-toolbar" aria-label="搜索下载记录" @submit.prevent="search">
      <label class="sr-only" for="download-search">搜索文件或文稿</label>
      <ElInput
        id="download-search"
        v-model="draft"
        :disabled="locked"
        maxlength="200"
        placeholder="搜索文件或文稿名称"
      />
      <ElButton native-type="submit" :disabled="locked"><AppIcon name="search" />搜索</ElButton>
      <ElButton :disabled="locked" @click="refresh">刷新记录</ElButton>
      <ElButton v-if="draft || query" :disabled="locked" @click="clear">清除搜索</ElButton>
    </form>
    <p v-if="!canRead" class="design-notice" role="status">当前账号没有文稿和导出历史读取权限。</p>
    <div v-else-if="list.busy" class="download-loading">
      <ElSkeleton :rows="4" animated />
      <p role="status">正在读取下载记录…</p>
    </div>
    <div v-else-if="list.error" class="load-error" role="alert">
      <p>{{ list.error }}</p>
      <ElButton @click="expired ? refresh() : list.load()">
        {{ expired ? '从第一页重新读取' : '重新读取记录' }}
      </ElButton>
    </div>
    <template v-else>
      <p v-if="downloadError" class="error" role="alert">{{ downloadError }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p class="download-summary muted">
        {{
          list.total === null ? `本页 ${list.items.length} 份文件` : `共 ${list.total} 份文件`
        }}，按发布时间从新到旧排列。
      </p>
      <ResourceTable v-if="list.items.length" :data="list.items" row-key="id">
        <DownloadColumn label="文件与文稿" min-width="290">
          <template #default="{ row }">
            <strong class="download-filename" :title="row.filename">{{ row.filename }}</strong>
            <small class="download-deck-title" :title="row.deckTitle">{{ row.deckTitle }}</small>
          </template>
        </DownloadColumn>
        <DownloadColumn label="导出内容" min-width="135">
          <template #default="{ row }">
            {{ row.pageCount }} 页<small>内容修订 {{ row.contentRevision }}</small>
          </template>
        </DownloadColumn>
        <DownloadColumn label="保存版本" min-width="135">
          <template #default="{ row }">
            <span>{{ row.isHistorical ? '历史版本' : '当前版本' }}</span>
          </template>
        </DownloadColumn>
        <DownloadColumn label="发布时间" min-width="180">
          <template #default="{ row }">{{ formatDateTime(row.publishedAt) }}</template>
        </DownloadColumn>
        <DownloadColumn label="大小" width="110">
          <template #default="{ row }">{{ formatSize(row.sizeBytes) }}</template>
        </DownloadColumn>
        <DownloadColumn label="操作" width="160">
          <template #default="{ row }">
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
          </template>
        </DownloadColumn>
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
        v-model:size="list.limit"
        :page="list.pageIndex + 1"
        :count="list.items.length"
        :total="list.total"
        :has-next="!!list.nextCursor"
        :disabled="list.busy"
        @previous="list.previous"
        @next="list.next"
        @size="refresh"
      />
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ElButton, ElInput, ElSkeleton, ElTableColumn } from 'element-plus'
import type { ExportDownloadItem, ExportDownloadList } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'
import { formatDateTime, formatSize } from '../shared/format'
import AppIcon from '../ui/AppIcon.vue'
import CursorPager from '../ui/CursorPager.vue'
import PageHeader from '../ui/PageHeader.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import { downloadExport } from './export-download'

const DownloadColumn = ElTableColumn<ExportDownloadItem>

/** 下载记录：跨文稿查找已发布的 PPTX 并下载。搜索词和每页条数记在地址里，刷新页面后还在。 */
const emit = defineEmits<{ back: [] }>()
const session = useSession()
const owner = session.me?.user.id
const canRead = computed(
  () =>
    session.me?.user.id === owner &&
    ['deck.read', 'export.read'].every((action) => session.me?.personalActions.includes(action))
)

const saved = new URLSearchParams(window.location.hash.split('?')[1])
const draft = ref(saved.get('q')?.slice(0, 200) ?? ''),
  query = ref(draft.value.trim())
/** 上一次读取失败是因为翻页位置已经失效：只能从第一页重读。 */
const expired = ref(false)
const downloading = ref(''),
  downloadError = ref(''),
  notice = ref('')
let active = true,
  downloadTurn = 0

/** 眼前的记录即将换掉：在途的下载和上一次下载的结果都不再算数。 */
function dropDownload() {
  downloadTurn++
  downloading.value = ''
  downloadError.value = ''
  notice.value = ''
}
const list = reactive(
  useCursorList<ExportDownloadItem>({
    canRead: () => canRead.value,
    failureText: '下载记录读取失败，请重试。',
    async read(cursor, limit) {
      dropDownload()
      expired.value = false
      const params = new URLSearchParams({ limit: String(limit) })
      if (query.value) params.set('q', query.value)
      if (cursor) params.set('cursor', cursor)
      try {
        const { data } = await api.request<ExportDownloadList>(`/exports?${params}`, {
          schema: 'ExportDownloadList',
        })
        return data
      } catch (failure) {
        expired.value = failure instanceof ApiError && failure.code === 'CURSOR_INVALID'
        throw failure
      }
    },
  })
)
const savedSize = Number(saved.get('limit'))
if ([10, 20, 50].includes(savedSize)) list.limit = savedSize
const locked = computed(() => list.busy || !canRead.value)

/** 按当前的搜索词和每页条数从第一页重读，并把它们记进地址。 */
function refresh() {
  const params = new URLSearchParams({ limit: String(list.limit) })
  if (query.value) params.set('q', query.value)
  window.history.replaceState(window.history.state, '', `#/downloads?${params}`)
  list.resetPage()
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
async function download(item: ExportDownloadItem) {
  if (!canRead.value || !item.downloadEligible || downloading.value) return
  const turn = downloadTurn
  const current = () => active && turn === downloadTurn && canRead.value
  downloading.value = item.id
  downloadError.value = ''
  notice.value = ''
  try {
    const started = await downloadExport(
      {
        exportId: item.id,
        assetId: item.finalAssetId,
        sha256: item.finalSha256,
        deckVersionId: item.deckVersionId,
        workspaceId: item.resourceWorkspaceId,
      },
      current
    )
    if (started) notice.value = `已发起下载：${item.filename}`
  } catch (failure) {
    if (current())
      downloadError.value = failure instanceof Error ? failure.message : '文件下载失败，请重试。'
  } finally {
    if (current()) downloading.value = ''
  }
}

watch(
  () => JSON.stringify([session.me?.user.id, session.me?.personalActions, session.workspaces]),
  () => {
    // 账号或权限变了：先收起已读到的记录和在途的下载，再按新的资格从第一页重读。
    dropDownload()
    list.restart()
  }
)
void list.load()
onMounted(async () => {
  await nextTick()
  document.getElementById('download-records-title')?.focus()
})
onBeforeUnmount(() => {
  active = false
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
