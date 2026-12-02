<template>
  <section
    class="mx-auto w-full max-w-[1680px] px-[var(--workspace-gutter)] py-7 pb-12"
    :aria-labelledby="sourceKnowledge ? 'sources-title' : 'knowledge-title'"
    :aria-busy="busy || checkingAuthorization"
    :inert="checkingAuthorization"
  >
    <PageHeader
      v-if="!sourceKnowledge"
      id="knowledge-title"
      tag="h1"
      title="知识库"
      description="按主题整理资料，在创作中随时引用。"
    >
      <template #actions>
        <Button
          :disabled="!!createReason"
          :title="createReason || '新建知识库'"
          @click="open(null, $event)"
        >
          ＋ 新建知识库
        </Button>
      </template>
    </PageHeader>
    <div v-show="!sourceKnowledge" class="space-y-5">
      <div
        class="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-secondary px-4 py-3"
      >
        <div class="flex items-center gap-3">
          <label :for="scopeId" class="whitespace-nowrap text-sm font-medium text-foreground">
            知识库范围
          </label>
          <Select
            :id="scopeId"
            v-model="scope"
            :options="scopeOptions"
            :disabled="busy || editorOpen || !!sourceKnowledge"
            class="w-56"
            @change="changeScope"
          />
        </div>
        <span class="text-xs text-muted-foreground">
          {{ scope === 'personal' ? '个人资料' : '团队共享资料' }}
        </span>
        <LoadMoreButton
          v-if="session.workspaceCursor"
          :disabled="session.busy || editorOpen || !!sourceKnowledge"
          @click="session.moreWorkspaces"
        >
          加载更多团队
        </LoadMoreButton>
        <Button v-if="authorizationFailed" variant="outline" size="sm" @click="refreshCurrentScope">
          重新核对团队权限
        </Button>
      </div>
      <Alert
        v-if="canRead && (!canCreate || !actions.includes('source.read'))"
        tone="info"
        role="status"
      >
        <span v-if="!canCreate">当前范围可查看知识库，新建需要知识库创建权限。</span>
        <span v-if="!actions.includes('source.read')">查看库内资料还需要资料读取权限。</span>
      </Alert>
      <form class="flex flex-wrap items-end gap-3" @submit.prevent="search">
        <div class="min-w-[240px] max-w-sm flex-1 space-y-1.5">
          <label :for="searchId" class="block text-sm font-medium text-foreground"
            >搜索知识库</label
          >
          <Input
            :id="searchId"
            v-model="queryDraft"
            clearable
            :disabled="busy || editorOpen || !!sourceKnowledge"
            maxlength="200"
            placeholder="按知识库名称或简介查询"
            @clear="clearSearch"
          />
        </div>
        <Button :disabled="busy || !canRead || editorOpen" type="submit" variant="secondary">
          查询
        </Button>
        <Button
          v-if="queryDraft || query"
          variant="outline"
          :disabled="busy || editorOpen"
          @click="clearSearch"
        >
          清除搜索
        </Button>
        <Button variant="outline" :disabled="busy || !canRead || editorOpen" @click="load()">
          刷新列表
        </Button>
      </form>
      <Alert v-if="listError" tone="error">
        {{ listError }}{{ items.length ? '；当前显示上次成功读取的快照。' : '' }}
      </Alert>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
      <div class="flex items-center justify-between gap-4">
        <p class="text-sm text-muted-foreground">
          本页 {{ items.length }} 个知识库 · {{ total === null ? '总数待统计' : `共 ${total} 个` }}
        </p>
        <ToggleGroup v-model="layout" :items="layoutOptions" label="知识库显示方式" />
      </div>
      <div
        v-if="layout === 'cards' && items.length"
        class="catalog-cards grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5"
      >
        <Card
          v-for="item in items"
          :key="item.id"
          class="resource-card flex flex-col overflow-hidden rounded-xl transition-colors duration-[180ms] ease-[var(--ease-apple)] hover:border-[#C6C6CC]"
        >
          <div class="resource-card-body flex flex-1 flex-col p-4">
            <div class="mb-3.5 flex items-center justify-between">
              <BookOpen class="size-5 text-primary" aria-hidden="true" />
              <Badge :tone="item.visibility === 'private' ? 'neutral' : 'brand'">
                {{ item.visibility === 'private' ? '个人' : '团队共享' }}
              </Badge>
            </div>
            <h2>
              <button
                type="button"
                class="line-clamp-2 text-left text-base font-semibold leading-snug text-foreground hover:text-primary disabled:text-muted-foreground disabled:cursor-not-allowed cursor-pointer"
                :title="item.name"
                :disabled="editorOpen || !!sourceKnowledge || !actions.includes('source.read')"
                @click="openSources(item, $event)"
              >
                {{ item.name }}
              </button>
            </h2>
            <p
              class="mt-2 line-clamp-3 whitespace-pre-wrap break-words text-sm text-muted-foreground"
            >
              {{ item.description || '暂无说明' }}
            </p>
            <p class="mt-auto pt-4 text-xs text-muted-foreground tabular-nums">
              {{ item.documentCount }} 份资料 · 已启用
              {{ item.enabledDocumentCount ?? '待统计' }} 份
            </p>
            <div class="mt-3.5 flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <Button
                variant="secondary"
                size="sm"
                :disabled="editorOpen || !!sourceKnowledge || !actions.includes('source.read')"
                :title="
                  actions.includes('source.read') ? '查看资料' : '需要资料读取权限才能查看资料'
                "
                @click="openSources(item, $event)"
              >
                查看资料
              </Button>
              <Button
                variant="outline"
                size="sm"
                :disabled="editorOpen || !!sourceKnowledge"
                @click="open(item.id, $event)"
              >
                {{ manages(item) ? '编辑知识库' : '查看知识库' }}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                class="text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)]"
                :disabled="
                  editorOpen || !!sourceKnowledge || !manages(item) || !managesSources(item)
                "
                :title="
                  manages(item) && managesSources(item)
                    ? '删除知识库'
                    : '需要知识库和资料管理权限才能删除'
                "
                @click="openDelete(item, $event)"
              >
                删除知识库
              </Button>
            </div>
          </div>
        </Card>
      </div>
      <div v-if="layout === 'list' || !items.length">
        <Table v-if="layout === 'list' && items.length" class="resource-table">
          <TableHeader>
            <TableRow>
              <TableHead class="min-w-[200px]">知识库</TableHead>
              <TableHead class="min-w-[180px]">说明</TableHead>
              <TableHead class="min-w-[140px]">资料</TableHead>
              <TableHead class="min-w-[120px]">范围</TableHead>
              <TableHead class="min-w-[240px]">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow
              v-for="item in items"
              :key="item.id"
              :data-selected="(editorOpen && editingId === item.id) || undefined"
            >
              <TableCell>
                <button
                  type="button"
                  class="text-left font-medium text-foreground hover:text-primary disabled:text-muted-foreground disabled:cursor-not-allowed cursor-pointer"
                  :title="item.name"
                  :disabled="editorOpen || !!sourceKnowledge || !actions.includes('source.read')"
                  @click="openSources(item, $event)"
                >
                  {{ item.name }}
                </button>
              </TableCell>
              <TableCell class="text-muted-foreground">
                {{ item.description || '暂无说明' }}
              </TableCell>
              <TableCell class="whitespace-nowrap">
                <span class="font-medium">{{ item.documentCount }} 份</span>
                <small class="block text-xs text-muted-foreground">
                  {{
                    item.enabledDocumentCount === null || item.enabledDocumentCount === undefined
                      ? '启用数量待统计'
                      : `已启用 ${item.enabledDocumentCount} 份`
                  }}
                </small>
              </TableCell>
              <TableCell class="whitespace-nowrap">
                <Badge :tone="item.visibility === 'private' ? 'neutral' : 'brand'">
                  {{ item.visibility === 'private' ? '个人' : '团队共享' }}
                </Badge>
              </TableCell>
              <TableCell class="whitespace-nowrap">
                <div class="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    :disabled="editorOpen || !!sourceKnowledge || !actions.includes('source.read')"
                    :title="
                      actions.includes('source.read') ? '查看资料' : '需要资料读取权限才能查看资料'
                    "
                    @click="openSources(item, $event)"
                  >
                    查看资料
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    :disabled="editorOpen || !!sourceKnowledge"
                    @click="open(item.id, $event)"
                  >
                    {{ manages(item) ? '编辑知识库' : '查看知识库' }}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    class="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    :disabled="
                      editorOpen || !!sourceKnowledge || !manages(item) || !managesSources(item)
                    "
                    :title="
                      manages(item) && managesSources(item)
                        ? '删除知识库'
                        : '需要知识库和资料管理权限才能删除'
                    "
                    @click="openDelete(item, $event)"
                  >
                    删除知识库
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <EmptyState v-if="!items.length" :title="emptyText" role="status" />
      </div>
      <CursorPager
        id="knowledge-page-size"
        :page="pageIndex + 1"
        :count="items.length"
        :total="total"
        v-model:size="limit"
        :has-next="!!nextCursor"
        :disabled="busy || editorOpen || !!sourceKnowledge"
        @previous="previous"
        @next="next"
        @size="resetPage"
      />
    </div>
    <Alert
      v-if="
        pendingDeletions.length &&
        actions.includes('knowledge.manage') &&
        actions.includes('source.manage')
      "
      tone="warning"
      class="mt-5 space-y-2"
      aria-label="待核对知识库删除请求"
    >
      <h2 class="text-sm font-semibold">待核对知识库删除请求</h2>
      <p class="text-xs">下列记录来自当前账号保存的原请求，仍需服务器核对。</p>
      <div v-for="item in pendingDeletions" :key="item.id" class="flex items-center gap-3">
        <span>{{ item.name }}</span>
        <Button variant="outline" size="sm" @click="openDelete(item, $event)">
          核对原知识库删除
        </Button>
      </div>
    </Alert>
    <KnowledgeDeleteDialog
      v-if="deleting"
      :knowledge="deleting"
      :can-manage="manages(deleting) && managesSources(deleting)"
      :can-read-task="actions.includes('task.read')"
      @close="closeDelete"
      @changed="deletionChanged"
    />
    <div v-if="sourceKnowledge" class="min-w-0">
      <SourceDocuments
        :key="sourceKnowledge.id"
        standalone
        :knowledge="sourceKnowledge"
        :actions="actions"
        :can-manage="managesSources(sourceKnowledge)"
        @close="closeSources"
        @changed="refreshWorkspace"
        @locked="sourceLocked = $event"
      >
        <template #settings>
          <Button
            variant="outline"
            size="sm"
            :disabled="sourceLocked || editorOpen"
            @click="open(sourceKnowledge.id, $event)"
          >
            {{ manages(sourceKnowledge) ? '知识库设置' : '查看知识库设置' }}
          </Button>
        </template>
      </SourceDocuments>
    </div>
    <KnowledgeEditor
      v-if="editorOpen"
      :knowledge-id="editingId"
      :workspace-id="workspaceId"
      :actions="actions"
      @close="close"
      @changed="changed"
    />
  </section>
