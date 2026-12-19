<template>
  <div ref="overview" class="deck-overview space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2.5 min-w-0">
        <slot name="heading" :status="status" :query="query"
          ><h2
            id="library-title"
            class="m-0 text-[15px] font-semibold tracking-[-0.015em] text-foreground"
          >
            {{ translate('decks.all') }}
          </h2></slot
        >
        <span
          v-if="!error && canRead && (items.length || total === 0 || busy)"
          class="rounded-md border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums"
          :class="{ invisible: busy }"
        >
          {{
            translate(total === null ? 'decks.count' : 'decks.total', {
              count: total ?? items.length,
            })
          }}
        </span>
      </div>
    </div>

    <div
      class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-2.5"
    >
      <div class="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]" role="search">
        <form class="deck-search flex-1 min-w-[220px] max-w-sm" @submit.prevent="list.search">
          <label class="sr-only" for="deck-search">{{ translate('decks.search') }}</label>
          <SearchField
            id="deck-search"
            v-model="draft"
            :disabled="!canRead"
            :maxlength="200"
            :submit-label="translate('decks.searchAction')"
            :placeholder="translate('decks.searchPlaceholder')"
            @clear="list.search"
          />
        </form>

        <label class="sr-only" for="deck-status-filter">{{
          translate('decks.filterStatus')
        }}</label>
        <Select
          id="deck-status-filter"
          :model-value="status"
          size="sm"
          class="deck-status-select w-36"
          :options="statusFilterOptions"
          :disabled="!canRead"
          :placeholder="translate('decks.allStatuses')"
          @change="list.selectStatus(String($event ?? ''))"
        />
        <Button
          v-if="status || (query && !draft)"
          variant="ghost"
          size="sm"
          :disabled="!canRead"
          @click="clearFilters"
        >
          {{ translate('decks.clearFilters') }}
        </Button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon-sm"
          :disabled="busy || !canRead"
          :aria-label="translate('decks.refresh')"
          :title="translate('decks.syncLatest')"
          @click="list.refresh"
        >
          <AppIcon name="refresh" />
        </Button>
        <Button
          v-if="canEmptyTrash"
          variant="outline"
          size="sm"
          class="text-destructive border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
          @click="openBatch('purge_all', $event)"
        >
          {{ translate('decks.emptyTrash') }}
        </Button>
        <Button
          variant="outline"
          size="sm"
          :disabled="!canExportRead"
          :title="
            canExportRead ? translate('decks.downloadsHint') : translate('decks.exportPermission')
          "
          data-downloads-trigger
          @click="emit('downloads')"
        >
          <AppIcon name="download" />
          {{ translate('decks.downloads') }}
        </Button>
        <ToggleGroup
          :model-value="layout"
          :label="translate('decks.layout')"
          :items="layoutOptions"
          @update:model-value="changeLayout"
        >
          <template #item="{ item }">
            <AppIcon :name="item.icon === 'list' ? 'list' : 'grid'" />
            <span>{{ item.label }}</span>
          </template>
        </ToggleGroup>
      </div>
    </div>

    <Alert v-if="notice" tone="info" live-role="status">{{ notice }}</Alert>
    <p
      v-if="!canRead"
      role="status"
      class="rounded-xl border border-border bg-secondary px-4 py-3 text-sm text-muted-foreground"
    >
      {{ translate('decks.readDenied') }}
    </p>

    <div v-else-if="busy && !items.length" class="space-y-4">
      <div
        class="grid gap-5 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
      >
        <div
          v-for="n in 6"
          :key="n"
          class="rounded-xl border border-border bg-card overflow-hidden p-3 space-y-2.5"
        >
          <Skeleton class="aspect-video w-full rounded-lg" />
          <Skeleton class="h-4 w-3/4" />
          <Skeleton class="h-3 w-1/3" />
        </div>
      </div>
      <span role="status" class="block text-sm text-muted-foreground">{{
        translate('decks.loading')
      }}</span>
    </div>

    <Alert v-else-if="error" tone="error" live-role="alert">
      {{ error }}
      <template #actions>
        <Button variant="outline" size="sm" @click="list.load">{{
          translate('decks.reload')
        }}</Button>
      </template>
    </Alert>

    <template v-else>
      <p v-if="busy" class="text-xs text-muted-foreground" role="status">
        {{ translate('decks.loading') }}
      </p>

      <div
        v-if="rows.length && selectedIds.length"
        class="deck-selection-bar flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] px-4 py-2 text-supporting transition-colors"
      >
        <div class="flex flex-wrap items-center gap-3">
          <Checkbox
            :model-value="allPageSelected"
            :indeterminate="selectedIds.length > 0 && !allPageSelected"
            :disabled="!rows.length || busy"
            @update:model-value="toggleAllPage"
          >
            {{ translate('decks.selectionCount', { count: selectedIds.length }) }}
          </Checkbox>
          <Button variant="ghost" size="sm" @click="selectedIds = []">
            {{ translate('decks.deselect') }}
          </Button>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Button
            v-if="selectedTrashEligible"
            variant="outline"
            size="sm"
            @click="openBatch('trash', $event)"
          >
            {{ translate('decks.batchTrash') }}
          </Button>
          <Button
            v-if="selectedRestoreEligible"
            variant="outline"
            size="sm"
            @click="openBatch('restore', $event)"
          >
            {{ translate('decks.batchRestore') }}
          </Button>
          <Button
            v-if="selectedPurgeEligible"
            variant="destructive"
            size="sm"
            @click="openBatch('purge_selected', $event)"
          >
            {{ translate('decks.batchPurge') }}
          </Button>
        </div>
      </div>

      <Alert
        v-if="pendingPurges.length"
        tone="warning"
        live-role="status"
        :aria-label="translate('decks.pendingPurges')"
      >
        <p class="mb-2">{{ translate('decks.pendingPurgesHint') }}</p>
        <div class="flex flex-wrap gap-2">
          <Button
            v-for="pendingDeck in pendingPurges"
            :key="pendingDeck.id"
            variant="outline"
            size="sm"
            :disabled="!actions.canLifecycle(pendingDeck, 'purge')"
            :title="
              actions.canLifecycle(pendingDeck, 'purge')
                ? undefined
                : translate('decks.purgePermission')
            "
            @click="actions.openLifecycle(pendingDeck, 'purge', target($event))"
          >
            {{ translate('decks.verifyPurge') }} · {{ pendingDeck.title }}
          </Button>
        </div>
      </Alert>

      <div
        v-if="rows.length && renderedLayout === 'cards'"
        class="deck-grid saas-stagger-grid grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-5"
        :class="{ 'opacity-65 transition-opacity': busy }"
        :aria-busy="busy"
      >
        <Card
          v-for="row in rows"
          :key="row.deck.id"
          :data-deck-id="row.deck.id"
          :data-motion-id="row.deck.id"
          :data-status="row.deck.status"
          class="resource-card deck-card spring-lift group flex flex-col overflow-hidden rounded-xl border border-border/90 bg-card transition-[border-color,box-shadow] duration-[var(--motion-standard)] ease-[var(--ease-apple)] hover:border-[var(--outline-hover-border)] hover:shadow-[var(--shadow-raised)] focus-within:border-[var(--accent-teal)]"
        >
          <div
            class="recent-cover relative aspect-video w-full overflow-hidden border-b border-border/80 bg-[var(--editor-stage)]"
          >
            <DeckCover
              :deck-id="row.deck.id"
              :title="row.deck.title"
              :updated-at="row.deck.updatedAt"
            />
            <div
              :class="[
                'deck-cover-select absolute top-2 left-2 z-10 rounded-md bg-background/90 px-1.5 py-1 shadow-xs backdrop-blur-sm transition-opacity duration-[var(--motion-fast)]',
                !selectedIds.includes(row.deck.id) &&
                  !selectedIds.length &&
                  'deck-cover-select-idle',
              ]"
              @click.stop
            >
              <Checkbox
                :model-value="selectedIds.includes(row.deck.id)"
                @update:model-value="toggleDeckSelection(row.deck.id, $event)"
              >
                <span class="sr-only">{{
                  translate('decks.selectName', { title: row.deck.title })
                }}</span>
              </Checkbox>
            </div>
            <button
              v-if="row.deck.status !== 'trashed'"
              type="button"
              class="cover-open absolute inset-0 w-full h-full bg-transparent border-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-ring"
              :aria-label="translate('decks.openName', { title: row.deck.title })"
              :title="row.openBlocked || undefined"
              :disabled="!!row.openBlocked"
              @click="emit('open', row.deck.id)"
            />
          </div>

          <div class="resource-card-body flex flex-1 flex-col p-3.5">
            <div class="flex items-start justify-between gap-2">
              <h3 class="min-w-0 flex-1 m-0 pt-0.5">
                <DeckTitle :row="row" multiline @open="emit('open', row.deck.id)" />
              </h3>
              <DropdownMenu
                :data-deck-id="row.deck.id"
                :label="translate('decks.actionsName', { title: row.deck.title })"
                :items="row.menu"
                @select="(key, trigger) => actions.selectMenu(row.deck, key, trigger)"
              />
            </div>

            <div
              class="mt-2.5 pt-2.5 border-t border-border/75 flex flex-wrap items-center gap-2 text-supporting text-muted-foreground"
            >
              <Badge
                class="deck-status"
                :data-status="row.deck.status"
                :tone="deckStatusTone(row.deck.status)"
              >
                {{ deckStatusLabels[row.deck.status] }}
              </Badge>
              <span class="tabular-nums">{{ formatDate(row.deck.updatedAt) }}</span>
              <Badge v-if="row.deck.favorite" tone="warning" effect="soft">{{
                translate('decks.favorited')
              }}</Badge>
            </div>

            <div
              v-if="row.deck.status === 'trashed'"
              class="mt-auto pt-3 flex flex-wrap items-center gap-2"
            >
              <DeckRowActions
                :row="row"
                :can-export="canExportRead"
                @open="emit('open', row.deck.id)"
                @exports="actions.openExports(row.deck, $event)"
                @restore="actions.openLifecycle(row.deck, 'restore', $event)"
              />
            </div>

            <template v-if="row.deck.status === 'trashed'">
              <p v-if="!row.canRestore" class="mt-2 text-xs text-muted-foreground">
                {{ translate('decks.restoreDenied') }}
              </p>
              <p
                v-if="row.deck.purgeAfter"
                class="mt-1.5 text-xs text-muted-foreground tabular-nums"
              >
                {{ translate('decks.purgeAt', { date: formatDateTime(row.deck.purgeAfter) }) }}
              </p>
            </template>
            <p
              v-else-if="row.deck.status === 'needs_attention'"
              class="mt-2 text-xs text-[var(--status-warning-fg)]"
            >
              {{ translate('decks.attentionHint') }}
            </p>
          </div>
        </Card>
      </div>

      <div v-else-if="rows.length" class="data-table-frame">
        <Table
          class="resource-table deck-table data-table rounded-none border-0"
          :class="{ 'opacity-65 transition-opacity': busy }"
          :aria-busy="busy"
        >
          <TableHeader>
            <TableRow>
              <TableHead class="w-10">
                <Checkbox
                  :model-value="allPageSelected"
                  :indeterminate="selectedIds.length > 0 && !allPageSelected"
                  @update:model-value="toggleAllPage"
                >
                  <span class="sr-only">{{ translate('decks.selectAllPage') }}</span>
                </Checkbox>
              </TableHead>
              <TableHead class="min-w-[260px]">{{ translate('decks.presentation') }}</TableHead>
              <TableHead class="w-28">{{ translate('decks.status') }}</TableHead>
              <TableHead class="w-44">{{ translate('decks.updatedAt') }}</TableHead>
              <TableHead class="w-64 text-right">{{ translate('decks.actions') }}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow
              v-for="row in rows"
              :key="row.deck.id"
              :data-deck-id="row.deck.id"
              :data-motion-id="row.deck.id"
              class="deck-table-row"
            >
              <TableCell class="w-10">
                <Checkbox
                  :model-value="selectedIds.includes(row.deck.id)"
                  @update:model-value="toggleDeckSelection(row.deck.id, $event)"
                >
                  <span class="sr-only">{{
                    translate('decks.selectName', { title: row.deck.title })
                  }}</span>
                </Checkbox>
              </TableCell>
              <TableCell>
                <div class="flex items-center gap-2.5 min-w-0">
                  <DeckTitle :row="row" @open="emit('open', row.deck.id)" />
                  <Badge v-if="row.deck.favorite" tone="warning" effect="soft">{{
                    translate('decks.favorited')
                  }}</Badge>
                </div>
                <p
                  v-if="row.deck.status === 'trashed' && row.deck.purgeAfter"
                  class="mt-1 text-xs text-muted-foreground tabular-nums"
                >
                  {{ translate('decks.purgeAt', { date: formatDateTime(row.deck.purgeAfter) }) }}
                </p>
                <p
                  v-else-if="row.deck.status === 'needs_attention'"
                  class="mt-1 text-xs text-[var(--status-warning-fg)]"
                >
                  {{ translate('decks.attentionHint') }}
                </p>
              </TableCell>
              <TableCell class="whitespace-nowrap">
                <Badge :data-status="row.deck.status" :tone="deckStatusTone(row.deck.status)">
                  {{ deckStatusLabels[row.deck.status] }}
                </Badge>
              </TableCell>
              <TableCell class="whitespace-nowrap text-muted-foreground tabular-nums">
                {{ formatDateTime(row.deck.updatedAt) }}
              </TableCell>
              <TableCell class="whitespace-nowrap text-right">
                <div class="inline-flex items-center justify-end gap-1.5">
                  <DeckRowActions
                    :row="row"
                    :can-export="canExportRead"
                    link
                    @open="emit('open', row.deck.id)"
                    @exports="actions.openExports(row.deck, $event)"
                    @restore="actions.openLifecycle(row.deck, 'restore', $event)"
                  />
                  <DropdownMenu
                    :data-deck-id="row.deck.id"
                    :label="translate('decks.actionsName', { title: row.deck.title })"
                    :items="row.menu"
                    @select="(key, trigger) => actions.selectMenu(row.deck, key, trigger)"
                  />
                  <span
                    v-if="row.deck.status === 'trashed' && !row.canRestore"
                    class="text-xs text-muted-foreground"
                  >
                    {{ translate('decks.noRestorePermission') }}
                  </span>
                </div>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>

      <EmptyState
        v-else
        class="catalog-empty"
        role="status"
        :visual="query || status ? 'no-match' : 'tray'"
        :description="
          query || status
            ? undefined
            : translate(
                session.me?.personalActions.includes('deck.create')
                  ? 'decks.getStarted'
                  : 'decks.emptyReadOnly'
              )
        "
        :title="
          query
            ? translate('decks.noMatch')
            : status
              ? translate('decks.emptyStatus', { status: deckStatusLabels[status] })
              : translate('decks.empty')
        "
      >
        <template v-if="query || status" #actions>
          <Button variant="outline" @click="clearFilters">{{ translate('decks.showAll') }}</Button>
        </template>
      </EmptyState>
    </template>

    <!-- 翻页时结果会清空，保留分页组件才能在新结果就绪后恢复键盘焦点。 -->
    <CursorPager
      v-if="canRead && !error"
      id="deck-page-size"
      :page="page"
      :count="items.length"
      :total="total"
      :selected-count="selectedIds.length"
      :size="limit"
      :has-next="!!nextCursor"
      :disabled="busy"
      @first="list.first"
      @previous="list.previous"
      @next="list.next"
      @size="resize"
    />

    <ExportHistory
      v-if="exporting"
      :key="exporting.deck.id"
      :deck="exporting.deck"
      :trigger="exporting.trigger"
      @save-version="openExportEditor"
      @close="exporting = null"
    />
    <DeckMetadataDialog
      v-if="metadata"
      :key="metadata.deck.id + metadata.action"
      :deck="metadata.deck"
      :action="metadata.action"
      :trigger="metadata.trigger"
      @close="metadata = null"
      @changed="metadataChanged"
    />
    <DeckLifecycleDialog
      v-if="lifecycle"
      :key="lifecycle.deck.id + lifecycle.action"
      :deck="lifecycle.deck"
      :action="lifecycle.action"
      :trigger="lifecycle.trigger"
      @close="actions.closeLifecycle"
      @changed="lifecycleChanged"
    />
    <DeckBatchConfirmDialog
      v-if="batchDialog"
      :key="batchDialog.mode"
      :mode="batchDialog.mode"
      :decks="batchDialog.decks"
      :trigger="batchDialog.trigger"
      @close="closeBatch"
      @completed="batchCompleted"
    />
  </div>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, defineAsyncComponent, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import type { Deck } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge, { type BadgeTone } from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import DropdownMenu from '@/components/ui/DropdownMenu.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import SearchField from '@/components/ui/SearchField.vue'
