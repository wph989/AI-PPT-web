<template>
  <section class="source-versions" aria-labelledby="versions-title">
    <header class="source-heading">
      <h3 id="versions-title" ref="heading" tabindex="-1">{{ source.title }} · 原件版本</h3>
      <ElButton @click="emit('close')" native-type="button">关闭版本列表</ElButton>
    </header>
    <p v-if="versions.busy" role="status">正在读取原件版本…</p>
    <p v-if="versions.error || downloadError" class="error" role="alert">
      {{ versions.error || downloadError }}
    </p>
    <p v-if="!versions.busy && !versions.error && !versions.items.length" class="design-empty">
      此资料暂无原件版本。
    </p>
    <ElButton :disabled="versions.busy || !canRead" @click="versions.reload()" native-type="button">
      重新读取版本
    </ElButton>
    <p v-if="canRead && !canDownload" class="design-notice" role="status">
      当前账号可查看版本与就绪版本的解析片段，下载原件和解析产物需要资产下载权限。
    </p>
    <ResourceTable class="design-table" :data="versions.items" hide-empty
      ><VersionColumn min-width="200"
        ><template #header>版本/原件</template
        ><template #default="{ row: version }">
          第 {{ version.version }} 版<small>{{ version.assetName }}</small>
        </template></VersionColumn
      ><VersionColumn min-width="160"
        ><template #header>处理结果</template
        ><template #default="{ row: version }">
          {{ versionStateNames[version.state] }}{{ version.active ? ' · 当前有效版' : ''
          }}<small v-if="version.failure" class="error">{{ version.failure.code }}</small
          ><small v-for="warning in version.parserSnapshot?.warnings" :key="warning">{{
            warning
          }}</small>
        </template></VersionColumn
      ><VersionColumn min-width="240"
        ><template #header>文件</template
        ><template #default="{ row: version }">
          <div class="source-actions">
            <ElButton
              :disabled="downloading || !canDownload"
              :title="canDownload ? '下载原件' : '需要原件下载权限'"
              @click="download(version.assetId)"
              native-type="button"
            >
              下载原件</ElButton
            ><ElButton
              :disabled="downloading || !canDownload || !version.parseArtifactAssetId"
              :title="
                !canDownload
                  ? '需要解析产物下载权限'
                  : version.parseArtifactAssetId
                    ? '下载解析产物'
                    : '当前版本没有解析产物'
              "
              @click="download(version.parseArtifactAssetId!)"
              native-type="button"
            >
              下载解析产物
            </ElButton>
            <ElButton
              :disabled="!canRead || version.state !== 'ready'"
              :title="
                !canRead
                  ? '需要资料读取权限才能预览'
                  : version.state === 'ready'
                    ? '预览解析片段'
                    : '当前版本尚未就绪'
              "
              @click="openPreview(version, $event)"
              native-type="button"
            >
              预览解析片段
            </ElButton>
          </div>
          <small v-if="!version.parseArtifactAssetId">此版本暂无可下载的解析产物。</small>
        </template></VersionColumn
      ></ResourceTable
    >
    <LoadMoreButton :disabled="versions.busy || !versions.nextCursor" @click="versions.more()">
      加载更多版本
    </LoadMoreButton>
    <SourceChunkPreview
      v-if="previewVersion"
      :key="previewVersion.id"
      :source-id="source.id"
      :version="previewVersion"
      :workspace-id="workspaceId"
      @close="closePreview"
      @failed="emit('failed', $event)"
    />
  </section>
</template>
<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type {
  DownloadTicket,
  SourceDocument,
  SourceVersion,
  SourceVersionList,
} from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import { saveTicketFile } from '../shared/ticket-download'
import SourceChunkPreview from './SourceChunkPreview.vue'

// 一份资料的原件版本：处理结果、原件与解析产物下载、解析片段预览。
// 每份资料各用一个实例（调用方按资料加 key），切换资料时旧实例的在途读取随之作废。
const props = defineProps<{
  source: SourceDocument
  workspaceId: string | null
  canRead: boolean
  canDownload: boolean
}>()
const emit = defineEmits<{
  close: []
  /** 读取或下载失败；是否属于撤权由工作区判断。 */
  failed: [failure: unknown]
}>()
// 原件版本有独立处理阶段，不能直接显示内部状态码或套用资料可用状态。
const versionStateNames: Record<SourceVersion['state'], string> = {
  queued: '等待处理',
  parsing: '正在解析',
  ocr: '文字识别中',
  indexing: '正在建立索引',
  ready: '已就绪',
  failed: '处理失败',
  deleted: '已删除',
}
const heading = ref<HTMLElement>(),
  previewVersion = ref<SourceVersion | null>(null),
  downloading = ref(false),
  downloadError = ref('')
let active = true,
  previewTrigger: HTMLElement | null = null
const scope = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})
const versions = reactive(
  useAppendList<SourceVersion>({
    canRead: () => props.canRead,
    key: (version) => version.id,
    failureText: '原件版本读取失败',
    async read(cursor) {
      const params = new URLSearchParams({ limit: '20' })
      if (cursor) params.set('cursor', cursor)
      const { data } = await api.request<SourceVersionList>(
        `/source-documents/${props.source.id}/versions?${params}`,
        { ...scope(), schema: 'SourceVersionList' }
      )
      if (data.items.some((version) => version.sourceId !== props.source.id))
        throw new Error('版本回执与当前资料不一致。')
      return data
    },
    onFailure: (failure) => emit('failed', failure),
  })
)
async function download(id: string) {
  if (downloading.value || !props.canDownload) return
  downloading.value = true
  downloadError.value = ''
  try {
    const ticket = (
      await api.request<DownloadTicket>(`/assets/${id}/download`, {
        ...scope(),
        schema: 'DownloadTicket',
      })
    ).data
    if (!active || !props.canDownload) return
    saveTicketFile(ticket, '下载入口无效')
  } catch (failure) {
    if (!active) return
    downloadError.value = failure instanceof Error ? failure.message : '下载失败'
    emit('failed', failure)
  } finally {
    downloading.value = false
  }
}
function openPreview(version: SourceVersion, event: Event) {
  previewTrigger = event.currentTarget as HTMLElement
  previewVersion.value = version
}
async function closePreview() {
  previewVersion.value = null
  await nextTick()
  previewTrigger?.focus()
}
onMounted(() => {
  heading.value?.focus()
  void versions.reload()
})
onBeforeUnmount(() => {
  active = false
})
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const VersionColumn = ElTableColumn<SourceVersion>
</script>
<style scoped>
.source-versions {
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--ui-border);
}
</style>