</template>
<script setup lang="ts">
import { BookOpen } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import ToggleGroup from '@/components/ui/ToggleGroup.vue'
import PageHeader from '../ui/PageHeader.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'

import {
  computed,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  ref,
  useId,
  watch,
} from 'vue'
import type { KnowledgeBase, KnowledgeList, Workspace } from '@aippt/protocol/types'
import { api, isAccessDenied } from '../shared/api'
import { managesResource } from '../shared/team-admin'
import { useSession } from '../identity/session'
import { useCursorList } from '../shared/cursor-list'
import KnowledgeEditor from './KnowledgeEditor.vue'
import CursorPager from '../ui/CursorPager.vue'
import SourceDocuments from './SourceDocuments.vue'
import KnowledgeDeleteDialog from './KnowledgeDeleteDialog.vue'
import { pendingKnowledgeDeletions } from './knowledge-command-recovery'
const session = useSession()
const scopeId = useId(),
  searchId = useId()
const scopeOptions = computed(() => [
  { label: '我的知识库', value: 'personal' },
  ...session.workspaces.map((team) => ({ label: team.name, value: team.id })),
])
const sourceLocked = ref(false)
const layout = ref<'cards' | 'list'>('list')
const layoutOptions = [
  { value: 'cards', label: '卡片' },
  { value: 'list', label: '列表' },
]
const scope = ref('personal'),
  teamActions = ref<string[]>([]),
  checkingAuthorization = ref(false),
  authorizationFailed = ref(false),
  error = ref(''),
  notice = ref(''),
  query = ref(''),
  queryDraft = ref('')