import Select from '@/components/ui/Select.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import ToggleGroup from '@/components/ui/ToggleGroup.vue'
import ExportHistory from '../exports/ExportHistory.vue'
import { useSession } from '../identity/session'
import { formatDate, formatDateTime } from '../shared/format'
import AppIcon from '../ui/AppIcon.vue'
import { useResourceLayout } from '../ui/view-transition'
import CursorPager from '../ui/CursorPager.vue'
import DeckBatchConfirmDialog, { type DeckBatchMode } from './DeckBatchConfirmDialog.vue'
import DeckLifecycleDialog from './DeckLifecycleDialog.vue'
import DeckMetadataDialog from './DeckMetadataDialog.vue'
import DeckRowActions from './DeckRowActions.vue'
import DeckTitle from './DeckTitle.vue'
import { useDeckActions } from './use-deck-actions'
import { deckStatusLabels, useDeckList } from './use-deck-list'

const emit = defineEmits<{
  downloads: []
  open: [deckId: string, saveVersion?: boolean]
  filterContext: [active: boolean]
}>()

const DeckCover = defineAsyncComponent(() => import('./DeckCover.vue'))

const statusFilterOptions = computed(() => [
  {
    get label() {
      return translate('decks.allStatuses')
    },
    value: '',
  },
  ...(Object.entries(deckStatusLabels) as [Deck['status'], string][]).map(([value, label]) => ({
    label,
    value,
  })),
])

