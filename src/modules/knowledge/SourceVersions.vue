<template>
  <section class="space-y-4" aria-labelledby="versions-title">
    <header class="flex items-center justify-between gap-3">
      <h3
        id="versions-title"
        ref="heading"
        tabindex="-1"
        class="text-[14px] font-semibold text-foreground focus:outline-none"
      >
        {{ translate('knowledge.detail.versionHeader', { title: source.title }) }}
      </h3>
      <Button
        variant="outline"
        size="sm"
        :disabled="versions.busy || !canRead"
        @click="versions.load()"
      >
        <RefreshCw :class="['size-3.5', versions.busy ? 'animate-spin' : '']" aria-hidden="true" />
        {{ translate('knowledge.detail.reloadVersions') }}
      </Button>
    </header>

    <Alert v-if="versions.error || downloadError || actionError" tone="error" class="my-0">
      {{ versions.error || downloadError || actionError }}
    </Alert>
    <p v-if="notice" class="text-[13px] text-muted-foreground" role="status">{{ notice }}</p>

    <div class="data-table-frame">
      <table v-if="versions.items.length" class="data-table">
        <thead>
          <tr>
            <th class="w-[36%]">{{ translate('knowledge.detail.versionFile') }}</th>
            <th class="w-[32%]">{{ translate('knowledge.detail.processingResult') }}</th>
            <th class="w-[156px] text-right">{{ translate('操作') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="version in versions.items"
            :key="version.id"
            :data-selected="previewVersion?.id === version.id || undefined"
          >
            <td class="max-w-0">
              <div class="flex items-center gap-2 min-w-0">
                <strong class="font-medium text-foreground">
                  {{ translate('knowledge.detail.versionNumber', { version: version.version }) }}
                </strong>
                <span class="truncate text-[12px] text-muted-foreground" :title="version.assetName">
                  {{ version.assetName }}
                </span>
              </div>
            </td>
            <td class="whitespace-nowrap">
              <div class="inline-flex items-center gap-1.5">
                <Badge
                  :tone="
                    version.state === 'ready'
                      ? 'success'
                      : version.state === 'failed'
                        ? 'danger'
                        : 'neutral'
                  "
                >
                  {{ versionStateNames[version.state] }}
                </Badge>
                <Badge v-if="version.active" tone="brand">{{ translate('当前生效') }}</Badge>
                <span v-if="version.failure" class="text-xs text-destructive">
                  {{ version.failure.code }}
                </span>
              </div>
            </td>
            <td class="whitespace-nowrap text-right">
              <div class="inline-flex items-center justify-end gap-1">
                <template v-if="confirmDeleteId === version.id">
                  <Button
                    variant="destructive"
                    size="sm"
                    class="h-7 px-2 text-[12px]"
                    :disabled="busyAction"
                    @click="removeVersion(version)"
                  >
                    {{ translate('knowledge.detail.confirmDeleteVersion') }}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    class="h-7 px-2 text-[12px]"
                    :disabled="busyAction"
                    @click="confirmDeleteId = ''"
                  >
                    {{ translate('knowledge.detail.cancel') }}
                  </Button>
                </template>
                <template v-else>
                  <Button
                    variant="outline"
                    size="sm"
                    class="h-7 px-2.5 text-[12px]"
                    :disabled="!canRead || version.state !== 'ready'"
                    @click="openPreview(version, $event)"
                  >
                    {{ translate('knowledge.detail.previewChunks') }}
                  </Button>
                  <RowActionMenu
                    :label="`v${version.version} ${translate('knowledge.detail.versionActions')}`"
                    :items="versionMenuItems(version)"
                    @select="(key) => onVersionMenuSelect(version, key)"
                  />
                </template>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <EmptyState
        v-else-if="!versions.busy"
        :title="translate('knowledge.detail.noVersions')"
        class="border-0 py-8"
      />
    </div>

    <CursorPager
      v-if="versions.items.length || versions.pageIndex > 0"
      id="sourceversions-page-size"
      :page="versions.pageIndex + 1"
      :count="versions.items.length"
      :size="versions.limit"
      :has-next="!!versions.nextCursor"
      :disabled="versions.busy"
      @size="resizeVersions"
      @first="versions.first()"
      @previous="versions.previous()"
      @next="versions.next()"
    />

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
import { nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { RefreshCw } from '@lucide/vue'
import type {
  DownloadTicket,
  SourceDocument,
  SourceVersion,
  SourceVersionList,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { api } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'
import { saveTicketFile } from '../shared/ticket-download'
import CursorPager from '../ui/CursorPager.vue'
import RowActionMenu, { type RowActionItem } from '../ui/RowActionMenu.vue'
import { translate } from './messages'
import { readSource } from './source-requests'
import SourceChunkPreview from './SourceChunkPreview.vue'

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
  failed: [failure: unknown]
}>()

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

const heading = ref<HTMLElement>()
const previewVersion = ref<SourceVersion | null>(null)
const downloading = ref(false)
const downloadError = ref('')
const busyAction = ref(false)
const actionError = ref('')
const notice = ref('')
const confirmDeleteId = ref('')
let active = true
let previewTrigger: HTMLElement | null = null
let autoPreviewed = false

const scope = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})

const versions = reactive(
  useCursorList<SourceVersion>({
    canRead: () => props.canRead,
    get failureText() {
      return translate('knowledge.detail.originalVersionsFailed')
    },
    async read(cursor, limit) {
      const params = new URLSearchParams({ limit: String(limit) })
      if (cursor) params.set('cursor', cursor)
      try {
        const { data } = await api.request<SourceVersionList>(
          `/source-documents/${props.source.id}/versions?${params}`,
          { ...scope(), schema: 'SourceVersionList' }
        )
        if (data.items.some((version) => version.sourceId !== props.source.id))
          throw new Error(translate('knowledge.detail.versionSourceMismatch'))
        return data
      } catch (failure) {
        emit('failed', failure)
        throw failure
      }
    },
  })
)

watch(
  () => versions.items,
  (list) => {
    if (!autoPreviewed && list.length) {
      const readyActive =
        list.find((v) => v.active && v.state === 'ready') ?? list.find((v) => v.state === 'ready')
      if (readyActive) {
        previewVersion.value = readyActive
        autoPreviewed = true
      }
    }
  }
)

function resizeVersions(value: number) {
  versions.limit = value
  versions.resetPage()
}

function versionMenuItems(version: SourceVersion): RowActionItem[] {
  const items: RowActionItem[] = [
    {
      key: 'downloadOriginal',
      label: translate('knowledge.detail.downloadOriginal'),
      disabled: downloading.value || !props.canDownload,
    },
    {
      key: 'downloadArtifact',
      label: translate('knowledge.detail.downloadArtifact'),
      disabled: downloading.value || !props.canDownload || !version.parseArtifactAssetId,
    },
  ]
  if (props.canManage) {
    items.push({
      key: 'activate',
      label: translate('knowledge.detail.activateVersion'),
      disabled: busyAction.value || version.state !== 'ready' || version.active,
    })
    if (version.state !== 'deleted') {
      items.push({
        key: 'delete',
        label: translate('knowledge.detail.deleteVersion'),
        danger: true,
        separatorBefore: true,
        disabled: busyAction.value || version.active || versions.items.length <= 1,
      })
    }
  }
  return items
}

function onVersionMenuSelect(version: SourceVersion, key: string) {
  if (key === 'downloadOriginal') void download(version.assetId)
  else if (key === 'downloadArtifact' && version.parseArtifactAssetId)
    void download(version.parseArtifactAssetId)
  else if (key === 'activate') void activateVersion(version)
  else if (key === 'delete') confirmDeleteId.value = version.id
}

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
    await versions.load()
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
    await versions.load()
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
  void versions.load()
})
onBeforeUnmount(() => {
  active = false
})
</script>
