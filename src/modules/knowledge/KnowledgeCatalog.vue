<template>
  <section
    class="design-page"
    :aria-labelledby="sourceKnowledge ? 'sources-title' : 'knowledge-title'"
    :aria-busy="busy || checkingAuthorization"
    :inert="checkingAuthorization"
  >
    <header v-if="!sourceKnowledge" class="page-header">
      <div class="page-header-copy">
        <h1 id="knowledge-title" ref="heading" tabindex="-1">我的知识库</h1>
        <p class="muted">按主题整理资料，在创作中随时引用。</p>
      </div>
      <div v-if="!sourceKnowledge" class="page-header-actions">
        <ElButton
          class="primary"
          :disabled="!canCreate || busy || editorOpen || !!sourceKnowledge"
          :title="
            !canCreate
              ? '当前范围没有新建知识库的权限'
              : busy
                ? '正在读取知识库，请稍候'
                : editorOpen || sourceKnowledge
                  ? '请先关闭当前知识库编辑或资料工作区'
                  : '新建知识库'
          "
          @click="open(null, $event)"
          native-type="button"
          type="primary"
        >
          ＋ 新建知识库
        </ElButton>
      </div>
    </header>
    <div v-show="!sourceKnowledge" class="knowledge-overview">
      <div class="catalog-scope-bar">
        <label
          >知识库范围<select
            v-model="scope"
            :disabled="busy || editorOpen || !!sourceKnowledge"
            @change="changeScope"
          >
            <option value="personal">我的知识库</option>
            <option v-for="team in session.workspaces" :key="team.id" :value="team.id">
              {{ team.name }}
            </option>
          </select></label
        ><span>{{ scope === 'personal' ? '个人资料' : '团队共享资料' }}</span
        ><ElButton
          v-if="session.workspaceCursor"
          :disabled="session.busy || editorOpen || !!sourceKnowledge"
          @click="session.moreWorkspaces"
          >加载更多团队</ElButton
        ><ElButton v-if="authorizationFailed" @click="refreshCurrentScope"
          >重新核对团队权限</ElButton
        >
      </div>
      <p
        v-if="canRead && (!canCreate || !actions.includes('source.read'))"
        class="design-notice"
        role="status"
      >
        <span v-if="!canCreate">当前范围可查看知识库，新建需要知识库创建权限。</span>
        <span v-if="!actions.includes('source.read')">查看库内资料还需要资料读取权限。</span>
      </p>
      <form class="resource-toolbar knowledge-toolbar" @submit.prevent="search">
        <label class="search-field"
          >搜索知识库<input
            v-model="queryDraft"
            :disabled="busy || editorOpen || !!sourceKnowledge"
            maxlength="200"
            placeholder="按知识库名称或简介查询"
        /></label>
        <ElButton :disabled="busy || !canRead || editorOpen" native-type="submit">查询</ElButton
        ><ElButton
          v-if="queryDraft || query"
          native-type="button"
          :disabled="busy || editorOpen"
          @click="clearSearch"
        >
          清除搜索</ElButton
        ><ElButton native-type="button" :disabled="busy || !canRead || editorOpen" @click="load()">
          刷新列表
        </ElButton>
      </form>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <div class="knowledge-results-heading">
        <p class="muted">
          本页 {{ items.length }} 个知识库 · {{ total === null ? '总数待统计' : `共 ${total} 个` }}
        </p>
        <div class="view-toggle" aria-label="知识库显示方式">
          <ElButton
            :aria-pressed="layout === 'cards'"
            @click="layout = 'cards'"
            native-type="button"
            >卡片</ElButton
          ><ElButton :aria-pressed="layout === 'list'" @click="layout = 'list'" native-type="button"
            >列表</ElButton
          >
        </div>
      </div>
      <div v-if="layout === 'cards'" class="catalog-cards">
        <article v-for="item in items" :key="item.id">
          <div class="knowledge-card-heading">
            <span class="knowledge-card-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
                <path d="M12 5v16M3 4c4-1 7 0 9 2 2-2 5-3 9-2v15c-4-1-7 0-9 2-2-2-5-3-9-2z" />
              </svg>
            </span>
            <span class="design-pill">
              {{ item.visibility === 'private' ? '个人' : '团队共享' }}
            </span>
          </div>
          <h2>
            <ElButton
              class="knowledge-name"
              link
              :title="item.name"
              :disabled="editorOpen || !!sourceKnowledge || !actions.includes('source.read')"
              @click="openSources(item, $event)"
              >{{ item.name }}</ElButton
            >
          </h2>
          <p class="knowledge-card-description">{{ item.description || '暂无说明' }}</p>
          <p class="knowledge-card-counts">
            {{ item.documentCount }} 份资料 · 已启用 {{ item.enabledDocumentCount ?? '待统计' }} 份
          </p>
          <div class="knowledge-card-actions">
            <ElButton
              :disabled="editorOpen || !!sourceKnowledge || !actions.includes('source.read')"
              :title="actions.includes('source.read') ? '查看资料' : '需要资料读取权限才能查看资料'"
              @click="openSources(item, $event)"
              native-type="button"
            >
              查看资料</ElButton
            ><ElButton
              :disabled="editorOpen || !!sourceKnowledge"
              @click="open(item.id, $event)"
              native-type="button"
            >
              {{ manages(item) ? '编辑知识库' : '查看知识库' }}</ElButton
            ><ElButton
              :disabled="editorOpen || !!sourceKnowledge || !manages(item) || !managesSources(item)"
              :title="
                manages(item) && managesSources(item)
                  ? '删除知识库'
                  : '需要知识库和资料管理权限才能删除'
              "
              @click="openDelete(item, $event)"
              native-type="button"
            >
              删除知识库
            </ElButton>
          </div>
        </article>
      </div>
      <div v-if="layout === 'list' || !items.length" class="knowledge-table">
        <ElTable
          v-if="layout === 'list'"
          class="design-table"
          :data="items"
          :row-class-name="uiTableRowClass0"
          ><UiTableColumn0 min-width="200"
            ><template #header>知识库</template
            ><template #default="{ row: item }">
              <ElButton
                link
                :title="item.name"
                :disabled="editorOpen || !!sourceKnowledge || !actions.includes('source.read')"
                @click="openSources(item, $event)"
                >{{ item.name }}</ElButton
              ><small class="knowledge-id">{{ item.id }}</small>
            </template></UiTableColumn0
          ><UiTableColumn0 min-width="160"
            ><template #header>说明</template
            ><template #default="{ row: item }">{{
              item.description || '暂无说明'
            }}</template></UiTableColumn0
          ><UiTableColumn0 min-width="160"
            ><template #header>资料</template
            ><template #default="{ row: item }">
              {{ item.documentCount }} 份<small>{{
                item.enabledDocumentCount === null || item.enabledDocumentCount === undefined
                  ? '启用数量待统计'
                  : `已启用 ${item.enabledDocumentCount} 份`
              }}</small>
            </template></UiTableColumn0
          ><UiTableColumn0 min-width="160"
            ><template #header>范围</template
            ><template #default="{ row: item }">{{
              item.visibility === 'private' ? '个人' : '团队共享'
            }}</template></UiTableColumn0
          ><UiTableColumn0 min-width="240"
            ><template #header>操作</template
            ><template #default="{ row: item }">
              <div class="row-actions knowledge-row-actions">
                <ElButton
                  link
                  :disabled="editorOpen || !!sourceKnowledge || !actions.includes('source.read')"
                  :title="
                    actions.includes('source.read') ? '查看资料' : '需要资料读取权限才能查看资料'
                  "
                  @click="openSources(item, $event)"
                  native-type="button"
                >
                  查看资料
                </ElButton>
                <ElButton
                  link
                  :disabled="editorOpen || !!sourceKnowledge"
                  @click="open(item.id, $event)"
                  native-type="button"
                >
                  {{ manages(item) ? '编辑知识库' : '查看知识库' }}
                </ElButton>
                <ElButton
                  link
                  type="danger"
                  :disabled="
                    editorOpen || !!sourceKnowledge || !manages(item) || !managesSources(item)
                  "
                  :title="
                    manages(item) && managesSources(item)
                      ? '删除知识库'
                      : '需要知识库和资料管理权限才能删除'
                  "
                  @click="openDelete(item, $event)"
                  native-type="button"
                >
                  删除知识库
                </ElButton>
              </div>
            </template></UiTableColumn0
          ><template #empty><span class="table-empty-placeholder" /></template
        ></ElTable>
        <div v-if="!items.length" class="design-empty" role="status">
          {{
            !canRead
              ? '当前范围没有读取知识库的权限。'
              : busy
                ? '正在读取知识库…'
                : error
                  ? '知识库读取失败，请重试。'
                  : query
                    ? '没有匹配的知识库，请调整查询。'
                    : canCreate
                      ? '当前范围暂无知识库，可以新建知识库整理资料。'
                      : '当前范围暂无知识库。'
          }}
        </div>
      </div>
      <CursorPager
        id="knowledge-page-size"
        :page="pageHistory.length + 1"
        :count="items.length"
        :total="total"
        v-model:size="limit"
        :has-next="!!nextCursor"
        :disabled="busy || editorOpen || !!sourceKnowledge"
        @previous="previousPage"
        @next="more"
        @size="resetPage"
      />
    </div>
    <section
      v-if="
        pendingDeletions.length &&
        actions.includes('knowledge.manage') &&
        actions.includes('source.manage')
      "
      class="design-notice"
      aria-label="待核对知识库删除请求"
    >
      <h2>待核对知识库删除请求</h2>
      <p>下列记录来自当前账号保存的原请求，仍需服务器核对。</p>
      <p v-for="item in pendingDeletions" :key="item.id">
        {{ item.name }}
        <ElButton @click="openDelete(item, $event)" native-type="button">核对原知识库删除</ElButton>
      </p>
    </section>
    <KnowledgeDeleteDialog
      v-if="deleting"
      :knowledge="deleting"
      :can-manage="manages(deleting) && managesSources(deleting)"
      :can-read-task="actions.includes('task.read')"
      @close="closeDelete"
      @changed="deletionChanged"
    />
    <div v-if="sourceKnowledge" class="knowledge-workspace">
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
        <template #settings
          ><ElButton
            :disabled="sourceLocked || editorOpen"
            @click="open(sourceKnowledge.id, $event)"
            native-type="button"
          >
            {{ manages(sourceKnowledge) ? '知识库设置' : '查看知识库设置' }}
          </ElButton></template
        >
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
import { ElTable, ElTableColumn, ElButton } from 'element-plus'

