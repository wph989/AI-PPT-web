<template>
  <div ref="overview" class="deck-overview">
    <div v-if="recent" class="recent-heading">
      <div>
        <slot name="heading" /><span v-if="!busy && !error && canRead" class="muted">{{
          total === null ? '最近 ' + items.length + ' 份' : '共 ' + total + ' 份'
        }}</span>
      </div>
      <slot name="browse" />
    </div>
    <template v-else>
      <ElTabs
        :model-value="status"
        class="deck-status-tabs"
        role="navigation"
        aria-label="文稿状态"
        @tab-change="list.selectStatus(String($event))"
        ><ElTabPane label="全部" name="" :disabled="!canRead" /><ElTabPane
          v-for="(name, key) in deckStatusLabels"
          :key="key"
          :label="name"
          :name="key"
          :disabled="!canRead"
      /></ElTabs>
      <div class="collection-toolbar">
        <form class="deck-search" @submit.prevent="list.search">
          <label class="sr-only" for="deck-search">搜索文稿</label>
          <div class="search-line">
            <input
              id="deck-search"
              v-model="draft"
              :disabled="!canRead"
              maxlength="200"
              placeholder="搜索演示文稿名称"
            /><ElButton native-type="submit" :disabled="!canRead"
              ><AppIcon name="search" />搜索</ElButton
            ><ElButton native-type="button" :disabled="busy || !canRead" @click="list.refresh"
              >刷新文稿</ElButton
            ><ElButton
              v-if="query || draft || status"
              native-type="button"
              :disabled="!canRead"
              @click="list.clearFilters"
              >清除筛选</ElButton
            >
          </div>
        </form>
        <div class="collection-actions">
          <ElButton
            :disabled="!canExportRead"
            :title="canExportRead ? undefined : '需要文稿和导出历史读取权限'"
            data-downloads-trigger
            @click="emit('downloads')"
            >下载记录</ElButton
          >
          <CollectionViewToggle v-model="layout" label="文稿显示方式" />
        </div>
      </div>
    </template>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!canRead" role="status" class="design-notice">当前账号没有个人文稿读取权限。</p>
    <div v-else-if="busy && !items.length" class="deck-loading">
      <ElSkeleton :rows="4" animated /><span role="status">正在读取文稿…</span>
    </div>
    <div v-else-if="error" class="load-error">
      <p role="alert" class="error">{{ error }}，请刷新重试。</p>
      <ElButton @click="list.load">重新读取文稿</ElButton>
    </div>
    <template v-else>
      <!-- 已有列表时重读不换成骨架屏：原位说明正在读取，新内容读到再替换。 -->
      <p v-if="busy || !recent" class="list-summary" :class="{ 'sr-only': recent }" role="status">
        {{
          busy
            ? '正在读取文稿…'
            : (total === null ? '授权资源' : '符合条件 ' + total + ' 条') +
              ' · 本页 ' +
              items.length +
              ' 条'
        }}
      </p>
      <section v-if="pendingPurges.length" class="design-notice" aria-label="待核对永久删除请求">
        <p role="status">以下文稿已不在服务器列表中，原删除请求的结果仍待核对。</p>
        <p v-for="pendingDeck in pendingPurges" :key="pendingDeck.id">
          {{ pendingDeck.title }}
          <ElButton
            :disabled="!actions.canLifecycle(pendingDeck, 'purge')"
            :title="
              actions.canLifecycle(pendingDeck, 'purge') ? undefined : '需要文稿删除和任务读取权限'
            "
            @click="actions.openLifecycle(pendingDeck, 'purge', target($event))"
            >核对永久删除</ElButton
          >
        </p>
      </section>
      <ResourceGrid
        v-if="rows.length && (recent || layout === 'cards')"
        :recent="recent"
        class="deck-grid"
        :class="{ 'recent-grid': recent, 'deck-refreshing': busy }"
        :aria-busy="busy"
      >
        <ResourceCard
          v-for="row in rows"
          :key="row.deck.id"
          :data-deck-id="row.deck.id"
          :data-status="row.deck.status"
          class="deck-card"
        >
          <template #cover
            ><div class="recent-cover">
              <DeckCover
                :deck-id="row.deck.id"
                :title="row.deck.title"
                :updated-at="row.deck.updatedAt"
              />
              <button
                v-if="row.deck.status !== 'trashed'"
                type="button"
                class="cover-open"
                :aria-label="'打开文稿：' + row.deck.title"
                :title="row.openBlocked || undefined"
                :disabled="!!row.openBlocked"
                @click="emit('open', row.deck.id)"
              /></div
          ></template>
          <div class="deck-heading">
            <h3><DeckTitle :row="row" @open="emit('open', row.deck.id)" /></h3>
            <ActionMenu
              :data-deck-id="row.deck.id"
              :label="`文稿操作：${row.deck.title}`"
              :items="row.menu"
              @select="(key, trigger) => actions.selectMenu(row.deck, key, trigger)"
            />
          </div>
          <div class="deck-metadata">
            <span class="deck-status" :data-status="row.deck.status">{{
              deckStatusLabels[row.deck.status]
            }}</span><span>{{ formatDate(row.deck.updatedAt) }}</span
            ><span v-if="row.deck.favorite" class="favorite-mark">已收藏</span>
          </div>
          <div v-if="!recent || row.deck.status === 'trashed'" class="row-actions">
            <DeckRowActions
              :row="row"
              :can-export="canExportRead"
              @open="emit('open', row.deck.id)"
              @exports="actions.openExports(row.deck, $event)"
              @restore="actions.openLifecycle(row.deck, 'restore', $event)"
            />
          </div>
          <template v-if="row.deck.status === 'trashed'">
            <p v-if="!row.canRestore" class="retention-note">
              当前账号没有恢复此文稿的权限，请联系管理员恢复访问权限。
            </p>
            <p v-if="row.deck.purgeAfter" class="retention-note">
              预计清理：{{ formatDateTime(row.deck.purgeAfter) }}
            </p>
          </template>
          <p v-else-if="!recent && row.deck.status === 'needs_attention'" class="retention-note">
            文稿正在恢复或回收，请从文稿操作核对原请求。
          </p>
        </ResourceCard>
      </ResourceGrid>
      <ResourceTable
        v-else-if="rows.length"
        :data="rows"
        class="deck-table"
        :class="{ 'deck-refreshing': busy }"
        :aria-busy="busy"
        :row-key="rowKey"
        ><DeckColumn label="演示文稿" min-width="300"
          ><template #default="{ row }"
            ><div class="deck-table-title">
              <DeckTitle :row="row" @open="emit('open', row.deck.id)" /><span
                v-if="row.deck.favorite"
                class="favorite-mark"
                >已收藏</span
              >
            </div></template
          ></DeckColumn
        ><DeckColumn label="状态" min-width="130"
          ><template #default="{ row }"
            ><span class="design-pill">{{ deckStatusLabels[row.deck.status] }}</span></template
          ></DeckColumn
        ><DeckColumn label="更新时间" min-width="190"
          ><template #default="{ row }">{{
            formatDateTime(row.deck.updatedAt)
          }}</template></DeckColumn
        ><DeckColumn label="操作" min-width="300"
          ><template #default="{ row }"
            ><div class="row-actions">
              <DeckRowActions
                :row="row"
                :can-export="canExportRead"
                link
                @open="emit('open', row.deck.id)"
                @exports="actions.openExports(row.deck, $event)"
                @restore="actions.openLifecycle(row.deck, 'restore', $event)"
              />
              <ActionMenu
                :data-deck-id="row.deck.id"
                :label="`文稿操作：${row.deck.title}`"
                :items="row.menu"
                @select="(key, trigger) => actions.selectMenu(row.deck, key, trigger)"
              />
              <span v-if="row.deck.status === 'trashed' && !row.canRestore" class="retention-note">
                当前账号没有恢复此文稿的权限，请联系管理员恢复访问权限。
              </span>
            </div></template
          ></DeckColumn
        ></ResourceTable
      >
      <div v-else class="design-empty">
        <AppIcon name="file" /><strong>{{
          query
            ? '没有匹配的演示文稿'
            : status
              ? '暂无' + deckStatusLabels[status] + '文稿'
              : '还没有演示文稿'
        }}</strong>
        <p>
          {{
            query
              ? '试试其他名称，或清空搜索。'
              : status
                ? '切换文稿状态，或清除筛选查看其他文稿。'
                : '选择 AI 创作、空白文稿或导入 PPTX，开始你的第一份演示。'
          }}
        </p>
      </div>
      <CursorPager
        v-if="!recent"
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
    <ElButton
      v-if="!recent"
      link
      class="import-button"
      :disabled="!canRead"
      :title="canRead ? undefined : '当前账号没有个人文稿读取权限'"
      @click="emit('chooseImport', $event)"
      >导入已修改的 PPTX</ElButton
    >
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
  </div>
