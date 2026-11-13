<template>
  <div ref="overview" class="deck-overview" :class="{ 'recent-overview': recent }">
    <div v-if="recent" class="recent-heading">
      <div>
        <slot name="heading" /><span v-if="!busy && !error && canRead" class="muted">{{
          total === null ? '最近 ' + items.length + ' 份' : '共 ' + total + ' 份'
        }}</span>
      </div>
      <slot name="browse" />
    </div>
    <ElTabs
      v-if="!recent"
      :model-value="status"
      class="deck-status-tabs"
      @tab-change="selectStatus(String($event))"
      role="navigation"
      aria-label="文稿状态"
      ><ElTabPane label="全部" name="" :disabled="busy || !canRead" /><ElTabPane
        v-for="(name, key) in statuses"
        :key="key"
        :label="name"
        :name="key"
        :disabled="busy || !canRead"
    /></ElTabs>
    <div class="collection-toolbar">
      <form class="deck-search" @submit.prevent="search">
        <label class="sr-only" for="deck-search">搜索文稿</label>
        <div class="search-line">
          <input
            id="deck-search"
            v-model="draft"
            :disabled="busy || !canRead"
            maxlength="200"
            placeholder="搜索演示文稿名称"
          /><ElButton native-type="submit" :disabled="busy || !canRead"
            ><AppIcon name="search" />搜索</ElButton
          ><ElButton native-type="button" @click="refresh" :disabled="busy || !canRead"
            >刷新文稿</ElButton
          ><ElButton
            v-if="query || draft || status"
            native-type="button"
            :disabled="busy || !canRead"
            @click="clearFilters"
            >清除筛选</ElButton
          >
        </div>
      </form>
      <div v-if="!recent" class="collection-actions">
        <slot name="actions" /><ElButton
          :disabled="busy || !!error || !canExportRead"
          :title="
            !canExportRead ? '需要文稿和导出历史读取权限' : error ? '请先重新读取文稿' : undefined
          "
          @click="openDownloads"
          >下载记录</ElButton
        >
        <div class="view-toggle" aria-label="文稿显示方式">
          <ElButton @click="layout = 'cards'" :aria-pressed="layout === 'cards'">卡片</ElButton
          ><ElButton @click="layout = 'list'" :aria-pressed="layout === 'list'">列表</ElButton>
        </div>
      </div>
    </div>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!canRead" role="status" class="design-notice">当前账号没有个人文稿读取权限。</p>
    <div v-else-if="busy" class="deck-loading">
      <ElSkeleton :rows="4" animated /><span role="status">正在读取文稿…</span>
    </div>
    <div v-else-if="error" class="load-error">
      <p role="alert" class="error">{{ error }}，请刷新重试。</p>
      <ElButton @click="load">重新读取文稿</ElButton>
    </div>
    <template v-else-if="canRead">
      <p v-if="!recent" class="list-summary" role="status">
        {{ total === null ? '授权资源' : '符合条件 ' + total + ' 条' }} · 本页 {{ items.length }} 条
      </p>
      <section v-if="pendingPurges.length" class="design-notice" aria-label="待核对永久删除请求">
        <p role="status">以下文稿已不在服务器列表中，原删除请求的结果仍待核对。</p>
        <p v-for="pendingDeck in pendingPurges" :key="pendingDeck.id">
          {{ pendingDeck.title }}
          <ElButton
            :disabled="!canLifecycle(pendingDeck, 'purge')"
            @click="openLifecycle(pendingDeck, 'purge', $event)"
            >核对永久删除</ElButton
          >
        </p>
      </section>
      <div
        v-if="items.length && (recent || layout === 'cards')"
        class="deck-grid"
        :class="{ 'recent-grid': recent }"
      >
        <article
          v-for="item in items"
          :key="item.id"
          :data-deck-id="item.id"
          :data-status="item.status"
          class="deck-card"
        >
          <button
            v-if="item.status !== 'trashed'"
            class="recent-cover"
            :aria-label="'打开文稿：' + item.title"
            :disabled="!canAuthoring || item.status === 'needs_attention'"
            @click="emit('open', item.id)"
          >
            <DeckCover
              :deck-id="item.id"
              :title="item.title"
              :updated-at="item.updatedAt"
              @loaded="pageCounts[item.id] = $event"
            /><span v-if="pageCounts[item.id] !== undefined" class="cover-page-count"
              >{{ pageCounts[item.id] }} 页</span
            >
          </button>
          <div v-else class="unavailable-cover"><AppIcon name="file" /><span>回收站文稿</span></div>
          <div class="deck-info">
            <div class="deck-heading">
              <h3>
                <button
                  class="deck-title"
                  :title="item.title"
                  :disabled="
                    !canAuthoring || item.status === 'trashed' || item.status === 'needs_attention'
                  "
                  @click="emit('open', item.id)"
                >
                  {{ item.title }}
                </button>
              </h3>
              <ActionMenu
                :data-deck-id="item.id"
                :label="`文稿操作：${item.title}`"
                :items="menuItems(item)"
                @select="(key, trigger) => selectMenu(item, key, trigger)"
              />
            </div>
            <div class="deck-metadata">
              <span class="deck-status" :data-status="item.status">{{ statuses[item.status] }}</span
              ><span>{{ new Date(item.updatedAt).toLocaleDateString('zh-CN') }}</span
              ><span v-if="item.favorite" class="favorite-mark">已收藏</span>
            </div>
            <div v-if="!recent" class="row-actions">
              <ElButton
                :disabled="
                  !canAuthoring || item.status === 'trashed' || item.status === 'needs_attention'
                "
                :title="canAuthoring ? undefined : '当前账号没有会话读取权限'"
                @click="emit('open', item.id)"
                >打开文稿</ElButton
              ><ElButton
                :disabled="!canExportRead || item.status === 'trashed'"
                @click="openExports(item, $event)"
                >导出历史</ElButton
              >
            </div>
            <p v-if="item.status === 'trashed' && item.purgeAfter" class="retention-note">
              预计清理：{{ new Date(item.purgeAfter).toLocaleString('zh-CN', { hour12: false }) }}
            </p>
            <p v-if="!recent && item.status === 'needs_attention'" class="retention-note">
              文稿正在恢复或回收，请从文稿操作核对原请求。
            </p>
          </div>
        </article>
      </div>
      <ElTable
        v-else-if="items.length && layout === 'list'"
        :data="items"
        class="deck-table"
        row-key="id"
        ><DeckColumn label="演示文稿" min-width="300"
          ><template #default="{ row: item }"
            ><div class="deck-table-title">
              <button
                class="deck-title"
                :disabled="
                  !canAuthoring || item.status === 'trashed' || item.status === 'needs_attention'
                "
                @click="emit('open', item.id)"
              >
                {{ item.title }}</button
              ><span v-if="item.favorite" class="favorite-mark">已收藏</span>
            </div></template
          ></DeckColumn
        ><DeckColumn label="状态" min-width="130"
          ><template #default="{ row: item }"
            ><span class="design-pill">{{ statuses[item.status] }}</span></template
          ></DeckColumn
        ><DeckColumn label="更新时间" min-width="190"
          ><template #default="{ row: item }">{{
            new Date(item.updatedAt).toLocaleString('zh-CN', { hour12: false })
          }}</template></DeckColumn
        ><DeckColumn label="操作" min-width="300"
          ><template #default="{ row: item }"
            ><div class="row-actions">
              <ElButton
                link
                :disabled="
                  !canAuthoring || item.status === 'trashed' || item.status === 'needs_attention'
                "
                @click="emit('open', item.id)"
                >打开文稿</ElButton
              ><ElButton
                link
                :disabled="!canExportRead || item.status === 'trashed'"
                @click="openExports(item, $event)"
                >导出历史</ElButton
              ><ActionMenu
                :data-deck-id="item.id"
                :label="`文稿操作：${item.title}`"
                :items="menuItems(item)"
                @select="(key, trigger) => selectMenu(item, key, trigger)"
              /></div></template></DeckColumn
      ></ElTable>
      <div v-else class="design-empty">
        <AppIcon name="file" /><strong>{{
          query
            ? '没有匹配的演示文稿'
            : status
              ? '暂无' + statuses[status as keyof typeof statuses] + '文稿'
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
        :page="history.length + 1"
        :count="items.length"
        :total="total"
        v-model:size="limit"
        :has-next="!!nextCursor"
        :disabled="busy"
        @previous="previous"
        @next="next"
        @size="refresh"
      />
    </template>
    <label v-if="!recent" class="import-button"
      >导入已修改的 PPTX<input
        class="visually-hidden"
        type="file"
        accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
        @change="importFile"
    /></label>
    <dialog
      v-if="downloadsOpen"
      ref="downloadsDialog"
      class="resource-dialog downloads-picker"
      aria-labelledby="downloads-title"
      @cancel.prevent="closeDownloads"
    >
      <header>
        <h2 id="downloads-title" ref="downloadsHeading" tabindex="-1">下载记录</h2>
        <ElButton native-type="button" @click="closeDownloads">关闭</ElButton>
      </header>
      <p class="muted">
        选择当前页文稿，查看对应保存版本的正式导出和下载记录。其他文稿可在目录搜索或翻页后选择。
      </p>
      <p v-if="!downloadDecks.length" role="status">
        当前页没有可查看记录的文稿。回收站文稿需先恢复。
      </p>
      <form v-else @submit.prevent="chooseDownloadDeck">
        <label for="download-deck">演示文稿</label>
        <select id="download-deck" v-model="downloadDeckId">
          <option value="">请选择文稿</option>
          <option v-for="item in downloadDecks" :key="item.id" :value="item.id">
            {{ item.title }}
          </option>
        </select>
        <footer>
          <ElButton
            class="primary"
            :disabled="!downloadDeckId || !canExportRead"
            native-type="submit"
            type="primary"
          >
            查看导出历史
          </ElButton>
        </footer>
      </form>
    </dialog>
    <ExportHistory
      v-if="exportDeck"
      :key="exportDeck.id"
      :deck="exportDeck"
      :trigger="exportTrigger"
      @save-version="openExportEditor"
      @close="exportDeck = null"
    />
    <DeckMetadataDialog
      v-if="metadataDeck"
      :key="metadataDeck.id + metadataAction"
      :deck="metadataDeck"
      :action="metadataAction"
      :trigger="metadataTrigger"
      @close="metadataDeck = null"
      @changed="metadataChanged"
    />
    <DeckLifecycleDialog
      v-if="lifecycleDeck"
      :key="lifecycleDeck.id + lifecycleAction"
      :deck="lifecycleDeck"
      :action="lifecycleAction"
      :trigger="lifecycleTrigger"
      @close="lifecycleDeck = null"
      @changed="lifecycleChanged"
    />
  </div>
</template>
<script setup lang="ts">
import { ElButton, ElTable, ElTableColumn, ElTabs, ElTabPane, ElSkeleton } from 'element-plus'
import AppIcon from '../ui/AppIcon.vue'
import ActionMenu, { type MenuAction } from '../ui/ActionMenu.vue'
import CursorPager from '../ui/CursorPager.vue'

import { publicValidator } from '@aippt/protocol/validate'
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'
import type { Deck, DeckList } from '@aippt/protocol/types'
import ExportHistory from '../exports/ExportHistory.vue'
import DeckMetadataDialog from './DeckMetadataDialog.vue'
import DeckLifecycleDialog from './DeckLifecycleDialog.vue'
import { deckLifecycleRecoveryKey } from './deck-lifecycle-recovery'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
const props = defineProps<{ recent?: boolean }>()
const overview = ref<HTMLElement>()
const emit = defineEmits<{
  open: [deckId: string, saveVersion?: boolean]
  importFile: [file: File, trigger: HTMLElement]
}>()
const session = useSession()
const ownerId = session.me?.user.id
const DeckCover = defineAsyncComponent(() => import('./DeckCover.vue'))
const pageCounts = ref<Record<string, number>>({})
const canRead = computed(
  () => session.me?.user.id === ownerId && session.me?.personalActions.includes('deck.read')
)
const canManage = computed(
  () => canRead.value && session.me?.personalActions.includes('deck.manage')
)
type MetadataAction = 'rename' | 'favorite' | 'archive'
const metadataDeck = ref<Deck | null>(null),
  metadataAction = ref<MetadataAction>('rename'),
  metadataTrigger = ref<HTMLElement | null>(null),
  notice = ref('')
function metadataActions(deck: Deck): { key: MetadataAction; label: string }[] {
  return [
    { key: 'rename', label: '重命名' },
    { key: 'favorite', label: deck.favorite ? '取消收藏' : '收藏' },
    { key: 'archive', label: deck.status === 'archived' ? '取消归档' : '归档' },
  ]
}
function openMetadata(deck: Deck, action: MetadataAction, event: Event | HTMLElement) {
  if (!canManage.value || deck.ownerId !== session.me?.user.id) return
  metadataDeck.value = deck
  metadataAction.value = action
  metadataTrigger.value =
    event instanceof HTMLElement ? event : (event.currentTarget as HTMLElement)
}
async function metadataChanged(deck: Deck, message: string) {
  notice.value = message
  await refresh()
  // 列表刷新会替换原触发元素，保存成功后应定位新节点，不能向已移除的按钮返回焦点。
  await nextTick()
  const trigger = overview.value?.querySelector<HTMLElement>(
    `[data-deck-id="${deck.id}"] .row-menu-trigger`
  )
  // 搜索或归档筛选可能让更新后的文稿离开当前页，焦点仍需落在可操作区域。
  ;(trigger ?? overview.value?.querySelector<HTMLInputElement>('#deck-search'))?.focus()
}
type LifecycleAction = 'copy' | 'trash' | 'restore' | 'version' | 'purge'
const lifecycleDeck = ref<Deck | null>(null),
  lifecycleAction = ref<LifecycleAction>('copy'),
  lifecycleTrigger = ref<HTMLElement | null>(null)
function lifecycleActions(deck: Deck): { key: LifecycleAction; label: string }[] {
  const actions: { key: LifecycleAction; label: string }[] =
    deck.status === 'trashed'
      ? [
          { key: 'restore', label: '恢复' },
          { key: 'purge', label: '永久删除' },
        ]
      : [
          { key: 'version', label: '历史版本' },
          { key: 'copy', label: '复制' },
          { key: 'trash', label: '移入回收站' },
        ]
  for (const key of ['copy', 'trash', 'restore', 'version', 'purge'] as const) {
    // 已执行的回收/恢复会改变列表位置，仍须保留核对原请求的入口。
    try {
      if (
        !actions.some((action) => action.key === key) &&
        sessionStorage.getItem(deckLifecycleRecoveryKey(session.me!.user.id, deck.id, key))
      )
        actions.push({
          key,
          label: {
            copy: '核对复制',
            trash: '核对移入回收站',
            restore: '核对恢复',
            version: '核对历史恢复',
            purge: '核对永久删除',
          }[key],
        })
    } catch {
      /* 存储不可读时，由面板明确阻止新请求。 */
    }
  }
  return actions
}
function canLifecycle(deck: Deck, action: LifecycleAction) {
  return (
    canRead.value &&
    deck.ownerId === session.me?.user.id &&
    session.me.personalActions.includes(
      {
        copy: 'deck.copy',
        trash: 'deck.delete',
        restore: 'deck.manage',
        version: 'deck.read',
        purge: 'deck.delete',
      }[action]
    ) &&
    (action === 'restore' ||
      action === 'version' ||
      session.me.personalActions.includes('task.read'))
  )
}
function openLifecycle(deck: Deck, action: LifecycleAction, event: Event | HTMLElement) {
  if (!canLifecycle(deck, action)) return
  lifecycleDeck.value = deck
  lifecycleAction.value = action
  lifecycleTrigger.value =
    event instanceof HTMLElement ? event : (event.currentTarget as HTMLElement)
}
async function lifecycleChanged(message: string) {
  const deckId = lifecycleDeck.value?.id
  notice.value = message
  await refresh()
  await nextTick()
  const trigger = overview.value?.querySelector<HTMLElement>(
    `[data-deck-id="${deckId}"] .row-menu-trigger`
  )
  // 回收会让卡片离开列表，找不到原文稿时仍向可见搜索框返回焦点。
  ;(trigger ?? overview.value?.querySelector<HTMLInputElement>('#deck-search'))?.focus()
}
const canAuthoring = computed(
  () => canRead.value && session.me?.personalActions.includes('authoring.read')
)
const canExportRead = computed(
  () => canRead.value && session.me?.personalActions.includes('export.read')
)
const exportDeck = ref<Deck | null>(null),
  exportTrigger = ref<HTMLElement | null>(null)
function openExportEditor() {
  if (exportDeck.value) emit('open', exportDeck.value.id, true)
  exportDeck.value = null
}
function openExports(deck: Deck, event: Event | HTMLElement) {
  if (!canExportRead.value || deck.status === 'trashed') return
  exportTrigger.value = event instanceof HTMLElement ? event : (event.currentTarget as HTMLElement)
  exportDeck.value = deck
}
const downloadsOpen = ref(false),
  downloadsDialog = ref<HTMLDialogElement>(),
  downloadsHeading = ref<HTMLElement>(),
  downloadDeckId = ref('')
let downloadsTrigger: HTMLElement | null = null
const downloadDecks = computed(() => items.value.filter((deck) => deck.status !== 'trashed'))
async function openDownloads(event: Event) {
  if (!canExportRead.value) return
  downloadsTrigger = event.currentTarget as HTMLElement
  downloadDeckId.value = ''
  downloadsOpen.value = true
  await nextTick()
  downloadsDialog.value?.showModal()
  downloadsHeading.value?.focus()
}
function closeDownloads() {
  downloadsDialog.value?.close()
  downloadsOpen.value = false
  void nextTick(() => downloadsTrigger?.focus())
}
function chooseDownloadDeck() {
  const deck = downloadDecks.value.find((item) => item.id === downloadDeckId.value)
  if (!deck || !canExportRead.value) return
  downloadsDialog.value?.close()
  downloadsOpen.value = false
  exportTrigger.value = downloadsTrigger
  exportDeck.value = deck
}
function importFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (file.name.toLowerCase().endsWith('.pptx'))
    emit('importFile', file, event.target as HTMLElement)
  ;(event.target as HTMLInputElement).value = ''
}
const items = ref<DeckList['items']>([])
const pendingPurges = ref<Deck[]>([])
const busy = ref(false),
  error = ref(''),
  draft = ref(''),
  query = ref(''),
  status = ref('')
const layout = ref<'cards' | 'list'>('cards')
const limit = ref(10),
  total = ref<number | null>(null)
const cursor = ref<string | null>(null),
  nextCursor = ref<string | null>(null),
  history = ref<(string | null)[]>([])
const statuses = {
  draft: '草稿',
  generating: '生成中',
  archived: '已归档',
  trashed: '回收站',
  needs_attention: '待处理',
  completed: '已完成',
}
let active = true
let loadEpoch = 0
async function load() {
  if (!canRead.value || busy.value) return
  busy.value = true
  error.value = ''
  items.value = []
  pendingPurges.value = []
  pageCounts.value = {}
  nextCursor.value = null
  total.value = null
  const epoch = ++loadEpoch
  const ownerId = session.me?.user.id
  try {
    // 服务端决定授权和总数；封面独立惰性读取当前权威正文，不使用原型示例数据。
    const params = new URLSearchParams({ limit: String(props.recent ? 3 : limit.value) })
    if (cursor.value) params.set('cursor', cursor.value)
    if (query.value) params.set('q', query.value)
    if (status.value) params.set('status', status.value)
    const { data } = await api.request<DeckList>(`/decks?${params}`, { schema: 'DeckList' })
    if (!active || epoch !== loadEpoch || session.me?.user.id !== ownerId || !canRead.value) return
    const recovering: Deck[] = []
    // 删除已完成而原响应丢失时，服务器列表已无文稿，仍保留仅核对原请求的入口。
    if (status.value === 'trashed') {
      for (let index = 0; index < sessionStorage.length; index++) {
        const key = sessionStorage.key(index)
        if (!key?.startsWith(`aippt:deck-lifecycle:${ownerId}:`) || !key.endsWith(':purge'))
          continue
        try {
          const pending = JSON.parse(sessionStorage.getItem(key)!)
          const snapshot = pending.deckSnapshot as Deck
          if (
            pending.ownerId === ownerId &&
            pending.action === 'purge' &&
            snapshot?.ownerId === ownerId &&
            snapshot.id === pending.deckId &&
            !publicValidator.check('Deck', snapshot).length &&
            !data.items.some((deck) => deck.id === snapshot.id)
          )
            recovering.push(snapshot)
        } catch {
          /* 损坏的本地记录不能构造可操作文稿。 */
        }
      }
    }
    items.value = data.items
    pendingPurges.value = recovering
    nextCursor.value = data.nextCursor
    total.value = data.totalCount
  } catch (failure) {
    if (active && epoch === loadEpoch && canRead.value && session.me?.user.id === ownerId)
      error.value = failure instanceof Error ? failure.message : '文稿读取失败'
  } finally {
    if (epoch === loadEpoch) busy.value = false
  }
}
function clearFilters() {
  if (busy.value || !canRead.value) return
  draft.value = ''
  query.value = ''
  status.value = ''
  void refresh()
}
function refresh() {
  if (busy.value) return
  cursor.value = null
  history.value = []
  saveListLocation()
  return load()
}
function saveListLocation() {
  if (props.recent) return
  const params = new URLSearchParams()
  if (query.value) params.set('q', query.value)
  if (status.value) params.set('status', status.value)
  if (cursor.value) params.set('cursor', cursor.value)
  params.set('limit', String(limit.value))
  const hash = `#/library?${params}`
  if (window.location.hash !== hash)
    window.history.pushState({ library: { history: [...history.value] } }, '', hash)
}
function readListLocation() {
  if (props.recent || !window.location.hash.startsWith('#/library')) return
  const params = new URLSearchParams(window.location.hash.split('?')[1])
  query.value = (params.get('q') ?? '').slice(0, 200)
  draft.value = query.value
  status.value = Object.prototype.hasOwnProperty.call(statuses, params.get('status') ?? '')
    ? params.get('status')!
    : ''
  const size = Number(params.get('limit'))
  if ([10, 20, 50].includes(size)) limit.value = size
  cursor.value = params.get('cursor')
  const saved = window.history.state?.library?.history
  history.value =
    Array.isArray(saved) && saved.every((item) => item === null || typeof item === 'string')
      ? saved
      : []
}
function listPopstate() {
  if (props.recent || !window.location.hash.startsWith('#/library')) return
  readListLocation()
  ++loadEpoch
  busy.value = false
  void load()
}
function search() {
  if (busy.value) return
  query.value = draft.value.trim()
  refresh()
}
function selectStatus(value: string) {
  if (busy.value) return
  status.value = value
  refresh()
}
function next() {
  if (!nextCursor.value || busy.value) return
  history.value.push(cursor.value)
  cursor.value = nextCursor.value
  saveListLocation()
  void load()
}
function previous() {
  if (busy.value || !history.value.length) return
  cursor.value = history.value.pop() ?? null
  saveListLocation()
  void load()
}
onMounted(() => {
  readListLocation()
  window.addEventListener('popstate', listPopstate)
  void load()
})
onBeforeUnmount(() => {
  window.removeEventListener('popstate', listPopstate)
  active = false
  downloadsDialog.value?.close()
})
watch(canRead, (allowed) => {
  if (allowed) {
    void refresh()
    return
  }
  // 撤权后即使列表请求迟到，也不能恢复私有标题、分页或可操作的文稿快照。
  ++loadEpoch
  busy.value = false
  items.value = []
  pendingPurges.value = []
  pageCounts.value = {}
  total.value = null
  nextCursor.value = null
  history.value = []
  notice.value = ''
  error.value = ''
  metadataDeck.value = null
  lifecycleDeck.value = null
})
watch(canExportRead, (allowed) => {
  if (!allowed) {
    exportDeck.value = null
    closeDownloads()
  }
})
function menuItems(deck: Deck): MenuAction[] {
  return [
    ...(props.recent
      ? [
          {
            key: 'export',
            label: '导出历史',
            disabled: !canExportRead.value || deck.status === 'trashed',
          },
        ]
      : []),
    ...(deck.status === 'trashed'
      ? []
      : metadataActions(deck).map((action) => ({
          ...action,
          key: 'metadata:' + action.key,
          disabled:
            !canManage.value ||
            deck.status === 'needs_attention' ||
            deck.ownerId !== session.me?.user.id,
        }))),
    ...lifecycleActions(deck).map((action) => ({
      ...action,
      key: 'lifecycle:' + action.key,
      disabled: !canLifecycle(deck, action.key),
      danger: ['trash', 'purge'].includes(action.key),
    })),
  ]
}
function selectMenu(deck: Deck, key: string, trigger: HTMLElement) {
  if (key === 'export') openExports(deck, trigger)
  else if (key.startsWith('metadata:')) openMetadata(deck, key.slice(9) as MetadataAction, trigger)
  else if (key.startsWith('lifecycle:'))
    openLifecycle(deck, key.slice(10) as LifecycleAction, trigger)
}
const DeckColumn = ElTableColumn<Deck>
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
  min-width: 0;
}
.search-line {
  flex-wrap: wrap;
}
.search-line input {
  width: 300px;
}
.recent-overview .collection-toolbar {
  display: none;
}
.list-summary {
  margin-bottom: 16px;
  color: var(--ui-muted);
  font-size: 13px;
}
.deck-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
  gap: 22px;
}
.recent-grid {
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
}
.deck-card {
  min-width: 0;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  background: #fff;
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
  border-bottom: 1px solid var(--ui-border);
  border-radius: 8px 8px 0 0;
  background: #eef1f5;
}
.recent-cover :deep(.deck-cover-preview) {
  height: 100%;
  min-height: 0;
}
.cover-page-count {
  position: absolute;
  right: 10px;
  bottom: 9px;
  padding: 2px 6px;
  border-radius: 4px;
  color: #fff;
  background: #263547d9;
  font-size: 12px;
}
.deck-info {
  padding: 16px;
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
.deck-card .deck-title,
.deck-table .deck-title {
  display: block;
  min-height: 0;
  max-width: 100%;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--ui-text);
  text-align: left;
  font-size: 16px;
  font-weight: 550;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.deck-card .deck-title:hover {
  color: var(--ui-brand);
  background: transparent;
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
.unavailable-cover {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  aspect-ratio: 16 / 9;
  color: var(--ui-muted);
  background: #f0f2f5;
  border-radius: 8px 8px 0 0;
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
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.downloads-picker footer {
  display: flex;
  justify-content: flex-end;
  margin-top: 22px;
}
.deck-table-title {
  display: flex;
  align-items: center;
  gap: 10px;
}
</style>