import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import type { KnowledgeBase, KnowledgeList, Workspace } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import KnowledgeEditor from './KnowledgeEditor.vue'
import CursorPager from '../ui/CursorPager.vue'
import SourceDocuments from './SourceDocuments.vue'
import KnowledgeDeleteDialog from './KnowledgeDeleteDialog.vue'
import { pendingKnowledgeDeletions } from './knowledge-command-recovery'
const session = useSession()
const sourceLocked = ref(false)
const layout = ref('list'),
  limit = ref(10),
  total = ref<number | null>(null),
  pageCursor = ref<string | null>(null),
  pageHistory = ref<(string | null)[]>([])
function resetPage() {
  items.value = []
  nextCursor.value = null
  total.value = null
  pageCursor.value = null
  pageHistory.value = []
  void load()
}
async function previousPage() {
  if (
    pageHistory.value.length &&
    (await load(pageHistory.value[pageHistory.value.length - 1] ?? null))
  )
    pageHistory.value.pop()
}
const scope = ref('personal'),
  teamActions = ref<string[]>([]),
  checkingAuthorization = ref(false),
  authorizationFailed = ref(false),
  items = ref<KnowledgeBase[]>([]),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  query = ref(''),
  queryDraft = ref(''),
  nextCursor = ref<string | null>(null)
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
const heading = ref<HTMLElement>()
let trigger: HTMLElement | null = null,
  sourceTrigger: HTMLElement | null = null,
  active = true,
  requestEpoch = 0,
  scopeEpoch = 0