</template>
<script setup lang="ts">
import { defineAsyncComponent, nextTick, onMounted, ref, watch } from 'vue'
import { ElButton, ElSkeleton, ElTableColumn, ElTabPane, ElTabs } from 'element-plus'
import type { Deck } from '@aippt/protocol/types'
import ExportHistory from '../exports/ExportHistory.vue'
import { formatDate, formatDateTime } from '../shared/format'
import ActionMenu from '../ui/ActionMenu.vue'
import AppIcon from '../ui/AppIcon.vue'
import CollectionViewToggle from '../ui/CollectionViewToggle.vue'
import CursorPager from '../ui/CursorPager.vue'
import ResourceCard from '../ui/ResourceCard.vue'
import ResourceGrid from '../ui/ResourceGrid.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import DeckLifecycleDialog from './DeckLifecycleDialog.vue'
import DeckMetadataDialog from './DeckMetadataDialog.vue'
import DeckRowActions from './DeckRowActions.vue'
import DeckTitle from './DeckTitle.vue'
import { useDeckActions, type DeckRow } from './use-deck-actions'
import { deckStatusLabels, useDeckList } from './use-deck-list'

/**
 * 文稿库与首页“最近文稿”共用的文稿列表页面。
 * 列表的读取、筛选和翻页在 use-deck-list，每份文稿能做什么、打开了哪个操作窗口在 use-deck-actions；
 * 这里只负责版面，以及操作结束后把结果写回列表、把焦点放回原处。
 */
