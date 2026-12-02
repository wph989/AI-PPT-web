<template>
  <section class="mt-6 space-y-4 border-t border-border pt-5" aria-labelledby="versions-title">
    <header class="flex items-start justify-between gap-4">
      <h3
        id="versions-title"
        ref="heading"
        tabindex="-1"
        class="text-base font-semibold text-foreground focus:outline-none"
      >
        {{ source.title }} · 原件版本
      </h3>
      <Button variant="outline" size="sm" @click="emit('close')">关闭版本列表</Button>
    </header>
    <p v-if="versions.busy" class="text-sm text-muted-foreground" role="status">
      正在读取原件版本…
    </p>
    <Alert v-if="versions.error || downloadError || actionError" tone="error">
      {{ versions.error || downloadError || actionError }}
    </Alert>
    <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
    <EmptyState
      v-if="!versions.busy && !versions.error && !versions.items.length"
      title="此资料暂无原件版本。"
    />
    <div>
      <Button
        variant="outline"
        size="sm"
        :disabled="versions.busy || !canRead"
        @click="versions.reload()"
      >
        重新读取版本
      </Button>
    </div>
    <Alert v-if="canRead && !canDownload" tone="info" role="status">
      当前账号可查看版本与就绪版本的解析片段，下载原件和解析产物需要资产下载权限。
    </Alert>
    <Table v-if="versions.items.length">
      <TableHeader>
        <TableRow>
          <TableHead class="min-w-[200px]">版本/原件</TableHead>
          <TableHead class="min-w-[160px]">处理结果</TableHead>
          <TableHead class="min-w-[260px]">文件</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="version in versions.items" :key="version.id">
          <TableCell>
            <div class="space-y-0.5">
              <span class="font-medium text-foreground">第 {{ version.version }} 版</span>
              <small class="block text-xs text-muted-foreground">{{ version.assetName }}</small>
            </div>
          </TableCell>
          <TableCell>
            <div class="space-y-1">
              <span>
                {{ versionStateNames[version.state] }}{{ version.active ? ' · 当前有效版' : '' }}
              </span>
              <small v-if="version.failure" class="block text-xs text-destructive">
                {{ version.failure.code }}
              </small>
              <small
                v-for="warning in version.parserSnapshot?.warnings"
                :key="warning"
                class="block text-xs text-muted-foreground"
              >
                {{ warning }}
              </small>
            </div>
          </TableCell>
          <TableCell>
            <div class="space-y-1.5">
              <div class="flex flex-wrap items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  :disabled="downloading || !canDownload"
                  :title="canDownload ? '下载原件' : '需要原件下载权限'"
                  @click="download(version.assetId)"
                >
                  下载原件
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  :disabled="downloading || !canDownload || !version.parseArtifactAssetId"
                  :title="
                    !canDownload
                      ? '需要解析产物下载权限'
                      : version.parseArtifactAssetId
                        ? '下载解析产物'
                        : '当前版本没有解析产物'
                  "
                  @click="download(version.parseArtifactAssetId!)"
                >
                  下载解析产物
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  :disabled="!canRead || version.state !== 'ready'"
                  :title="
                    !canRead
                      ? '需要资料读取权限才能预览'
                      : version.state === 'ready'
                        ? '预览解析片段'
                        : '当前版本尚未就绪'
                  "
                  @click="openPreview(version, $event)"
                >
                  预览解析片段
                </Button>
                <Button
                  v-if="canManage"
                  variant="outline"
                  size="sm"
                  :disabled="busyAction || version.state !== 'ready' || version.active"
                  :title="
                    version.active
                      ? '当前已为有效版本'
                      : version.state !== 'ready'
                        ? '仅已就绪版本可设为当前版本'
                        : '将此版本切换为当前检索版本'
                  "
                  @click="activateVersion(version)"
                >
                  设为当前版本
                </Button>
                <template v-if="canManage && version.state !== 'deleted'">
                  <template v-if="confirmDeleteId === version.id">
                    <Button
                      variant="destructive"
                      size="sm"
                      :disabled="busyAction"
                      @click="removeVersion(version)"
                    >
                      确认删除版本
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      :disabled="busyAction"
                      @click="confirmDeleteId = ''"
                    >
                      取消
                    </Button>
                  </template>
                  <Button
                    v-else
                    variant="ghost"
                    size="sm"
                    class="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    :disabled="busyAction || version.active || versions.items.length <= 1"
                    :title="
                      version.active
                        ? '当前有效版本不可直接删除，请先切换当前版本或删除整份资料'
                        : versions.items.length <= 1
                          ? '仅剩一个版本时不可删除，请删除整份资料'
                          : '删除此历史或失败版本'
                    "
                    @click="confirmDeleteId = version.id"
                  >
                    删除版本
                  </Button>
                </template>
              </div>
              <small
                v-if="!version.parseArtifactAssetId"
                class="block text-xs text-muted-foreground"
              >
                此版本暂无可下载的解析产物。
              </small>
            </div>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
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
import type {
  DownloadTicket,
  SourceDocument,
  SourceVersion,
  SourceVersionList,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import { api } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { saveTicketFile } from '../shared/ticket-download'
import { readSource } from './source-requests'
import SourceChunkPreview from './SourceChunkPreview.vue'

// 一份资料的原件版本：处理结果、原件与解析产物下载、解析片段预览。
// 每份资料各用一个实例（调用方按资料加 key），切换资料时旧实例的在途读取随之作废。
const props = defineProps<{
  source: SourceDocument
  workspaceId: string | null
  canRead: boolean
  canDownload: boolean
  canManage?: boolean
}>()
const emit = defineEmits<{
  close: []
  changed: []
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
  downloadError = ref(''),
  busyAction = ref(false),
  actionError = ref(''),
  notice = ref(''),
  confirmDeleteId = ref('')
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
async function activateVersion(version: SourceVersion) {
  if (busyAction.value || !props.canManage || version.active || version.state !== 'ready') return
  busyAction.value = true
  actionError.value = ''
  notice.value = ''
  confirmDeleteId.value = ''
  try {
    const current = await readSource(props.source.id, props.workspaceId)
    if (!active || !props.canManage) return
    if (!current.etag || current.data.id !== props.source.id)
      throw new Error('资料修订信息不完整，请重新读取。')
    await api.request<SourceDocument>(`/source-documents/${props.source.id}/active-version`, {
      method: 'PUT',
      etag: current.etag,
      body: { versionId: version.id },
      schema: 'SourceDocument',
      ...scope(),
    })
    if (!active) return
    notice.value = `已将第 ${version.version} 版设为当前有效版本。`
    await versions.reload()
    emit('changed')
  } catch (failure) {
    if (!active) return
    actionError.value = failure instanceof Error ? failure.message : '切换有效版本失败'
    emit('failed', failure)
  } finally {
    if (active) busyAction.value = false
  }
}
async function removeVersion(version: SourceVersion) {
  if (
    busyAction.value ||
    !props.canManage ||
    version.active ||
    version.state === 'deleted' ||
    versions.items.length <= 1
  )
    return
  busyAction.value = true
  actionError.value = ''
  notice.value = ''
  try {
    const current = await readSource(props.source.id, props.workspaceId)
    if (!active || !props.canManage) return
    if (!current.etag || current.data.id !== props.source.id)
      throw new Error('资料修订信息不完整，请重新读取。')
    await api.request(`/source-documents/${props.source.id}/versions/${version.id}`, {
      method: 'DELETE',
      etag: current.etag,
      ...scope(),
    })
    if (!active) return
    confirmDeleteId.value = ''
    notice.value = `已删除第 ${version.version} 版。`
    await versions.reload()
    emit('changed')
  } catch (failure) {
    if (!active) return
    actionError.value = failure instanceof Error ? failure.message : '删除原件版本失败'
    emit('failed', failure)
  } finally {
    if (active) busyAction.value = false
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
</script>
