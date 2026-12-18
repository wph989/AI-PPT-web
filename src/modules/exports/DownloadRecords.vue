<template>
  <section class="download-records space-y-5" aria-labelledby="download-records-title">
    <PageHeader id="download-records-title" tag="h2" :title="translate('downloads.title')">
      <template #summary>
        <span
          v-if="canRead && !list.busy && !list.error && (list.items.length || list.total === 0)"
          class="text-sm text-muted-foreground tabular-nums"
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
        <Button variant="ghost" size="sm" :disabled="locked" @click="refresh">
          <AppIcon name="refresh" />{{ translate('downloads.refresh') }}
        </Button>
      </template>
    </PageHeader>

    <div class="space-y-4">
      <form
        role="search"
        :aria-label="translate('downloads.searchRecords')"
        class="download-toolbar workspace-toolbar"
        @submit.prevent="search"
      >
        <label class="sr-only" for="download-search">{{
          translate('downloads.searchFileOrDeck')
        }}</label>
        <SearchField
          id="download-search"
          v-model="draft"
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

      <div v-else-if="list.busy" class="space-y-3 py-4">
        <Skeleton class="h-10 w-full" />
        <Skeleton class="h-14 w-full" />
        <Skeleton class="h-14 w-full" />
        <p role="status" class="text-sm text-muted-foreground">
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

        <Table
          v-if="list.items.length"
          class="download-table"
          :label="translate('downloads.fileAndDeck')"
        >
          <TableHeader>
            <TableRow>
              <TableHead class="min-w-[280px]">{{ translate('downloads.fileAndDeck') }}</TableHead>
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
                <div class="flex min-w-0 items-center gap-3">
                  <span
                    class="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-primary"
                    aria-hidden="true"
                  >
                    <Presentation class="size-5" />
                  </span>
                  <div class="min-w-0">
                    <strong
                      class="download-filename line-clamp-2 break-words text-control font-medium text-foreground"
                      :title="row.filename"
                    >
                      {{ row.filename }}
                    </strong>
                    <small
                      class="download-deck-title mt-0.5 line-clamp-2 break-words text-supporting text-muted-foreground leading-snug"
                      :title="row.deckTitle"
                    >
                      {{ row.deckTitle }}
                    </small>
                  </div>
                </div>
              </TableCell>
              <TableCell class="whitespace-nowrap tabular-nums text-muted-foreground">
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
              <TableCell class="whitespace-nowrap tabular-nums text-muted-foreground">
                {{ formatDateTime(row.publishedAt) }}
              </TableCell>
              <TableCell class="whitespace-nowrap tabular-nums text-muted-foreground">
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
                  class="mt-1 block text-supporting text-muted-foreground"
                >
                  {{ translate('downloads.needPermission') }}
                </small>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>

        <EmptyState
          v-else
          title-tag="h2"
          :visual="query ? 'no-match' : 'tray'"
          :title="query ? translate('downloads.noMatch') : translate('downloads.empty')"
        >
          <template #actions>
            <Button v-if="query" variant="outline" @click="clear">{{
              translate('downloads.clearSearch')
            }}</Button>
            <Button v-else variant="outline" @click="emit('back')">{{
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
import PageHeader from '../ui/PageHeader.vue'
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
