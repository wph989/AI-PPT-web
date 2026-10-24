<template>
  <section class="design-page" aria-labelledby="knowledge-title" :aria-busy="busy">
    <header class="design-heading">
      <div>
        <p class="eyebrow">PAGECRAFT / 我的创作空间</p>
        <h1 id="knowledge-title">我的知识库</h1>
        <p class="muted">整理个人与团队资料，为创作保留可核对的依据。</p>
      </div>
      <div class="knowledge-heading-actions">
        <div class="knowledge-scope">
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
          >
          <button
            v-if="session.workspaceCursor"
            :disabled="session.busy || editorOpen || !!sourceKnowledge"
            @click="session.moreWorkspaces"
          >
            加载更多团队
          </button>
          <p class="muted">
            {{
              scope === 'personal'
                ? '只有当前账号可以访问个人资料。'
                : '按当前团队授权读取共享资料。'
            }}
          </p>
        </div>
        <button
          class="primary"
          :disabled="!canCreate || busy || editorOpen || !!sourceKnowledge"
          @click="open(null, $event)"
        >
          ＋ 新建知识库
        </button>
      </div>
    </header>
    <div v-show="!sourceKnowledge" class="knowledge-overview">
      <form class="resource-toolbar knowledge-toolbar" @submit.prevent="search">
        <label class="search-field"
          >搜索知识库<input
            v-model="queryDraft"
            :disabled="busy || editorOpen || !!sourceKnowledge"
            maxlength="200"
            placeholder="按知识库名称或简介查询"
        /></label>
        <button :disabled="busy || !canRead || editorOpen">查询</button
        ><button type="button" :disabled="busy || !canRead || editorOpen" @click="load()">
          刷新列表
        </button>
      </form>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <div class="view-toggle">
        <button :aria-pressed="layout === 'cards'" @click="layout = 'cards'">卡片</button
        ><button :aria-pressed="layout === 'list'" @click="layout = 'list'">列表</button>
      </div>
      <div v-if="layout === 'cards'" class="catalog-cards">
        <article v-for="item in items" :key="item.id">
          <h2>{{ item.name }}</h2>
          <small>{{ item.id }}</small>
          <p>{{ item.description || '暂无说明' }}</p>
          <p>
            {{ item.documentCount }} 份资料 ·
            {{ item.visibility === 'private' ? '个人' : '团队共享' }}
          </p>
          <button
            :disabled="editorOpen || !!sourceKnowledge || !actions.includes('source.read')"
            @click="openSources(item, $event)"
          >
            查看资料</button
          ><button :disabled="editorOpen || !!sourceKnowledge" @click="open(item.id, $event)">
            {{ manages(item) ? '编辑知识库' : '查看知识库' }}</button
          ><button
            :disabled="editorOpen || !!sourceKnowledge || !manages(item) || !managesSources(item)"
            @click="openDelete(item, $event)"
          >
            删除知识库
          </button>
        </article>
      </div>
      <div v-if="layout === 'list' || !items.length" class="knowledge-table">
        <table v-if="layout === 'list'" class="design-table">
          <thead>
            <tr>
              <th>知识库</th>
              <th>说明</th>
              <th>资料</th>
              <th>范围</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in items"
              :key="item.id"
              :data-selected="editorOpen && editingId === item.id"
            >
              <td>
                <strong>{{ item.name }}</strong
                ><small class="knowledge-id">{{ item.id }}</small>
              </td>
              <td>{{ item.description || '暂无说明' }}</td>
              <td>
                {{ item.documentCount }} 份<small
                  >已启用 {{ item.enabledDocumentCount ?? '未知' }} 份</small
                >
              </td>
              <td>{{ item.visibility === 'private' ? '个人' : '团队共享' }}</td>
              <td>
                <button
                  :disabled="editorOpen || !!sourceKnowledge || !actions.includes('source.read')"
                  @click="openSources(item, $event)"
                >
                  查看资料
                </button>
                <button :disabled="editorOpen || !!sourceKnowledge" @click="open(item.id, $event)">
                  {{ manages(item) ? '编辑知识库' : '查看知识库' }}
                </button>
                <button
                  :disabled="
                    editorOpen || !!sourceKnowledge || !manages(item) || !managesSources(item)
                  "
                  @click="openDelete(item, $event)"
                >
                  删除知识库
                </button>
              </td>
            </tr>
          </tbody>
        </table>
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
                    : '当前范围暂无知识库，可以新建知识库整理资料。'
          }}
        </div>
      </div>
      <div class="design-pager">
        <span
          >第 {{ pageHistory.length + 1 }} 页 ·
          {{ total === null ? '总数待统计' : `共 ${total} 个知识库` }}</span
        >
        <label
          >每页知识库<select
            v-model.number="limit"
            :disabled="busy || editorOpen || !!sourceKnowledge"
            @change="resetPage"
          >
            <option :value="10">10</option>
            <option :value="20">20</option>
            <option :value="50">50</option>
          </select></label
        >
        <button
          :disabled="busy || !pageHistory.length || editorOpen || !!sourceKnowledge"
          @click="previousPage"
        >
          上一页</button
        ><button :disabled="busy || !nextCursor || editorOpen || !!sourceKnowledge" @click="more">
          下一页
        </button>
      </div>
      <p class="design-notice">
        知识库与资料版本管理已开放。删除先停用资料，再核对后台清理结果；OCR执行取决于当前解析配置和部署工具链。
      </p>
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
        {{ item.name }} <button @click="openDelete(item, $event)">核对原知识库删除</button>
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
      <nav class="knowledge-navigation" aria-label="快速切换知识库">
        <h2>我的知识库</h2>
        <button :disabled="sourceLocked" @click="closeSources">全部知识库</button>
        <button
          v-for="item in items"
          :key="item.id"
          :aria-pressed="sourceKnowledge.id === item.id"
          :disabled="sourceLocked || editorOpen || !actions.includes('source.read')"
          @click="openSources(item, $event)"
        >
          {{ item.name }}
        </button>
        <p class="muted">显示当前目录页的知识库。返回全部知识库可搜索、翻页。</p>
      </nav>
      <SourceDocuments
        :key="sourceKnowledge.id"
        :knowledge="sourceKnowledge"
        :actions="actions"
        :can-manage="managesSources(sourceKnowledge)"
        @close="closeSources"
        @changed="load()"
        @locked="sourceLocked = $event"
      >
        <template #settings
          ><button :disabled="sourceLocked || editorOpen" @click="open(sourceKnowledge.id, $event)">
            {{ manages(sourceKnowledge) ? '知识库设置' : '查看知识库设置' }}
          </button></template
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
import { computed, nextTick, onMounted, ref } from 'vue'
import type { KnowledgeBase, KnowledgeList, Workspace } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import KnowledgeEditor from './KnowledgeEditor.vue'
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
let trigger: HTMLElement | null = null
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
  trigger = event.currentTarget as HTMLElement
  sourceKnowledge.value = item
}
async function closeSources() {
  if (sourceLocked.value) return
  sourceKnowledge.value = null
  await nextTick()
  trigger?.focus()
}
async function load(targetCursor: string | null = pageCursor.value) {
  readPendingDeletions()
  if (busy.value) return
  if (!canRead.value) {
    items.value = []
    nextCursor.value = null
    return
  }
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
    items.value = data.items
    nextCursor.value = data.nextCursor
    pageCursor.value = targetCursor
    total.value = data.totalCount
    return true
  } catch (failure) {
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
      items.value = []
      nextCursor.value = null
      pageHistory.value = []
      pageCursor.value = null
      total.value = null
    }
    error.value =
      (failure instanceof Error ? failure.message : '知识库读取失败') +
      (items.value.length ? '；当前显示上次成功读取的快照。' : '')
    return false
  } finally {
    busy.value = false
  }
}
async function changeScope() {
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
  if (workspaceId.value) {
    busy.value = true
    try {
      teamActions.value = (
        await api.request<Workspace>(`/workspaces/${workspaceId.value}`, {
          workspaceId: workspaceId.value,
          schema: 'Workspace',
        })
      ).data.actions
    } catch (failure) {
      error.value = failure instanceof Error ? failure.message : '团队授权读取失败'
    } finally {
      busy.value = false
    }
  }
  await load()
}
function search() {
  query.value = queryDraft.value.trim()
  resetPage()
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
  await load()
}
onMounted(() => load())
</script>
<style scoped>
.knowledge-workspace {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}
.knowledge-navigation {
  display: grid;
  gap: 10px;
  padding: 20px;
  border: 1px solid #dbe3f1;
  border-radius: 10px;
  background: white;
}
.knowledge-navigation button {
  justify-content: flex-start;
  white-space: normal;
  text-align: left;
  overflow-wrap: anywhere;
}
.knowledge-navigation button[aria-pressed='true'] {
  background: #eef2ff;
  border-color: #3157d5;
  color: #3157d5;
}
.knowledge-navigation .muted {
  margin-top: 10px;
  font-size: 13px;
}
.knowledge-scope {
  display: grid;
  gap: 8px;
  margin: 0;
}
.knowledge-heading-actions {
  width: 260px;
  flex-shrink: 0;
  display: grid;
  gap: 12px;
  justify-items: end;
}
.knowledge-heading-actions .knowledge-scope {
  width: 100%;
}
.knowledge-scope .muted {
  font-size: 13px;
  margin: 0;
}
.catalog-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 20px;
  margin-top: 20px;
}
.catalog-cards article {
  padding: 20px;
  background: white;
  border: 1px solid #dbe3f1;
  border-radius: 10px;
}
.catalog-cards small,
.catalog-cards p {
  overflow-wrap: anywhere;
}
.knowledge-scope label {
  display: grid;
  gap: 8px;
  width: 260px;
}
.knowledge-scope p {
  margin-bottom: 10px;
}
.knowledge-toolbar .search-field {
  flex: none;
  width: min(480px, 50%);
}
.knowledge-table {
  border: 1px solid #dbe3f1;
  border-radius: 9px;
  background: white;
  overflow: hidden;
}
.knowledge-id {
  overflow-wrap: anywhere;
  font-size: 13px !important;
}
.knowledge-table td:nth-child(1) {
  width: 26%;
}
.knowledge-table td:nth-child(2) {
  width: 30%;
  overflow-wrap: anywhere;
}
</style>
