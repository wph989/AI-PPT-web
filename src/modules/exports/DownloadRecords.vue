<template>
  <section
    class="download-records flex flex-1 flex-col min-h-0 bg-background"
    aria-labelledby="download-records-title"
  >
    <WorkspaceTopbar id="download-records-title" :title="translate('downloads.title')">
      <template #badge>
        <span
          v-if="canRead && !list.busy && !list.error && (list.items.length || list.total === 0)"
          class="rounded-md border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums"
          aria-live="polite"
        >
          {{
            list.total === null
              ? translate('exports.filesOnPage', { count: list.items.length })
              : translate('exports.filesTotal', { count: list.total })
          }}
        </span>
      </template>
      <template #actions>
        <Button variant="outline" size="sm" :disabled="locked" @click="refresh">
          <AppIcon name="refresh" />{{ translate('downloads.refresh') }}
        </Button>
      </template>
    </WorkspaceTopbar>

    <div class="workspace-frame py-5 flex-1 space-y-4">
      <form
        role="search"
        :aria-label="translate('downloads.searchRecords')"
        class="download-toolbar flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2.5"
        @submit.prevent="search"
      >
        <label class="sr-only" for="download-search">{{
          translate('downloads.searchFileOrDeck')
        }}</label>
        <SearchField
          id="download-search"
          v-model="draft"
          class="min-w-[240px] flex-1"
          :disabled="!canRead"
          :readonly="list.busy"
          :maxlength="200"
          :clear-label="translate('downloads.clearSearch')"
          :placeholder="translate('downloads.searchPlaceholder')"
          :submit-label="translate('downloads.search')"
          @clear="clear"
        />
        <Button v-if="!draft && query" variant="ghost" size="sm" :disabled="locked" @click="clear">
          {{ translate('downloads.clearSearch') }}
        </Button>
      </form>

      <Alert v-if="!canRead" tone="info" live-role="status">
        {{ translate('downloads.readDenied') }}
      </Alert>

      <div v-else-if="list.busy" class="space-y-2.5 py-2">
        <Skeleton class="h-9 w-full" />
        <Skeleton class="h-12 w-full" />
        <Skeleton class="h-12 w-full" />
        <p role="status" class="text-xs text-muted-foreground">
          {{ translate('downloads.loading') }}
        </p>
      </div>

      <Alert v-else-if="list.error" tone="error" live-role="alert">
        <span>{{ list.error }}</span>
        <template #actions>
          <Button variant="outline" size="sm" @click="expired ? refresh() : list.load()">
            {{ expired ? translate('downloads.reloadFirstPage') : translate('downloads.reload') }}
          </Button>
        </template>
      </Alert>

      <template v-else>
        <Alert v-if="downloadError" tone="error">{{ downloadError }}</Alert>
        <Alert v-if="notice" tone="success" live-role="status">{{ notice }}</Alert>

        <div v-if="list.items.length" class="data-table-frame">
          <Table
            class="download-table data-table rounded-none border-0"
            :label="translate('downloads.fileAndDeck')"
          >
            <TableHeader>
              <TableRow>
                <TableHead class="min-w-[280px]">{{
                  translate('downloads.fileAndDeck')
                }}</TableHead>
                <TableHead class="w-24">{{ translate('downloads.contents') }}</TableHead>
                <TableHead class="w-28">{{ translate('downloads.version') }}</TableHead>
                <TableHead class="w-44">{{ translate('downloads.publishedAt') }}</TableHead>
                <TableHead class="w-24">{{ translate('downloads.size') }}</TableHead>
                <TableHead class="w-36 text-right">{{ translate('downloads.actions') }}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="row in list.items" :key="row.id">
                <TableCell class="max-w-[440px]">
                  <div class="flex min-w-0 items-center gap-2.5">
                    <span
                      class="grid size-8 shrink-0 place-items-center rounded-md border border-border bg-secondary text-foreground"
                      aria-hidden="true"
                    >
                      <Presentation class="size-4" />
                    </span>
                    <div class="min-w-0">
                      <strong
                        class="download-filename block truncate text-[13px] font-semibold text-foreground"
                        :title="row.filename"
                      >
                        {{ row.filename }}
                      </strong>
                      <small
                        class="download-deck-title block truncate text-xs text-muted-foreground"
                        :title="row.deckTitle"
                      >
                        {{ row.deckTitle }}
                      </small>
                    </div>
                  </div>
                </TableCell>
                <TableCell class="whitespace-nowrap tabular-nums text-xs text-muted-foreground">
                  {{ translate('downloads.pageCount', { count: row.pageCount }) }}
                </TableCell>
                <TableCell class="whitespace-nowrap">
                  <Badge :tone="row.isHistorical ? 'warning' : 'success'" effect="soft">
                    {{
                      row.isHistorical
                        ? translate('downloads.historical')
                        : translate('downloads.current')
                    }}
                  </Badge>
                </TableCell>
                <TableCell class="whitespace-nowrap tabular-nums text-xs text-muted-foreground">
                  {{ formatDateTime(row.publishedAt) }}
                </TableCell>
                <TableCell class="whitespace-nowrap tabular-nums text-xs text-muted-foreground">
                  {{ formatSize(row.sizeBytes) }}
                </TableCell>
                <TableCell class="whitespace-nowrap text-right">
                  <Button
                    variant="outline"
                    size="sm"
                    :disabled="!row.downloadEligible || !!downloading"
                    :title="
                      !row.downloadEligible ? translate('downloads.needScopePermission') : undefined
                    "
                    :aria-label="translate('downloads.downloadFile', { filename: row.filename })"
                    :data-export-id="row.id"
                    @click="download(row)"
                  >
                    <AppIcon name="download" />
                    {{
                      downloading === row.id
                        ? translate('downloads.gettingLink')
                        : translate('downloads.downloadPptx')
                    }}
                  </Button>
                  <small
                    v-if="!row.downloadEligible"
                    class="mt-0.5 block text-[11px] text-muted-foreground"
                  >
                    {{ translate('downloads.needPermission') }}
                  </small>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>

        <EmptyState
          v-else
          title-tag="h2"
          :visual="query ? 'no-match' : 'tray'"
          :title="query ? translate('downloads.noMatch') : translate('downloads.empty')"
        >
          <template #actions>
            <Button v-if="query" variant="outline" size="sm" @click="clear">{{
              translate('downloads.clearSearch')
            }}</Button>
            <Button v-else variant="outline" size="sm" @click="emit('back')">{{
              translate('downloads.viewDecks')
            }}</Button>
          </template>
        </EmptyState>

        <CursorPager
          id="download-page-size"
          v-model:size="list.limit"
          :page="list.pageIndex + 1"
          :count="list.items.length"
          :total="list.total"
          :has-next="!!list.nextCursor"
          :disabled="list.busy"
          @first="list.first"
          @previous="list.previous"
          @next="list.next"
          @size="refresh"
        />
      </template>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { ExportDownloadItem, ExportDownloadList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import { Presentation } from '@lucide/vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import SearchField from '@/components/ui/SearchField.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'
import { formatDateTime, formatSize } from '../shared/format'
import AppIcon from '../ui/AppIcon.vue'
import CursorPager from '../ui/CursorPager.vue'
import WorkspaceTopbar from '../ui/WorkspaceTopbar.vue'
import { downloadExport } from './export-download'
import { useLocale } from './messages'

/** 下载记录：跨文稿查找已发布的 PPTX 并下载。搜索词和每页条数记在地址里，刷新页面后还在。 */
const emit = defineEmits<{ back: [] }>()
const { translate } = useLocale()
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
const expired = ref(false)
const downloading = ref(''),
  downloadError = ref(''),
  notice = ref('')
let active = true,
  downloadTurn = 0

function dropDownload() {
  downloadTurn++
  downloading.value = ''
  downloadError.value = ''
  notice.value = ''
}
const list = reactive(
  useCursorList<ExportDownloadItem>({
    canRead: () => canRead.value,
    get failureText() {
      return translate('downloads.readFailed')
    },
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
  document.getElementById('download-search')?.focus()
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
    if (started) notice.value = translate('downloads.downloadStarted', { filename: item.filename })
  } catch (failure) {
    if (current())
      downloadError.value =
        failure instanceof Error ? failure.message : translate('downloads.downloadFailed')
  } finally {
    if (current()) downloading.value = ''
  }
}

watch(
  () => JSON.stringify([session.me?.user.id, session.me?.personalActions, session.workspaces]),
  () => {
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