const props = defineProps<{
  /** 首页的“最近文稿”：只列前三份，没有筛选、翻页和显示方式切换。 */
  recent?: boolean
}>()
const emit = defineEmits<{
  downloads: []
  open: [deckId: string, saveVersion?: boolean]
  chooseImport: [event: MouseEvent]
}>()
// 封面要加载文稿渲染器，体积大：列表先出来，封面随后补上。
const DeckCover = defineAsyncComponent(() => import('./DeckCover.vue'))

const list = useDeckList(!!props.recent)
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
  recent: !!props.recent,
  ownerId: list.ownerId,
  canRead,
  items,
})
const { rows, canExportRead, metadata, lifecycle, exporting } = actions

const overview = ref<HTMLElement>(),
  layout = ref<'cards' | 'list'>('cards'),
  /** 上一次操作的结果说明；列表再次读取时收起。 */
  notice = ref('')
const target = (event: Event) => event.currentTarget as HTMLElement
const rowKey = (row: DeckRow) => row.deck.id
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

/**
 * 列表更新后，原来持有焦点的按钮可能已随文稿离开当前列表：把焦点放回这份文稿的“更多”按钮，
 * 它也不在时落到列表上方的入口。焦点仍在页面某个控件上（包括用户自己移走的）时不动。
 */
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
  // 复制出的新文稿排在最前，回到第一页；回收、恢复等操作重读当前页，位置不变。
  await (opened?.action === 'copy' ? list.refresh() : list.load())
  notice.value = message
  await focusDeck(opened?.deck.id)
}
function openExportEditor() {
  if (exporting.value) emit('open', exporting.value.deck.id, true)
  exporting.value = null
}

