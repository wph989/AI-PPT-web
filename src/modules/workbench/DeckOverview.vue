<template>
  <div
    ref="overview"
    class="deck-overview"
    :class="{ 'recent-overview': recent }"
    @keydown.esc="closeMenus(true)"
  >
    <div v-if="!recent" class="page-actions">
      <slot name="actions" />
      <button
        type="button"
        :disabled="busy || !!error || !canExportRead"
        :title="
          !canExportRead ? '需要文稿和导出历史读取权限' : error ? '请先重新读取文稿' : undefined
        "
        @click="openDownloads"
      >
        下载记录
      </button>
    </div>
    <nav v-if="!recent" class="deck-status-tabs" aria-label="文稿状态">
      <button
        :disabled="busy || !canRead"
        @click="selectStatus('')"
        :aria-current="status === '' ? 'page' : undefined"
      >
        全部</button
      ><button
        v-for="(name, key) in statuses"
        :key="key"
        :disabled="busy || !canRead"
        @click="selectStatus(key)"
        :aria-current="status === key ? 'page' : undefined"
      >
        {{ name }}
      </button>
    </nav>
    <details v-if="!recent" class="deck-lifecycle-help">
      <summary>归档与回收说明</summary>
      <p class="muted">
        历史版本与正式导出长期保留，归档不清理；移入回收站后可恢复，永久删除前需要确认。
      </p>
    </details>
    <div class="deck-toolbar">
      <div v-if="recent" class="recent-heading">
        <slot name="heading" /><span v-if="!busy && !error && canRead" class="muted">{{
          total === null ? `最近 ${items.length} 份` : `共 ${total} 份`
        }}</span>
      </div>
      <form class="deck-search" @submit.prevent="search">
        <label for="deck-search">搜索文稿</label>
        <div class="search-line">
          <input
            id="deck-search"
            v-model="draft"
            :disabled="busy || !canRead"
            maxlength="200"
            placeholder="按标题搜索"
          /><button :disabled="busy || !canRead">搜索</button
          ><button type="button" @click="refresh" :disabled="busy || !canRead">刷新文稿</button>
          <button
            v-if="!recent && (query || draft || status)"
            type="button"
            :disabled="busy || !canRead"
            @click="clearFilters"
          >
            清除筛选
          </button>
        </div>
      </form>
      <slot v-if="recent" name="browse" />
    </div>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!canRead" role="status" class="design-notice">当前账号没有个人文稿读取权限。</p>
    <p v-else-if="busy" role="status" class="design-notice">正在读取文稿…</p>
    <div v-else-if="error" class="load-error">
      <p role="alert" class="error">{{ error }}，请刷新重试。</p>
      <button type="button" @click="load">重新读取文稿</button>
    </div>
    <template v-else-if="canRead">
      <div class="list-summary">
        <span role="status"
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
        <article
          v-for="item in items"
          :key="item.id"
          :data-deck-id="item.id"
          :data-status="item.status"
          class="deck-card"
        >
          <button
            v-if="recent || (layout === 'cards' && item.status !== 'trashed')"
            class="recent-cover"
            :aria-label="`打开文稿：${item.title}`"
            :disabled="
              !canAuthoring || item.status === 'trashed' || item.status === 'needs_attention'
            "
            @click="emit('open', item.id)"
          >
            <DeckCover
              :deck-id="item.id"
              :title="item.title"
              :updated-at="item.updatedAt"
              @loaded="pageCounts[item.id] = $event"
            />
            <span v-if="pageCounts[item.id] !== undefined" class="cover-page-count">
              {{ pageCounts[item.id] }} 页
            </span>
          </button>
          <div v-else-if="!recent && layout === 'cards'" class="recent-cover unavailable-cover">
            <span>回收站文稿<br /><small>恢复后可查看封面</small></span>
          </div>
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
              <span v-if="item.favorite" class="favorite-mark">★ 已收藏</span>
            </div>
            <p class="deck-status" :data-status="item.status">{{ statuses[item.status] }}</p>
            <p v-if="item.status === 'trashed' && item.purgeAfter" class="muted purge-date">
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
                打开文稿
              </button>
              <button
                :disabled="!canExportRead || item.status === 'trashed'"
                :title="canExportRead ? undefined : '当前账号没有导出历史读取权限'"
                @click="openExports(item, $event)"
              >
                导出历史
              </button>
              <details class="deck-menu" @toggle="menuToggled">
                <summary :aria-label="recent ? `文稿操作：${item.title}` : undefined">
                  <span v-if="recent" aria-hidden="true">⋯</span
                  ><template v-else>文稿操作</template>
                </summary>
                <div class="deck-menu-items">
                  <button
                    v-if="recent"
                    :disabled="!canExportRead || item.status === 'trashed'"
                    @click="openExports(item, $event)"
                  >
                    导出历史
                  </button>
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
              <button
                v-if="!recent && layout === 'list' && item.status !== 'trashed'"
                type="button"
                class="cover-placeholder"
                :aria-label="`打开文稿：${item.title}`"
                :disabled="!canAuthoring || item.status === 'needs_attention'"
                @click="emit('open', item.id)"
              >
                <DeckCover
                  :deck-id="item.id"
                  :title="item.title"
                  :updated-at="item.updatedAt"
                  @loaded="pageCounts[item.id] = $event"
                /></button
              ><span v-if="!recent"
                >{{
                  item.status === 'trashed'
                    ? '回收站文稿'
                    : pageCounts[item.id] === undefined
                      ? '页数待读取'
                      : `${pageCounts[item.id]} 页`
                }}
                · 个人空间 · {{ session.me?.user.displayName
                }}<small
                  >更新：{{
                    new Date(item.updatedAt).toLocaleString('zh-CN', { hour12: false })
                  }}</small
                ></span
              ><span v-else
                >编辑于
                {{ new Date(item.updatedAt).toLocaleString('zh-CN', { hour12: false }) }}</span
              >
            </div>
            <p
              v-if="!recent && ['trashed', 'needs_attention'].includes(item.status)"
              class="retention-note"
            >
              {{
                item.status === 'trashed'
                  ? '恢复不会重启旧任务；永久删除前请核对完整标题。'
                  : '文稿正在恢复或回收，请从文稿操作核对原请求。'
              }}
            </p>
          </div>
        </article>
      </div>
      <div v-else class="design-card design-empty">
        <strong>{{
          query
            ? '没有匹配的演示文稿'
            : status
              ? `暂无${statuses[status as keyof typeof statuses]}文稿`
              : '还没有演示文稿'
        }}</strong>
        <p>
          {{
            query
              ? '试试其他名称，或清空搜索。'
              : status
                ? '可以切换文稿状态，或清除筛选查看其他文稿。'
                : '创建后的文稿将在这里显示。可从左侧新建空白文稿。'
          }}
        </p>
      </div>
      <div v-if="!recent" class="design-pager">
        <span
          >{{ total === null ? '总数待统计' : `共 ${total} 份` }} · 第 {{ history.length + 1
          }}{{
            total !== null ? ` / ${Math.max(history.length + 1, Math.ceil(total / limit), 1)}` : ''
          }}
          页</span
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
    </template>
    <label class="import-button">
      {{ recent ? '导入已有文稿 / Office 修改版' : '导入已修改的 PPTX' }}
      <input
        class="visually-hidden"
        type="file"
        accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
        @change="importFile"
      />
    </label>
    <dialog
      v-if="downloadsOpen"
      ref="downloadsDialog"
      class="resource-dialog downloads-picker"
      aria-labelledby="downloads-title"
      @cancel.prevent="closeDownloads"
    >
      <header>
        <h2 id="downloads-title" ref="downloadsHeading" tabindex="-1">下载记录</h2>
        <button type="button" @click="closeDownloads">关闭</button>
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
          <button class="primary" :disabled="!downloadDeckId || !canExportRead">
            查看导出历史
          </button>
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
function closeMenus(restoreFocus = false, except?: HTMLDetailsElement) {
  overview.value?.querySelectorAll<HTMLDetailsElement>('.deck-menu[open]').forEach((menu) => {
    if (menu === except) return
    menu.open = false
    if (restoreFocus) menu.querySelector('summary')?.focus()
  })
}
function menuToggled(event: Event) {
  const menu = event.currentTarget as HTMLDetailsElement
  if (!menu.open) return
  closeMenus(false, menu)
  if (props.recent) return
  menu.classList.remove('opens-up')
  const panel = menu.querySelector<HTMLElement>('.deck-menu-items')
  const bounds = panel?.getBoundingClientRect()
  // 靠近页面底部时向上展开，避免必须先滚动页面才能操作最后一项。
  if (
    bounds &&
    bounds.bottom > innerHeight &&
    menu.getBoundingClientRect().top > bounds.height + 70
  )
    menu.classList.add('opens-up')
}
function outsideMenu(event: PointerEvent) {
  if (!(event.target instanceof Element) || !event.target.closest('.deck-menu')) closeMenus()
}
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
function openMetadata(deck: Deck, action: MetadataAction, event: Event) {
  if (!canManage.value || deck.ownerId !== session.me?.user.id) return
  metadataDeck.value = deck
  metadataAction.value = action
  const details = (event.currentTarget as HTMLElement).closest('details')
  metadataTrigger.value = details?.querySelector('summary') ?? (event.currentTarget as HTMLElement)
  details?.removeAttribute('open')
}
async function metadataChanged(deck: Deck, message: string) {
  notice.value = message
  await refresh()
  // 列表刷新会替换原触发元素，保存成功后应定位新节点，不能向已移除的按钮返回焦点。
  await nextTick()
  const trigger = overview.value?.querySelector<HTMLElement>(`[data-deck-id="${deck.id}"] summary`)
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
function openLifecycle(deck: Deck, action: LifecycleAction, event: Event) {
  if (!canLifecycle(deck, action)) return
  lifecycleDeck.value = deck
  lifecycleAction.value = action
  const details = (event.currentTarget as HTMLElement).closest('details')
  lifecycleTrigger.value = details?.querySelector('summary') ?? (event.currentTarget as HTMLElement)
  details?.removeAttribute('open')
}
async function lifecycleChanged(message: string) {
  const deckId = lifecycleDeck.value?.id
  notice.value = message
  await refresh()
  await nextTick()
  const trigger = overview.value?.querySelector<HTMLElement>(`[data-deck-id="${deckId}"] summary`)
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
function openExports(deck: Deck, event: Event) {
  if (!canExportRead.value || deck.status === 'trashed') return
  const details = (event.currentTarget as HTMLElement).closest('details')
  exportTrigger.value = details?.querySelector('summary') ?? (event.currentTarget as HTMLElement)
  details?.removeAttribute('open')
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
  document.addEventListener('pointerdown', outsideMenu)
  void load()
})
onBeforeUnmount(() => {
  window.removeEventListener('popstate', listPopstate)
  active = false
  downloadsDialog.value?.close()
  document.removeEventListener('pointerdown', outsideMenu)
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
</script>
<style scoped>
.deck-status-tabs {
  display: flex;
  gap: 24px;
  margin: 20px 0 16px;
  flex-wrap: wrap;
  border-bottom: 1px solid #e1e7ef;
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
.deck-overview:not(.recent-overview) .deck-toolbar {
  padding: 16px 0;
  border-bottom: 1px solid #e1e7ef;
}
.deck-overview > .page-actions {
  justify-content: flex-end;
  margin-top: -4px;
}
.deck-lifecycle-help {
  font-size: 14px;
  color: #52647d;
}
.deck-lifecycle-help summary {
  cursor: pointer;
  width: fit-content;
}
.deck-lifecycle-help p {
  margin-top: 8px;
}
.deck-overview:not(.recent-overview) .deck-search {
  margin: 0;
}
.deck-overview:not(.recent-overview) .search-line input {
  width: min(420px, 40vw);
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
  /* 卡片以封面识别文稿，按可用宽度增列，避免宽屏仍只有两张过宽卡片。 */
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 20px;
}
.deck-card {
  position: relative;
  border: 1px solid #e1e7ef;
  border-radius: 12px;
  background: white;
  overflow: visible;
}
.deck-info {
  padding: 20px;
}
.deck-grid:not(.as-list):not(.recent-grid) .deck-info {
  padding: 4px 16px 16px;
}
.deck-grid:not(.as-list):not(.recent-grid) .deck-heading {
  flex-wrap: wrap;
  gap: 4px;
}
.deck-grid:not(.as-list):not(.recent-grid) .deck-heading h3 {
  flex-basis: 100%;
}
.deck-grid:not(.as-list):not(.recent-grid) .deck-title {
  min-height: 48px;
  white-space: normal;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.deck-grid:not(.as-list):not(.recent-grid) .favorite-mark {
  position: absolute;
  top: 20px;
  right: 20px;
  padding: 2px 8px;
  border-radius: 4px;
  background: #fff;
}
.unavailable-cover {
  display: grid;
  place-items: center;
  text-align: center;
  color: #52647d;
}
.unavailable-cover small {
  font-size: 14px;
}
.deck-info h3 {
  font-size: 16px;
  margin-bottom: 12px;
  overflow-wrap: anywhere;
}
.deck-overview:not(.recent-overview) .deck-info h3 {
  flex: 1;
  min-width: 0;
  margin: 0;
}
.deck-overview:not(.recent-overview) .deck-heading {
  display: flex;
  align-items: center;
  gap: 12px;
}
.deck-overview:not(.recent-overview) .favorite-mark {
  flex-shrink: 0;
  white-space: nowrap;
}
.deck-overview:not(.recent-overview) .deck-status {
  margin: 12px 0 0;
  display: inline-flex;
  align-items: center;
  justify-self: start;
  width: fit-content;
  border-radius: 4px;
  padding: 4px 9px;
  color: #52647d;
  background: #f1f4f9;
  font-size: 14px;
}
.deck-overview:not(.recent-overview) .deck-status[data-status='generating'],
.deck-overview:not(.recent-overview) .deck-status[data-status='completed'] {
  color: #3157d5;
  background: #edf2ff;
}
.deck-overview:not(.recent-overview) .deck-status[data-status='needs_attention'] {
  color: #875215;
  background: #fff3dc;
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
  right: 0;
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
.deck-overview:not(.recent-overview) .deck-menu.opens-up .deck-menu-items {
  top: auto;
  bottom: calc(100% + 8px);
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
  padding: 0;
  flex-shrink: 0;
  overflow: hidden;
  display: block;
  min-height: 0;
}
.cover-placeholder :deep(.deck-cover-preview) {
  min-height: 0;
  font-size: 11px;
}
.deck-info .retention-note {
  margin: 0;
  font-size: 15px;
  color: #52647d;
}
.as-list {
  display: block;
}
.as-list .deck-card {
  margin-bottom: 0;
  border-radius: 0;
  border: 0;
  border-bottom: 1px solid #e1e7ef;
}
.as-list {
  border: 1px solid #e1e7ef;
  border-radius: 12px;
  background: #fff;
}
.as-list .deck-card:first-child {
  border-radius: 12px 12px 0 0;
}
.as-list .deck-card:last-child {
  border-bottom: 0;
  border-radius: 0 0 12px 12px;
}
.as-list .deck-info {
  display: grid;
  grid-template-columns: minmax(160px, 1.4fr) 88px minmax(230px, 1.2fr) minmax(260px, auto);
  grid-template-areas: 'heading status metadata actions' 'note note metadata actions';
  align-items: center;
  gap: 10px 16px;
}
.as-list .deck-card[data-status='trashed'] .deck-info {
  grid-template-areas: 'heading status metadata actions' 'note note metadata actions' 'date date metadata actions';
}
.as-list .deck-heading {
  grid-area: heading;
  min-width: 0;
}
.as-list .deck-info .deck-status {
  grid-area: status;
  margin: 0;
}
.as-list .deck-metadata {
  grid-area: metadata;
  min-width: 0;
  margin: 0;
}
.as-list .deck-metadata > span {
  min-width: 0;
  overflow-wrap: anywhere;
}
.as-list .row-actions {
  grid-area: actions;
  justify-content: flex-end;
  flex-wrap: wrap;
}
.as-list .purge-date {
  grid-area: date;
}
.as-list .retention-note {
  grid-area: note;
}
.downloads-picker {
  width: min(640px, calc(100vw - 80px));
}
.downloads-picker header,
.downloads-picker footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
}
.downloads-picker h2 {
  margin: 0;
}
.downloads-picker label {
  display: block;
  margin: 20px 0 8px;
}
.downloads-picker select {
  width: 100%;
}
.downloads-picker footer {
  margin-top: 24px;
  justify-content: flex-end;
}
.as-list .deck-info h3,
.as-list .deck-info p {
  margin: 0;
}
.recent-grid {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.recent-cover {
  position: relative;
  width: calc(100% - 24px);
  min-height: 0;
  padding: 0;
  aspect-ratio: 16/9;
  /* button 的内部网格会按绝对定位预览的最小内容宽度收缩，块级承载保证封面可见。 */
  display: block;
  color: #7b8ba4;
  font-size: 15px;
  background: #eef2f8;
  margin: 12px;
  border: 1px solid #dfe6f2;
  overflow: hidden;
  border-radius: 6px;
}
.recent-cover:focus-visible {
  outline: 3px solid #92b0fb;
  outline-offset: 3px;
}
.cover-page-count {
  position: absolute;
  right: 10px;
  bottom: 10px;
  padding: 2px 8px;
  background: #172949d9;
  color: white;
  border-radius: 4px;
  font-size: 13px;
}
.recent-overview .deck-search {
  width: 300px;
  margin: 0;
}
.recent-overview .deck-toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 20px;
}
.recent-heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.recent-heading > span {
  font-size: 14px;
}
.recent-overview .deck-search label {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.recent-overview .search-line > button[type='button'] {
  display: none;
}
.recent-overview .search-line input {
  height: 40px;
  font-size: 15px;
}
.recent-overview .deck-grid {
  margin-top: 20px;
}
.recent-overview .list-summary {
  display: none;
}
.recent-overview .deck-info {
  position: relative;
  padding: 8px 16px 16px;
}
.recent-overview .deck-info h3 {
  font-size: 15px;
  margin: 0 38px 8px 0;
}
.deck-title {
  display: block;
  width: 100%;
  border: 0;
  padding: 0;
  background: transparent;
  color: #172949;
  font: inherit;
  font-weight: 600;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.deck-title:hover:enabled {
  color: #3157d5;
}
.deck-title:focus-visible,
.deck-menu summary:focus-visible {
  outline: 3px solid #92b0fb;
  outline-offset: 3px;
}
.recent-overview .deck-metadata {
  margin-bottom: 0;
}
.recent-overview .cover-placeholder {
  display: none;
}
.recent-overview .row-actions {
  position: absolute;
  top: 0;
  right: 12px;
  margin: 0;
}
.recent-overview .row-actions > button {
  display: none;
}
.recent-overview .deck-menu summary {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 6px;
  font-size: 24px;
  list-style: none;
}
.recent-overview .deck-menu summary::-webkit-details-marker {
  display: none;
}
.recent-overview .deck-menu summary:hover,
.recent-overview .deck-menu[open] summary {
  background: #eef3ff;
}
/* 向封面一侧展开，避免首页底部的操作被视口裁掉；右对齐也不挤占相邻卡片。 */
.recent-overview .deck-menu-items {
  top: auto;
  bottom: calc(100% + 8px);
  right: 0;
  width: 170px;
}
.load-error {
  padding: 20px 0;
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