const editorOpen = ref(false),
  editingId = ref<string | null>(null)
const sourceKnowledge = ref<KnowledgeBase | null>(null)
const deleting = ref<KnowledgeBase | null>(null),
  pendingDeletions = ref<KnowledgeBase[]>([])
const workspaceId = computed(() => (scope.value === 'personal' ? null : scope.value))
const actions = computed(() =>
  workspaceId.value ? teamActions.value : (session.me?.personalActions ?? [])
)
const canRead = computed(() => actions.value.includes('knowledge.read')),
  canCreate = computed(() => actions.value.includes('knowledge.create'))
const createReason = computed(() => {
  if (!canCreate.value) return '当前范围没有新建知识库的权限'
  if (busy.value) return '正在读取知识库，请稍候'
  return editorOpen.value ? '请先关闭当前知识库编辑' : ''
})
const focusHeading = () => document.getElementById('knowledge-title')?.focus()
let trigger: HTMLElement | null = null,
  sourceTrigger: HTMLElement | null = null,
  active = true,
  requestEpoch = 0,
  scopeEpoch = 0
const owner = computed(() => session.me?.user.id ?? '')
const {
  items,
  busy,
  error: listError,
  limit,
  nextCursor,
  pageIndex,
  total,
  load,
  resetPage,
  restart,
  previous,
  next,
} = useCursorList<KnowledgeBase>({
  // 缓存页面停用期间不读取；回到页面时 onActivated 会重新核对授权再读。
  canRead: () => active && canRead.value,
  read: async (cursor, size) => {
    const epoch = requestEpoch
    error.value = ''
    readPendingDeletions()
    const params = new URLSearchParams({ limit: String(size), query: query.value })
    if (cursor) params.set('cursor', cursor)
    try {
      return (
        await api.request<KnowledgeList>(`/knowledge-bases?${params}`, {
          schema: 'KnowledgeList',
          ...(workspaceId.value ? { workspaceId: workspaceId.value } : {}),
        })
      ).data
    } catch (failure) {
      // 列表自己会清空；这里收起依附于这个范围的资料工作区、编辑和删除窗口。
      if (epoch === requestEpoch && isAccessDenied(failure)) clearPrivateState()
      throw failure
    }
  },
  failureText: '知识库读取失败',
  keepOnFailure: (failure) => !isAccessDenied(failure),
})
// 资料工作区显示的是列表里那一项：列表重读后换成最新的记录。
watch(items, (list) => {
  const selected = list.find((item) => item.id === sourceKnowledge.value?.id)
  if (selected) sourceKnowledge.value = selected
})
/** 撤下依附于当前账号和范围的工作区、窗口及待核对记录；列表由调用方另行重读或清空。 */
function clearPrivateState() {
  requestEpoch++
  sourceKnowledge.value = null
  sourceLocked.value = false
  editorOpen.value = false
  deleting.value = null
  pendingDeletions.value = []
  notice.value = ''
}
watch(
  owner,
  () => {
    scopeEpoch++
    checkingAuthorization.value = false
    authorizationFailed.value = false
    clearPrivateState()
    teamActions.value = []
    scope.value = 'personal'
    query.value = ''
    queryDraft.value = ''
    restart()
  },
  { flush: 'sync' }
)
watch(
  canRead,
  (allowed) => {
    if (allowed) return
    clearPrivateState()
    restart()
  },
  { flush: 'sync' }
)
watch(
  () => actions.value.includes('source.read'),
  (allowed) => {
    if (!allowed) {
      sourceKnowledge.value = null
      sourceLocked.value = false
    }
  },
  { flush: 'sync' }
)
const manages = (item: KnowledgeBase) =>
  actions.value.includes('knowledge.manage') &&
  managesResource(item, actions.value, session.me?.user.id)
