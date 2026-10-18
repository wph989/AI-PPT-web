<template>
  <div class="deck-overview" :class="{ 'recent-overview': recent }">
    <nav v-if="!recent" class="deck-status-tabs" aria-label="文稿状态">
      <button @click="selectStatus('')" :aria-current="status === '' ? 'page' : undefined">
        全部</button
      ><button
        v-for="(name, key) in statuses"
        :key="key"
        :disabled="!availableStatuses.includes(key)"
        :title="availableStatuses.includes(key) ? undefined : `${name}筛选尚未开放`"
        @click="selectStatus(key)"
        :aria-current="status === key ? 'page' : undefined"
      >
        {{ name }}
      </button>
    </nav>
    <p v-if="!recent" class="muted">
      回收站保留正文、历史版本和正式导出；已完成表示当前保存已确认且生成资格已解除。
    </p>
    <form class="deck-search" @submit.prevent="search">
      <label for="deck-search">搜索文稿</label>
      <div class="search-line">
        <input id="deck-search" v-model="draft" maxlength="200" placeholder="按标题搜索" /><button
          :disabled="busy"
        >
          搜索</button
        ><button type="button" @click="refresh" :disabled="busy || !canRead">刷新文稿</button>
      </div>
    </form>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!canRead" role="status" class="design-notice">当前账号没有个人文稿读取权限。</p>
    <p v-else-if="busy" role="status" class="design-notice">正在读取文稿…</p>
    <p v-else-if="error" role="alert" class="error">{{ error }}，请刷新重试。</p>
    <template v-else>
      <div class="list-summary">
        <span
          >{{ total === null ? '授权资源' : `符合条件 ${total} 条` }} · 本页
          {{ items.length }} 条</span
        >
        <div v-if="!recent" class="view-toggle">
          <span>显示方式</span
          ><button @click="layout = 'cards'" :aria-pressed="layout === 'cards'">卡片</button
          ><button @click="layout = 'list'" :aria-pressed="layout === 'list'">列表</button>
        </div>
      </div>
      <section v-if="pendingPurges.length" aria-label="待核对永久删除请求">
        <p role="status">以下文稿已不在服务器列表中，原删除请求的结果仍待核对。</p>
        <article v-for="pendingDeck in pendingPurges" :key="pendingDeck.id" class="deck-card">
          <div class="deck-info">
            <h3>{{ pendingDeck.title }}</h3>
            <button
              :disabled="!canLifecycle(pendingDeck, 'purge')"
              @click="openLifecycle(pendingDeck, 'purge', $event)"
            >
              核对永久删除
            </button>
          </div>
        </article>
      </section>
      <div
        v-if="items.length"
        class="deck-grid"
        :class="{ 'as-list': layout === 'list', 'recent-grid': recent }"
      >
        <article v-for="item in items" :key="item.id" class="deck-card">
          <div v-if="recent" class="recent-cover">
            <DeckCover
              :deck-id="item.id"
              :title="item.title"
              :updated-at="item.updatedAt"
              @loaded="pageCounts[item.id] = $event"
            />
          </div>
          <div class="deck-info">
            <h3>{{ item.title }}</h3>
            <span v-if="item.favorite" class="favorite-mark">★ 已收藏</span>
            <p>{{ statuses[item.status] }}</p>
            <p v-if="item.status === 'trashed' && item.purgeAfter" class="muted">
              预计清理：{{ new Date(item.purgeAfter).toLocaleString('zh-CN', { hour12: false }) }}
            </p>
            <div class="row-actions">
              <button
                :disabled="
                  !canAuthoring || item.status === 'trashed' || item.status === 'needs_attention'
                "
                :title="canAuthoring ? undefined : '当前账号没有会话读取权限'"
                @click="emit('open', item.id)"
              >
                打开会话
              </button>
              <button
                :disabled="!canExportRead || item.status === 'trashed'"
                :title="canExportRead ? undefined : '当前账号没有导出历史读取权限'"
                @click="openExports(item, $event)"
              >
                导出历史
              </button>
              <details class="deck-menu">
                <summary>文稿操作</summary>
                <div class="deck-menu-items">
                  <button
                    v-for="action in item.status === 'trashed' ? [] : metadataActions(item)"
                    :key="action.key"
                    :disabled="
                      !canManage ||
                      item.status === 'needs_attention' ||
                      item.ownerId !== session.me?.user.id
                    "
                    @click="openMetadata(item, action.key, $event)"
                  >
                    {{ action.label }}
                  </button>
                  <button
                    v-for="action in lifecycleActions(item)"
                    :key="action.key"
                    :disabled="!canLifecycle(item, action.key)"
                    @click="openLifecycle(item, action.key, $event)"
                  >
                    {{ action.label }}
                  </button>
                </div>
              </details>
            </div>
            <div class="deck-metadata">
              <span v-if="!recent && item.status !== 'trashed'" class="cover-placeholder"
                ><DeckCover
                  :deck-id="item.id"
                  :title="item.title"
                  :updated-at="item.updatedAt"
                  @loaded="pageCounts[item.id] = $event" /></span
              ><span
                >{{
                  pageCounts[item.id] === undefined ? '页数待读取' : `${pageCounts[item.id]} 页`
                }}
                · 个人空间 · {{ session.me?.user.displayName
                }}<small
                  >更新：{{
                    new Date(item.updatedAt).toLocaleString('zh-CN', { hour12: false })
                  }}</small
                ></span
              >
            </div>
            <p v-if="!recent" class="retention-note">
              历史版本与正式导出长期保留；归档不清理，主动清理前需核对受保护引用。
            </p>
          </div>
        </article>
      </div>
      <div v-else class="design-card design-empty">
        <strong>{{ query ? '没有匹配的演示文稿' : '还没有演示文稿' }}</strong>
        <p>
          {{
            query
              ? '试试其他名称，或清空搜索。'
              : '创建后的文稿将在这里显示。可从左侧新建空白文稿。'
          }}
        </p>
      </div>
      <div v-if="!recent" class="design-pager">
        <span>{{ total === null ? '总数待统计' : `共 ${total} 份` }}</span
        ><label
          >每页<select v-model.number="limit" @change="refresh">
            <option :value="10">10</option>
            <option :value="20">20</option>
            <option :value="50">50</option></select
          >份</label
        >
        <div class="row-actions">
          <button :disabled="busy || !history.length" @click="previous">上一页</button
          ><button :disabled="busy || !nextCursor" @click="next">下一页</button>
        </div>
      </div>
      <label v-if="!recent" class="import-button">
        导入已修改的 PPTX
        <input
          class="visually-hidden"
          type="file"
          accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          @change="importFile"
        />
      </label>
    </template>
    <ExportHistory
      v-if="exportDeck"
      :key="exportDeck.id"
      :deck="exportDeck"
      :trigger="exportTrigger"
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
import { publicValidator } from '@aippt/protocol/validate'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Deck, DeckList } from '@aippt/protocol/types'
import ExportHistory from '../exports/ExportHistory.vue'
import DeckMetadataDialog from './DeckMetadataDialog.vue'
import DeckLifecycleDialog from './DeckLifecycleDialog.vue'
import { deckLifecycleRecoveryKey } from './deck-lifecycle-recovery'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
const props = defineProps<{ recent?: boolean }>()
const emit = defineEmits<{
  open: [deckId: string]
  importFile: [file: File, trigger: HTMLElement]
}>()
const session = useSession()
const DeckCover = defineAsyncComponent(() => import('./DeckCover.vue'))
const pageCounts = ref<Record<string, number>>({})
const canRead = computed(() => session.me?.personalActions.includes('deck.read'))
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
function openMetadata(deck: Deck, action: MetadataAction, event: Event) {
  if (!canManage.value || deck.ownerId !== session.me?.user.id) return
  metadataDeck.value = deck
  metadataAction.value = action
  const details = (event.currentTarget as HTMLElement).closest('details')
  metadataTrigger.value = details?.querySelector('summary') ?? (event.currentTarget as HTMLElement)
  details?.removeAttribute('open')
}
function metadataChanged(_deck: Deck, message: string) {
  notice.value = message
  refresh()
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
function openLifecycle(deck: Deck, action: LifecycleAction, event: Event) {
  if (!canLifecycle(deck, action)) return
  lifecycleDeck.value = deck
  lifecycleAction.value = action
  const details = (event.currentTarget as HTMLElement).closest('details')
  lifecycleTrigger.value = details?.querySelector('summary') ?? (event.currentTarget as HTMLElement)
  details?.removeAttribute('open')
}
function lifecycleChanged(message: string) {
  notice.value = message
  refresh()
}
const canAuthoring = computed(
  () => canRead.value && session.me?.personalActions.includes('authoring.read')
)
const canExportRead = computed(
  () => canRead.value && session.me?.personalActions.includes('export.read')
)
const exportDeck = ref<Deck | null>(null),
  exportTrigger = ref<HTMLElement | null>(null)
function openExports(deck: Deck, event: Event) {
  exportTrigger.value = event.currentTarget as HTMLElement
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
// 状态名称可用于展示，但只有已接通的查询条件允许提交，不能把未开放误报为空。
const availableStatuses: string[] = [
  'draft',
  'generating',
  'archived',
  'trashed',
  'needs_attention',
  'completed',
]
let active = true
async function load() {
  if (!canRead.value || busy.value) return
  busy.value = true
  error.value = ''
  items.value = []
  pendingPurges.value = []
  const ownerId = session.me?.user.id
  try {
    // 服务端决定授权和总数；封面独立惰性读取当前权威正文，不使用原型示例数据。
    const params = new URLSearchParams({ limit: String(props.recent ? 3 : limit.value) })
    if (cursor.value) params.set('cursor', cursor.value)
    if (query.value) params.set('q', query.value)
    if (status.value) params.set('status', status.value)
    const { data } = await api.request<DeckList>(`/decks?${params}`, { schema: 'DeckList' })
    if (!active || session.me?.user.id !== ownerId || !canRead.value) return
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
    if (active && session.me?.user.id === ownerId)
      error.value = failure instanceof Error ? failure.message : '文稿读取失败'
  } finally {
    busy.value = false
  }
}
function refresh() {
  if (busy.value) return
  cursor.value = null
  history.value = []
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
  void load()
}
function previous() {
  if (busy.value || !history.value.length) return
  cursor.value = history.value.pop() ?? null
  void load()
}
onMounted(load)
onBeforeUnmount(() => {
  active = false
})
</script>
<style scoped>
.deck-status-tabs {
  display: flex;
  gap: 24px;
  margin: 20px 0 16px;
}
.deck-status-tabs button {
  border: 0;
  border-bottom: 2px solid transparent;
  padding: 8px 0;
  background: transparent;
  border-radius: 0;
  min-height: 32px;
  color: #52647d;
}
.deck-status-tabs button[aria-current='page'] {
  color: #3157d5;
  border-bottom-color: #3157d5;
}
.deck-search {
  margin: 14px 0 10px;
}
.deck-search label {
  display: block;
  margin-bottom: 6px;
  font-size: 15px;
}
.search-line {
  display: flex;
  align-items: center;
  gap: 8px;
}
.search-line input {
  max-width: 420px;
}
.list-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: #52647d;
  font-size: 15px;
  margin: 12px 0 20px;
}
.list-summary .view-toggle {
  align-items: center;
}
.deck-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}
.deck-card {
  border: 1px solid #e1e7ef;
  border-radius: 10px;
  background: white;
  overflow: visible;
}
.deck-info {
  padding: 20px;
}
.deck-info h3 {
  font-size: 16px;
  margin-bottom: 12px;
  overflow-wrap: anywhere;
}
.favorite-mark {
  color: #3157d5;
  font-size: 14px;
}
.deck-info > p {
  color: #52647d;
  font-size: 15px;
}
.deck-info .row-actions {
  margin: 12px 0;
}
.deck-info .row-actions > button {
  min-height: 34px;
  padding: 6px 10px;
  font-size: 15px;
}
.deck-menu {
  position: relative;
}
.deck-menu summary {
  font-size: 15px;
  color: #3157d5;
  cursor: pointer;
}
.deck-menu-items {
  position: absolute;
  z-index: 3;
  width: 140px;
  top: 28px;
  background: white;
  padding: 8px;
  border: 1px solid #dbe3f1;
  border-radius: 8px;
  box-shadow: 0 8px 24px #17294918;
}
.deck-menu-items button {
  display: flex;
  border: 0;
  width: 100%;
  justify-content: flex-start;
  font-size: 15px;
}
.deck-metadata {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 12px 0;
  font-size: 15px;
  color: #52647d;
}
.deck-metadata small {
  display: block;
  font-size: 15px;
}
.cover-placeholder {
  width: 76px;
  height: 43px;
  background: #f1f5ff;
  border: 1px solid #e0e7f4;
  color: #52647d;
  display: grid;
  place-items: center;
}
.deck-info .retention-note {
  margin: 0;
  font-size: 15px;
  color: #7b8ba4;
}
.as-list {
  display: block;
}
.as-list .deck-card {
  margin-bottom: 12px;
}
.as-list .deck-info {
  display: grid;
  grid-template-columns: 1.5fr 0.6fr 1.5fr 1.6fr;
  align-items: center;
  gap: 16px;
}
.as-list .retention-note {
  grid-column: 1/-1;
}
.as-list .deck-info h3,
.as-list .deck-info p {
  margin: 0;
}
.recent-grid {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.recent-cover {
  aspect-ratio: 16/9;
  display: grid;
  place-items: center;
  color: #7b8ba4;
  font-size: 15px;
  background: #eef2f8;
  margin: 12px;
  border: 1px solid #dfe6f2;
}
.recent-overview .deck-search {
  position: absolute;
  top: -12px;
  right: 110px;
  width: 250px;
  margin: 0;
}
.recent-overview .deck-search label {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.recent-overview .search-line > button {
  display: none;
}
.recent-overview .search-line input {
  height: 35px;
  font-size: 15px;
}
.recent-overview .deck-grid {
  margin-top: 20px;
}
.recent-overview .list-summary {
  display: none;
}
.recent-overview .deck-info {
  padding: 8px 16px 14px;
}
.recent-overview .deck-info h3 {
  font-size: 15px;
}
.recent-overview .deck-metadata {
  margin-bottom: 0;
}
.recent-overview .cover-placeholder {
  display: none;
}
.recent-overview .row-actions {
  display: none;
}
.import-button {
  display: inline-flex;
  align-items: center;
  min-height: 38px;
  padding: 0 14px;
  border: 1px solid #cbd6e8;
  border-radius: 8px;
  color: #3157d5;
  background: #fff;
  cursor: pointer;
  margin-top: 28px;
}
.import-button:hover,
.import-button:focus-within {
  border-color: #3157d5;
  background: #f6f8ff;
}
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