const owner = computed(() => session.me?.user.id ?? '')
function clearPrivateState() {
  requestEpoch++
  busy.value = false
  items.value = []
  nextCursor.value = null
  total.value = null
  pageCursor.value = null
  pageHistory.value = []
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
    if (active) void load()
  },
  { flush: 'sync' }
)
watch(
  canRead,
  (allowed) => {
    if (!allowed) clearPrivateState()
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
  (item.ownerId === session.me?.user.id ||
    (item.visibility === 'workspace' &&
      [
        'workspace.read',
        'workspace.manage',
        'workspace.members.manage',
        'workspace.roles.assign',
      ].every((action) => actions.value.includes(action))))
const managesSources = (item: KnowledgeBase) =>
  actions.value.includes('source.manage') &&
  (item.ownerId === session.me?.user.id ||
    (item.visibility === 'workspace' &&
      [
        'workspace.read',
        'workspace.manage',
        'workspace.members.manage',
        'workspace.roles.assign',
      ].every((action) => actions.value.includes(action))))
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
  else heading.value?.focus()
}
async function load(targetCursor: string | null = pageCursor.value) {
  if (!active || busy.value) return false
  if (!canRead.value) {
    clearPrivateState()
    return false
  }
  readPendingDeletions()
  const epoch = ++requestEpoch,
    actor = owner.value,
    selectedScope = scope.value
  const current = () =>
    active &&
    epoch === requestEpoch &&
    actor === owner.value &&
    selectedScope === scope.value &&
    canRead.value
  busy.value = true
  error.value = ''
  try {
    const params = new URLSearchParams({ limit: String(limit.value), query: query.value })
    if (targetCursor) params.set('cursor', targetCursor)
    const data = (
      await api.request<KnowledgeList>(`/knowledge-bases?${params}`, {
        schema: 'KnowledgeList',
        ...(workspaceId.value ? { workspaceId: workspaceId.value } : {}),
      })
    ).data
    if (!current()) return false
    items.value = data.items
    const selected = data.items.find((item) => item.id === sourceKnowledge.value?.id)
    if (selected) sourceKnowledge.value = selected
    nextCursor.value = data.nextCursor
    pageCursor.value = targetCursor
    total.value = data.totalCount
    return true
  } catch (failure) {
    if (!current()) return false
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
      clearPrivateState()
    }
    error.value =
      (failure instanceof Error ? failure.message : '知识库读取失败') +
      (items.value.length ? '；当前显示上次成功读取的快照。' : '')
    return false
  } finally {
    if (epoch === requestEpoch) busy.value = false
  }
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
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
      sourceKnowledge.value = null
      sourceLocked.value = false
    }
    error.value = failure instanceof Error ? failure.message : '当前知识库刷新失败'
  }
}
async function changeScope() {
  scopeEpoch++
  clearPrivateState()
  items.value = []
  nextCursor.value = null
  pageCursor.value = null
  pageHistory.value = []
  total.value = null
  teamActions.value = []
  query.value = ''
  queryDraft.value = ''
  notice.value = ''
  error.value = ''
  await refreshCurrentScope()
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
async function more() {
  const previous = pageCursor.value
  if (nextCursor.value && (await load(nextCursor.value))) pageHistory.value.push(previous)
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
  busy.value = false
  checkingAuthorization.value = false
})
onBeforeUnmount(() => {
  active = false
  requestEpoch++
  scopeEpoch++
})
const uiTableRows0 = () => items.value
type UiTableRow0 = ReturnType<typeof uiTableRows0>[number]
function uiTableRowClass0({ row: item }: { row: UiTableRow0 }) {
  return editorOpen.value && editingId.value === item.id ? 'is-selected' : ''
}
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const UiTableColumn0 = ElTableColumn<UiTableRow0>
</script>
<style scoped>
.catalog-scope-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 18px 20px;
  margin-bottom: 24px;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  background: #fff;
}
.catalog-scope-bar label {
  display: flex;
  align-items: center;
  gap: 12px;
  white-space: nowrap;
}
.catalog-scope-bar select {
  width: 220px;
}
.catalog-scope-bar > span {
  color: var(--ui-muted);
  font-size: 13px;
}
.knowledge-toolbar {
  margin-bottom: 20px;
}
.knowledge-workspace {
  min-width: 0;
}
.knowledge-results-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  margin: 0 0 16px;
}
.knowledge-results-heading p {
  margin: 0;
}
.knowledge-table {
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  background: #fff;
  overflow: hidden;
}
.knowledge-id {
  font-size: 13px;
  overflow-wrap: anywhere;
}
.knowledge-table :deep(.cell > .el-button) {
  padding: 6px 0;
  white-space: normal;
  text-align: left;
}
.knowledge-row-actions {
  gap: 12px;
}
.knowledge-row-actions .el-button--danger {
  color: var(--el-color-danger);
}
.catalog-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
  gap: 20px;
}
.catalog-cards article {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 22px;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  background: #fff;
}
.knowledge-card-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
}
.knowledge-card-icon {
  color: var(--ui-brand);
}
.knowledge-card-icon svg {
  width: 27px;
  height: 27px;
}
.knowledge-name {
  font-size: 18px;
  text-align: left;
  white-space: normal;
}
.knowledge-card-description {
  color: var(--ui-muted);
  font-size: 15px;
  white-space: pre-wrap;
}
.knowledge-card-counts {
  margin-top: auto;
  padding-top: 18px;
  color: var(--ui-muted);
  font-size: 13px;
}
.knowledge-card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 16px;
  border-top: 1px solid var(--ui-border);
}
.knowledge-card-actions .el-button {
  padding: 8px 10px;
}
</style>