const managesSources = (item: KnowledgeBase) =>
  actions.value.includes('source.manage') &&
  managesResource(item, actions.value, session.me?.user.id)
function readPendingDeletions() {
  try {
    pendingDeletions.value = session.me
      ? pendingKnowledgeDeletions(session.me.user.id, workspaceId.value)
      : []
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '原删除记录无法恢复'
  }
}
function openDelete(item: KnowledgeBase, event: Event) {
  trigger = event.currentTarget as HTMLElement
  deleting.value = item
}
async function closeDelete() {
  deleting.value = null
  readPendingDeletions()
  await nextTick()
  trigger?.focus()
}
async function deletionChanged() {
  readPendingDeletions()
  await load()
}
function openSources(item: KnowledgeBase, event: Event) {
  if (
    sourceLocked.value ||
    editorOpen.value ||
    !canRead.value ||
    !actions.value.includes('source.read')
  )
    return
  // 工作区入口与设置弹窗入口分开保存，返回目录时不能聚焦已卸载的设置按钮。
  if (!sourceKnowledge.value) sourceTrigger = event.currentTarget as HTMLElement
  sourceKnowledge.value = item
}
async function closeSources() {
  if (sourceLocked.value) return
  sourceKnowledge.value = null
  sourceLocked.value = false
  await nextTick()
  if (sourceTrigger?.isConnected) sourceTrigger.focus()
  else focusHeading()
}
async function refreshWorkspace() {
  const selected = sourceKnowledge.value
  await load()
  // 搜索/分页可能不再包含当前库，设置保存后仍需单独核对当前工作区的权威信息。
  if (
    !selected ||
    !active ||
    !canRead.value ||
    sourceKnowledge.value?.id !== selected.id ||
    items.value.some((item) => item.id === selected.id)
  )
    return
  const epoch = requestEpoch,
    actor = owner.value
  try {
    const result = await api.request<KnowledgeBase>(`/knowledge-bases/${selected.id}`, {
      schema: 'KnowledgeBase',
      ...(selected.workspaceId ? { workspaceId: selected.workspaceId } : {}),
    })
    if (
      !active ||
      epoch !== requestEpoch ||
      actor !== owner.value ||
      !canRead.value ||
      sourceKnowledge.value?.id !== selected.id
    )
      return
    if (result.data.id !== selected.id || result.data.workspaceId !== selected.workspaceId)
      throw new Error('知识库回执身份不一致。')
    sourceKnowledge.value = result.data
  } catch (failure) {
    if (!active || epoch !== requestEpoch || actor !== owner.value) return
    if (isAccessDenied(failure)) {
      sourceKnowledge.value = null
      sourceLocked.value = false
    }
    error.value = failure instanceof Error ? failure.message : '当前知识库刷新失败'
  }
}
// 团队权限正在核对或没有核对成功时，不能显示成“没有权限”。
const emptyText = computed(() => {
  if (checkingAuthorization.value) return '正在核对团队权限…'
  if (authorizationFailed.value) return '团队权限没有核对成功，请点击“重新核对团队权限”。'
  if (!canRead.value) return '当前范围没有读取知识库的权限。'
  if (busy.value) return '正在读取知识库…'
  if (listError.value) return '知识库读取失败，请重试。'
  if (query.value) return '没有匹配的知识库，请调整查询。'
  return canCreate.value ? '当前范围暂无知识库，可以新建知识库整理资料。' : '当前范围暂无知识库。'
})
async function changeScope() {
  scopeEpoch++
  clearPrivateState()
  teamActions.value = []
  query.value = ''
  queryDraft.value = ''
  error.value = ''
  restart()
  if (workspaceId.value) await refreshCurrentScope()
}
async function refreshCurrentScope() {
  const generation = ++scopeEpoch,
    actor = owner.value,
    workspaceIdAtRequest = workspaceId.value
  const current = () =>
    active &&
    generation === scopeEpoch &&
    actor === owner.value &&
    workspaceIdAtRequest === workspaceId.value
  authorizationFailed.value = false
  if (workspaceIdAtRequest) {
    // 缓存目录可读不代表仍有管理权限。核对期间用inert暂停操作，保留原工作区及待核对请求。
    checkingAuthorization.value = true
    try {
      const workspace = (
        await api.request<Workspace>(`/workspaces/${workspaceIdAtRequest}`, {
          workspaceId: workspaceIdAtRequest,
          schema: 'Workspace',
        })
      ).data
      if (!current()) return
      teamActions.value = workspace.actions
    } catch (failure) {
      if (!current()) return
      // 无法取得当前授权时不沿用旧管理员资格；持久化原请求仍可在授权恢复后核对。
      teamActions.value = []
      authorizationFailed.value = true
      error.value = failure instanceof Error ? failure.message : '团队授权读取失败'
      return
    } finally {
      if (current()) checkingAuthorization.value = false
    }
  }
  if (current()) await load()
}
function search() {
  if (busy.value || !canRead.value || editorOpen.value) return
  query.value = queryDraft.value.trim()
  resetPage()
}
function clearSearch() {
  queryDraft.value = ''
  search()
}
function open(id: string | null, event: Event) {
  trigger = event.currentTarget as HTMLElement
  editingId.value = id
  editorOpen.value = true
  notice.value = ''
}
async function close() {
  editorOpen.value = false
  await nextTick()
  trigger?.focus()
}
async function changed() {
  notice.value = '知识库已保存。'
  await refreshWorkspace()
}
onActivated(() => {
  active = true
  // 缓存返回时刷新授权和目录，正在核对的工作区实例继续保留。
  void refreshCurrentScope()
})
onDeactivated(() => {
  active = false
  requestEpoch++
  scopeEpoch++
  checkingAuthorization.value = false
})
onBeforeUnmount(() => {
  active = false
  requestEpoch++
  scopeEpoch++
})
</script>
