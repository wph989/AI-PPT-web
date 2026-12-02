<template>
  <div ref="overview" class="deck-overview space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="flex items-baseline gap-2.5 min-w-0">
        <slot name="heading"
          ><h2 id="library-title" class="text-lg font-semibold">全部文稿</h2></slot
        >
        <span v-if="!busy && !error && canRead" class="text-xs text-muted-foreground tabular-nums">
          {{ total === null ? `${items.length} 份` : `共 ${total} 份` }}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <form class="deck-search flex items-center gap-1.5" @submit.prevent="list.search">
          <label class="sr-only" for="deck-search">搜索文稿</label>
          <Input
            id="deck-search"
            v-model="draft"
            size="sm"
            class="w-48 sm:w-56"
            :disabled="!canRead"
            clearable
            :maxlength="200"
            placeholder="搜索文稿标题"
            @clear="list.search"
          >
            <template #prefix><AppIcon name="search" /></template>
          </Input>
          <Button type="submit" variant="outline" size="sm" :disabled="!canRead">搜索</Button>
        </form>

        <div class="flex flex-wrap items-center gap-1.5">
          <label class="sr-only" for="deck-status-filter">按状态筛选文稿</label>
          <Select
            id="deck-status-filter"
            :model-value="status"
            size="sm"
            class="deck-status-select w-28"
            :options="statusFilterOptions"
            :disabled="!canRead"
            placeholder="全部状态"
            @change="list.selectStatus(String($event ?? ''))"
          />
          <Button
            v-if="query || draft || status"
            variant="ghost"
            size="sm"
            :disabled="!canRead"
            @click="list.clearFilters"
          >
            清空筛选
          </Button>
          <Button
            variant="outline"
            size="icon"
            :disabled="busy || !canRead"
            aria-label="刷新文稿"
            title="同步最新文稿"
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
            清空回收站
          </Button>
          <Button
            variant="outline"
            size="sm"
            :disabled="!canExportRead"
            :title="canExportRead ? '查看导出与下载记录' : '需要文稿和导出历史读取权限'"
            data-downloads-trigger
            @click="emit('downloads')"
          >
            <AppIcon name="download" />
            下载记录
          </Button>
          <ToggleGroup v-model="layout" label="文稿显示方式" :items="layoutOptions">
            <template #item="{ item }">
              <AppIcon :name="item.icon === 'list' ? 'list' : 'grid'" />
              <span>{{ item.label }}</span>
            </template>
          </ToggleGroup>
        </div>
      </div>
    </div>

    <Alert v-if="notice" tone="info" live-role="status">{{ notice }}</Alert>
    <p
      v-if="!canRead"
      role="status"
      class="rounded-xl border border-border bg-secondary px-4 py-3 text-sm text-muted-foreground"
    >
      当前账号没有个人文稿读取权限。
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
      <span role="status" class="block text-sm text-muted-foreground">正在读取文稿…</span>
    </div>

    <Alert v-else-if="error" tone="error" live-role="alert">
      {{ error }}
      <template #actions>
        <Button variant="outline" size="sm" @click="list.load">重新读取文稿</Button>
      </template>
    </Alert>

    <template v-else>
      <p v-if="busy" class="text-xs text-muted-foreground" role="status">正在读取文稿…</p>

      <div
        v-if="rows.length"
        class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-secondary/70 px-3.5 py-2 text-xs"
      >
        <div class="flex flex-wrap items-center gap-3">
          <Checkbox
            :model-value="allPageSelected"
            :indeterminate="selectedIds.length > 0 && !allPageSelected"
            :disabled="!rows.length || busy"
            @update:model-value="toggleAllPage"
          >
            {{ selectedIds.length ? `已选 ${selectedIds.length} 份文稿` : '全选本页' }}
          </Checkbox>
          <Button v-if="selectedIds.length" variant="ghost" size="sm" @click="selectedIds = []">
            取消选择
          </Button>
        </div>
        <div v-if="selectedIds.length" class="flex flex-wrap items-center gap-2">
          <Button
            v-if="selectedTrashEligible"
            variant="outline"
            size="sm"
            @click="openBatch('trash', $event)"
          >
            批量移入回收站
          </Button>
          <Button
            v-if="selectedRestoreEligible"
            variant="outline"
            size="sm"
            @click="openBatch('restore', $event)"
          >
            批量恢复
          </Button>
          <Button
            v-if="selectedPurgeEligible"
            variant="destructive"
            size="sm"
            @click="openBatch('purge_selected', $event)"
          >
            批量永久删除
          </Button>
        </div>
      </div>

      <Alert
        v-if="pendingPurges.length"
        tone="warning"
        live-role="status"
        aria-label="待核对永久删除请求"
      >
        <p class="mb-2">以下文稿已不在服务器列表中，原删除请求的结果仍待核对。</p>
        <div class="flex flex-wrap gap-2">
          <Button
            v-for="pendingDeck in pendingPurges"
            :key="pendingDeck.id"
            variant="outline"
            size="sm"
            :disabled="!actions.canLifecycle(pendingDeck, 'purge')"
            :title="
              actions.canLifecycle(pendingDeck, 'purge') ? undefined : '需要文稿删除和任务读取权限'
            "
            @click="actions.openLifecycle(pendingDeck, 'purge', target($event))"
          >
            核对永久删除 · {{ pendingDeck.title }}
          </Button>
        </div>
      </Alert>

      <div
        v-if="rows.length && layout === 'cards'"
        class="deck-grid grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
        :class="{ 'opacity-65 transition-opacity': busy }"
        :aria-busy="busy"
      >
        <Card
          v-for="row in rows"
          :key="row.deck.id"
          :data-deck-id="row.deck.id"
          :data-status="row.deck.status"
          class="resource-card deck-card group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors duration-[180ms] ease-[var(--ease-apple)] hover:border-[#C6C6CC]"
        >
          <div
            class="recent-cover relative aspect-video w-full overflow-hidden border-b border-border bg-secondary"
          >
            <DeckCover
              :deck-id="row.deck.id"
              :title="row.deck.title"
              :updated-at="row.deck.updatedAt"
            />
            <div
              class="absolute top-2 left-2 z-10 rounded-md bg-background/90 px-1.5 py-1 shadow-xs backdrop-blur-sm"
              @click.stop
            >
              <Checkbox
                :model-value="selectedIds.includes(row.deck.id)"
                @update:model-value="toggleDeckSelection(row.deck.id, $event)"
              >
                <span class="sr-only">选择文稿：{{ row.deck.title }}</span>
              </Checkbox>
            </div>
            <button
              v-if="row.deck.status !== 'trashed'"
              type="button"
              class="cover-open absolute inset-0 w-full h-full bg-transparent border-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-ring"
              :aria-label="'打开文稿：' + row.deck.title"
              :title="row.openBlocked || undefined"
              :disabled="!!row.openBlocked"
              @click="emit('open', row.deck.id)"
            />
          </div>

          <div class="resource-card-body flex flex-1 flex-col p-4">
            <div class="flex items-center justify-between gap-2">
              <h3 class="min-w-0 flex-1 m-0">
                <DeckTitle :row="row" @open="emit('open', row.deck.id)" />
              </h3>
              <DropdownMenu
                :data-deck-id="row.deck.id"
                :label="`文稿操作：${row.deck.title}`"
                :items="row.menu"
                @select="(key, trigger) => actions.selectMenu(row.deck, key, trigger)"
              />
            </div>

            <div class="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge
                v-if="
                  row.deck.status === 'trashed' ||
                  row.deck.status === 'needs_attention' ||
                  row.deck.status === 'generating'
                "
                class="deck-status"
                :data-status="row.deck.status"
                :tone="deckStatusTone(row.deck.status)"
              >
                {{ deckStatusLabels[row.deck.status] }}
              </Badge>
              <span class="tabular-nums">{{ formatDate(row.deck.updatedAt) }}</span>
              <Badge v-if="row.deck.favorite" tone="warning" effect="soft">已收藏</Badge>
            </div>

            <div class="mt-auto pt-3 flex flex-wrap items-center gap-2">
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
                当前账号没有恢复此文稿的权限，请联系管理员恢复访问权限。
              </p>
              <p
                v-if="row.deck.purgeAfter"
                class="mt-1.5 text-xs text-muted-foreground tabular-nums"
              >
                预计清理：{{ formatDateTime(row.deck.purgeAfter) }}
              </p>
            </template>
            <p
              v-else-if="row.deck.status === 'needs_attention'"
              class="mt-2 text-xs text-[var(--status-warning-fg)]"
            >
              存在恢复或冲突待核对，请从文稿操作继续。
            </p>
          </div>
        </Card>
      </div>

      <Table
        v-else-if="rows.length"
        class="resource-table deck-table"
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
                <span class="sr-only">全选本页文稿</span>
              </Checkbox>
            </TableHead>
            <TableHead class="min-w-[260px]">演示文稿</TableHead>
            <TableHead class="w-28">状态</TableHead>
            <TableHead class="w-44">更新时间</TableHead>
            <TableHead class="w-64 text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow
            v-for="row in rows"
            :key="row.deck.id"
            :data-deck-id="row.deck.id"
            class="deck-table-row"
          >
            <TableCell class="w-10">
              <Checkbox
                :model-value="selectedIds.includes(row.deck.id)"
                @update:model-value="toggleDeckSelection(row.deck.id, $event)"
              >
                <span class="sr-only">选择文稿：{{ row.deck.title }}</span>
              </Checkbox>
            </TableCell>
            <TableCell>
              <div class="flex items-center gap-2.5 min-w-0">
                <DeckTitle :row="row" @open="emit('open', row.deck.id)" />
                <Badge v-if="row.deck.favorite" tone="warning" effect="soft">已收藏</Badge>
              </div>
              <p
                v-if="row.deck.status === 'trashed' && row.deck.purgeAfter"
                class="mt-1 text-xs text-muted-foreground tabular-nums"
              >
                预计清理：{{ formatDateTime(row.deck.purgeAfter) }}
              </p>
              <p
                v-else-if="row.deck.status === 'needs_attention'"
                class="mt-1 text-xs text-[var(--status-warning-fg)]"
              >
                存在恢复或冲突待核对，请从文稿操作继续。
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
                  :label="`文稿操作：${row.deck.title}`"
                  :items="row.menu"
                  @select="(key, trigger) => actions.selectMenu(row.deck, key, trigger)"
                />
                <span
                  v-if="row.deck.status === 'trashed' && !row.canRestore"
                  class="text-xs text-muted-foreground"
                >
                  无恢复权限
                </span>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>

      <EmptyState
        v-else
        :title="
          query
            ? '没有匹配的演示文稿'
            : status
              ? '暂无' + deckStatusLabels[status] + '文稿'
              : '还没有演示文稿'
        "
        :description="
          query
            ? '试试其他名称，或清空搜索。'
            : status
              ? '切换筛选状态查看其他文稿。'
              : '在上方输入主题，或导入已有 .pptx 文件开始。'
        "
      >
        <template v-if="!query && !status" #actions>
          <Button
            class="import-button"
            variant="outline"
            size="sm"
            :disabled="!canRead"
            :title="canRead ? undefined : '当前账号没有个人文稿读取权限'"
            @click="emit('chooseImport', $event)"
          >
            导入已修改的 PPTX
          </Button>
        </template>
      </EmptyState>

      <CursorPager
        id="deck-page-size"
        :page="page"
        :count="items.length"
        :total="total"
        :size="limit"
        :has-next="!!nextCursor"
        :disabled="busy"
        @previous="list.previous"
        @next="list.next"
        @size="resize"
      />
    </template>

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
import { computed, defineAsyncComponent, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import type { Deck } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge, { type BadgeTone } from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import DropdownMenu from '@/components/ui/DropdownMenu.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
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
  chooseImport: [event: MouseEvent]
}>()

const DeckCover = defineAsyncComponent(() => import('./DeckCover.vue'))

const statusFilterOptions = computed(() => [
  { label: '全部状态', value: '' },
  ...(Object.entries(deckStatusLabels) as [Deck['status'], string][]).map(([value, label]) => ({
    label,
    value,
  })),
])

const layoutOptions = [
  { value: 'cards', label: '卡片', icon: 'grid' },
  { value: 'list', label: '列表', icon: 'list' },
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
const actions = useDeckActions({
  ownerId: list.ownerId,
  canRead,
  items,
})
const { rows, canExportRead, metadata, lifecycle, exporting } = actions

const session = useSession()
const overview = ref<HTMLElement>(),
  layout = ref<'cards' | 'list'>('cards'),
  notice = ref(''),
  selectedIds = ref<string[]>([])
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
const canEmptyTrash = computed(
  () =>
    canRead.value &&
    !!session.me?.personalActions.includes('deck.delete') &&
    (status.value === 'trashed' || items.value.some((deck) => deck.status === 'trashed'))
)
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
  if (!allowed) notice.value = ''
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