const layoutOptions = [
  {
    value: 'cards',
    get label() {
      return translate('decks.cards')
    },
    icon: 'grid',
  },
  {
    value: 'list',
    get label() {
      return translate('decks.list')
    },
    icon: 'list',
  },
]

const list = useDeckList()
const {
  canRead,
  items,
  pendingPurges,
  busy,
  error,
  draft,
  query,
  status,
  limit,
  total,
  nextCursor,
  page,
} = list
// 同一轮筛选中尊重用户手动展开的创作区，继续查找时保留输入位置。
watch(
  () => Boolean(query.value || status.value),
  (active) => emit('filterContext', active),
  { immediate: true }
)
const actions = useDeckActions({
  ownerId: list.ownerId,
  canRead,
  items,
})
const { rows, canExportRead, metadata, lifecycle, exporting } = actions

const session = useSession()
const overview = ref<HTMLElement>(),
  notice = ref(''),
  selectedIds = ref<string[]>([])
const { layout, renderedLayout, changeLayout } = useResourceLayout('cards', overview)
const batchDialog = shallowRef<{
  mode: DeckBatchMode
  decks: Deck[]
  trigger: HTMLElement | null
} | null>(null)
const target = (event: Event) => event.currentTarget as HTMLElement

const selectedDecks = computed(() =>
  items.value.filter((deck) => selectedIds.value.includes(deck.id))
)
const allPageSelected = computed(
  () => !!rows.value.length && rows.value.every((row) => selectedIds.value.includes(row.deck.id))
)
const selectedTrashEligible = computed(() =>
  selectedDecks.value.some(
    (deck) => deck.status !== 'trashed' && actions.canLifecycle(deck, 'trash')
  )
)
const selectedRestoreEligible = computed(() =>
  selectedDecks.value.some(
    (deck) => deck.status === 'trashed' && actions.canLifecycle(deck, 'restore')
  )
)
const selectedPurgeEligible = computed(() =>
  selectedDecks.value.some(
    (deck) => deck.status === 'trashed' && actions.canLifecycle(deck, 'purge')
  )
)
// 清空操作针对整个回收站，不能让它出现在关键词或勾选范围内。
const canEmptyTrash = computed(
  () =>
    canRead.value &&
    !!session.me?.personalActions.includes('deck.delete') &&
    status.value === 'trashed' &&
    !busy.value &&
    !query.value &&
    !draft.value.trim() &&
    !selectedIds.value.length &&
    items.value.some((deck) => deck.status === 'trashed')
)
function clearFilters() {
  list.clearFilters()
  overview.value?.querySelector<HTMLInputElement>('#deck-search')?.focus()
}
function toggleAllPage(checked: unknown) {
  selectedIds.value = checked === true ? rows.value.map((row) => row.deck.id) : []
}
function toggleDeckSelection(deckId: string, checked: unknown) {
  const exists = selectedIds.value.includes(deckId)
  if (checked === true && !exists) selectedIds.value = [...selectedIds.value, deckId]
  else if (checked !== true && exists)
    selectedIds.value = selectedIds.value.filter((id) => id !== deckId)
}
function openBatch(mode: DeckBatchMode, event: Event) {
  batchDialog.value = {
    mode,
    decks: mode === 'purge_all' ? [] : selectedDecks.value,
    trigger: event.currentTarget as HTMLElement,
  }
}
function closeBatch() {
  batchDialog.value = null
}
async function batchCompleted(summary: string) {
  batchDialog.value = null
  selectedIds.value = []
  await list.refresh()
  notice.value = summary
}
watch(items, (nextItems) => {
  const visibleIds = new Set(nextItems.map((item) => item.id))
  selectedIds.value = selectedIds.value.filter((id) => visibleIds.has(id))
})