onMounted(async () => {
  // 从编辑器或下载记录返回文稿库：回到离开时的滚动位置和入口。
  const returning = await list.start()
  if (!returning) return
  await nextTick()
  window.scrollTo({ top: Math.max(0, Number(returning.scrollTop) || 0) })
  if (returning.focusDownloads)
    overview.value
      ?.querySelector<HTMLElement>('[data-downloads-trigger]')
      ?.focus({ preventScroll: true })
  if (typeof returning.focusDeckId === 'string') {
    // 查找重新渲染的授权节点，不向已卸载的原按钮或未授权资源返回焦点。
    const deckId = returning.focusDeckId
    const deckNode = [
      ...(overview.value?.querySelectorAll<HTMLElement>('[data-deck-id]') ?? []),
    ].find((node) => node.dataset.deckId === deckId)
    deckNode?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
  }
})
// 列组件独立于表格推导类型，显式绑定行类型才能保留单元格的严格检查。
const DeckColumn = ElTableColumn<DeckRow>
</script>
<style scoped>
.recent-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-bottom: 18px;
}
.recent-heading > div {
  display: flex;
  align-items: center;
  gap: 14px;
}
.recent-heading h2 {
  margin: 0;
}
.recent-heading .muted {
  font-size: 13px;
}
.collection-toolbar,
.collection-actions,
.search-line {
  display: flex;
  align-items: center;
  gap: 10px;
}
.collection-toolbar {
  justify-content: space-between;
  flex-wrap: wrap;
  margin-bottom: 20px;
}
.deck-search {
  /* 给搜索组明确的可用宽度，避免输入的弹性基准让表单按最小内容宽度收缩、动作另起一行。 */
  flex: 1 1 600px;
  min-width: 0;
}
.search-line {
  flex-wrap: wrap;
}
.search-line input {
  width: 300px;
}
.list-summary {
  margin-bottom: 16px;
  color: var(--ui-muted);
  font-size: 13px;
}
.deck-card .recent-cover {
  position: relative;
  display: block;
  width: 100%;
  min-height: 0;
  padding: 0;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border: 0;
  border-radius: 0;
  background: #eef1f5;
}
.recent-cover :deep(.deck-cover-preview) {
  height: 100%;
  min-height: 0;
}
/* 重读期间旧列表仍可操作，压暗表示它即将被替换。 */
.deck-refreshing {
  opacity: 0.6;
}
.cover-open {
  position: absolute;
  inset: 0;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
}
.cover-open:hover {
  background: transparent;
}
.cover-open:disabled {
  opacity: 1;
}
.recent-cover :deep(.cover-state button) {
  position: relative;
  z-index: 1;
}
.deck-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.deck-heading h3 {
  min-width: 0;
  flex: 1;
  margin: 0;
}
.deck-metadata {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 10px;
  color: var(--ui-muted);
  font-size: 13px;
}
.deck-status {
  padding: 1px 6px;
  border-radius: 4px;
  background: #f0f3f7;
  font-size: 12px;
}
.deck-status[data-status='generating'] {
  color: #2059ae;
  background: #edf3fc;
}
.deck-status[data-status='completed'] {
  color: #237658;
  background: #edf6f1;
}
.row-actions {
  margin-top: 14px;
}
.deck-table .row-actions {
  margin: 0;
}
.retention-note {
  margin: 12px 0 0;
  color: var(--ui-muted);
  font-size: 13px;
}
.design-empty > .app-icon {
  display: block;
  width: 30px;
  height: 30px;
  margin: 0 auto 14px;
  color: var(--ui-muted);
}
.design-empty strong {
  display: block;
  margin-bottom: 8px;
  color: var(--ui-text);
}
.deck-loading {
  display: grid;
  gap: 16px;
  padding: 24px;
  color: var(--ui-muted);
  font-size: 14px;
}
.favorite-mark {
  font-size: 12px;
  color: #94651a;
}
.import-button {
  display: inline-flex;
  padding: 8px 0;
  margin-top: 20px;
  color: var(--ui-brand);
  cursor: pointer;
}
.deck-table-title {
  display: flex;
  align-items: center;
  gap: 10px;
}
</style>
