<template>
  <section class="mt-6 space-y-4 border-t border-border pt-5" aria-labelledby="versions-title">
    <header class="flex items-start justify-between gap-4">
      <h3
        id="versions-title"
        ref="heading"
        tabindex="-1"
        class="text-base font-semibold text-foreground focus:outline-none"
      >
        {{ translate('knowledge.detail.versionHeader', { title: source.title }) }}
      </h3>
      <Button variant="outline" size="sm" @click="emit('close')">{{
        translate('knowledge.detail.closeVersions')
      }}</Button>
    </header>
    <p v-if="versions.busy" class="text-sm text-muted-foreground" role="status">
      {{ translate('knowledge.detail.loadingVersions') }}
    </p>
    <Alert v-if="versions.error || downloadError || actionError" tone="error">
      {{ versions.error || downloadError || actionError }}
    </Alert>
    <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
    <EmptyState
      v-if="!versions.busy && !versions.error && !versions.items.length"
      :title="translate('knowledge.detail.noVersions')"
    />
    <div>
      <Button
        variant="outline"
        size="sm"
        :disabled="versions.busy || !canRead"
        @click="versions.reload()"
      >
        {{ translate('knowledge.detail.reloadVersions') }}
      </Button>
    </div>
    <Alert v-if="canRead && !canDownload" tone="info" role="status">
      {{ translate('knowledge.detail.versionDownloadPermission') }}
    </Alert>
    <Table v-if="versions.items.length">
      <TableHeader>
        <TableRow>
          <TableHead class="min-w-[200px]">{{
            translate('knowledge.detail.versionFile')
          }}</TableHead>
          <TableHead class="min-w-[160px]">{{
            translate('knowledge.detail.processingResult')
          }}</TableHead>
          <TableHead class="min-w-[260px]">{{ translate('knowledge.detail.file') }}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="version in versions.items" :key="version.id">
          <TableCell>
            <div class="space-y-0.5">
              <span class="font-medium text-foreground">{{
                translate('knowledge.detail.versionNumber', { version: version.version })
              }}</span>
              <small class="block text-xs text-muted-foreground">{{ version.assetName }}</small>
            </div>
          </TableCell>
          <TableCell>
            <div class="space-y-1">
              <span>
                {{ versionStateNames[version.state]
                }}{{ version.active ? translate('knowledge.detail.activeVersionSuffix') : '' }}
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
                  variant="secondary"
                  size="sm"
                  :disabled="!canRead || version.state !== 'ready'"
                  :title="
                    !canRead
                      ? translate('knowledge.detail.previewReadPermission')
                      : version.state === 'ready'
                        ? translate('knowledge.detail.previewChunks')
                        : translate('knowledge.detail.versionNotReady')
                  "
                  @click="openPreview(version, $event)"
                >
                  {{ translate('knowledge.detail.previewChunks') }}
                </Button>
                <details class="group relative">
                  <summary
                    class="cursor-pointer rounded-md px-3 py-2 text-control text-muted-foreground hover:bg-secondary"
                  >
                    {{ translate('knowledge.detail.versionActions') }}
                  </summary>
                  <div class="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      :disabled="downloading || !canDownload"
                      :title="
                        canDownload
                          ? translate('knowledge.detail.downloadOriginal')
                          : translate('knowledge.detail.originalDownloadPermission')
                      "
                      @click="download(version.assetId)"
                    >
                      {{ translate('knowledge.detail.downloadOriginal') }}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      :disabled="downloading || !canDownload || !version.parseArtifactAssetId"
                      :title="
                        !canDownload
                          ? translate('knowledge.detail.artifactDownloadPermission')
                          : version.parseArtifactAssetId
                            ? translate('knowledge.detail.downloadArtifact')
                            : translate('knowledge.detail.noArtifact')
                      "
                      @click="download(version.parseArtifactAssetId!)"
                    >
                      {{ translate('knowledge.detail.downloadArtifact') }}
                    </Button>

                    <Button
                      v-if="canManage"
                      variant="outline"
                      size="sm"
                      :disabled="busyAction || version.state !== 'ready' || version.active"
                      :title="
                        version.active
                          ? translate('knowledge.detail.alreadyActiveVersion')
                          : version.state !== 'ready'
                            ? translate('knowledge.detail.readyVersionRequired')
                            : translate('knowledge.detail.activateVersionHint')
                      "
                      @click="activateVersion(version)"
                    >
                      {{ translate('knowledge.detail.activateVersion') }}
                    </Button>
                    <template v-if="canManage && version.state !== 'deleted'">
                      <template v-if="confirmDeleteId === version.id">
                        <Button
                          variant="destructive"
                          size="sm"
                          :disabled="busyAction"
                          @click="removeVersion(version)"
                        >
                          {{ translate('knowledge.detail.confirmDeleteVersion') }}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          :disabled="busyAction"
                          @click="confirmDeleteId = ''"
                        >
                          {{ translate('knowledge.detail.cancel') }}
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
                            ? translate('knowledge.detail.activeVersionDeleteBlocked')
                            : versions.items.length <= 1
                              ? translate('knowledge.detail.lastVersionDeleteBlocked')
                              : translate('knowledge.detail.deleteVersionHint')
                        "
                        @click="confirmDeleteId = version.id"
                      >
                        {{ translate('knowledge.detail.deleteVersion') }}
                      </Button>
                    </template>
                  </div>
                </details>
              </div>
              <small
                v-if="!version.parseArtifactAssetId"
                class="block text-xs text-muted-foreground"
              >
                {{ translate('knowledge.detail.noDownloadableArtifact') }}
              </small>
            </div>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
    <LoadMoreButton :disabled="versions.busy || !versions.nextCursor" @click="versions.more()">
      {{ translate('knowledge.detail.moreVersions') }}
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
import { translate } from './messages'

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
  get queued() {
    return translate('knowledge.detail.awaitingProcessing')
  },
  get parsing() {
    return translate('knowledge.detail.parsing')
  },
  get ocr() {
    return translate('knowledge.detail.ocrRunning')
  },
  get indexing() {
    return translate('knowledge.detail.indexing')
  },
  get ready() {
    return translate('knowledge.detail.versionReady')
  },
  get failed() {
    return translate('knowledge.detail.processingFailed')
  },
  get deleted() {
    return translate('knowledge.detail.deleted')
  },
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
    get failureText() {
      return translate('knowledge.detail.originalVersionsFailed')
    },
    async read(cursor) {
      const params = new URLSearchParams({ limit: '20' })
      if (cursor) params.set('cursor', cursor)
      const { data } = await api.request<SourceVersionList>(
        `/source-documents/${props.source.id}/versions?${params}`,
        { ...scope(), schema: 'SourceVersionList' }
      )
      if (data.items.some((version) => version.sourceId !== props.source.id))
        throw new Error(translate('knowledge.detail.versionSourceMismatch'))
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
    saveTicketFile(ticket, translate('knowledge.detail.invalidDownload'))
  } catch (failure) {
    if (!active) return
    downloadError.value =
      failure instanceof Error ? failure.message : translate('knowledge.detail.downloadFailed')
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
      throw new Error(translate('knowledge.detail.sourceRevisionIncomplete'))
    await api.request<SourceDocument>(`/source-documents/${props.source.id}/active-version`, {
      method: 'PUT',
      etag: current.etag,
      body: { versionId: version.id },
      schema: 'SourceDocument',
      ...scope(),
    })
    if (!active) return
    notice.value = translate('knowledge.detail.versionActivated', { version: version.version })
    await versions.reload()
    emit('changed')
  } catch (failure) {
    if (!active) return
    actionError.value =
      failure instanceof Error
        ? failure.message
        : translate('knowledge.detail.activateVersionFailed')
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
      throw new Error(translate('knowledge.detail.sourceRevisionIncomplete'))
    await api.request(`/source-documents/${props.source.id}/versions/${version.id}`, {
      method: 'DELETE',
      etag: current.etag,
      ...scope(),
    })
    if (!active) return
    confirmDeleteId.value = ''
    notice.value = translate('knowledge.detail.versionDeleted', { version: version.version })
    await versions.reload()
    emit('changed')
  } catch (failure) {
    if (!active) return
    actionError.value =
      failure instanceof Error ? failure.message : translate('knowledge.detail.deleteVersionFailed')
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