function resize(value: number) {
  limit.value = value
  void list.refresh()
}
watch(busy, (reading) => {
  if (reading) notice.value = ''
})
watch(canRead, (allowed) => {
  if (!allowed) {
    notice.value = ''
    batchDialog.value = null
  }
})

async function focusDeck(deckId: string | undefined) {
  await nextTick()
  const focused = document.activeElement
  if (focused && focused !== document.body && focused.isConnected) return
  const root = overview.value
  const menu = deckId
    ? root?.querySelector<HTMLElement>(`[data-deck-id="${CSS.escape(deckId)}"] .row-menu-trigger`)
    : null
  ;(menu ?? root?.querySelector<HTMLElement>('#deck-search, .recent-heading button'))?.focus()
}
async function metadataChanged(deck: Deck, message: string) {
  await list.update(deck)
  notice.value = message
  await focusDeck(deck.id)
}
async function lifecycleChanged(message: string) {
  const opened = lifecycle.value
  await (opened?.action === 'copy' ? list.refresh() : list.load())
  notice.value = message
  await focusDeck(opened?.deck.id)
}
function openExportEditor() {
  if (exporting.value) emit('open', exporting.value.deck.id, true)
  exporting.value = null
}

onMounted(async () => {
  const returning = await list.start()
  if (!returning) return
  await nextTick()
  window.scrollTo({ top: Math.max(0, Number(returning.scrollTop) || 0) })
  if (returning.focusDownloads)
    overview.value
      ?.querySelector<HTMLElement>('[data-downloads-trigger]')
      ?.focus({ preventScroll: true })
  if (typeof returning.focusDeckId === 'string') {
    const deckId = returning.focusDeckId
    const deckNode = [
      ...(overview.value?.querySelectorAll<HTMLElement>('[data-deck-id]') ?? []),
    ].find((node) => node.dataset.deckId === deckId)
    deckNode
      ?.querySelector<HTMLElement>('button.cover-open, button:not([role="checkbox"])')
      ?.focus({ preventScroll: true })
  }
})

const statusTones: Record<string, BadgeTone> = {
  generating: 'brand',
  completed: 'success',
  archived: 'neutral',
  trashed: 'warning',
}
const deckStatusTone = (value: string): BadgeTone => statusTones[value] ?? 'neutral'
</script>
<style scoped>
/* 仅在支持悬停的设备隐去未选中封面复选框，悬停、键盘聚焦或批量多选态时显现。 */
@media (hover: hover) {
  .deck-cover-select-idle {
    opacity: 0;
  }
  .deck-card:hover .deck-cover-select-idle,
  .deck-card:focus-within .deck-cover-select-idle,
  .deck-cover-select-idle:focus-within {
    opacity: 1;
  }
}
</style>
