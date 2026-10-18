<template>
  <section class="design-page" aria-labelledby="knowledge-title" :aria-busy="busy">
    <header class="design-heading">
      <div>
        <p class="eyebrow">PAGECRAFT / 我的创作空间</p>
        <h1 id="knowledge-title">我的知识库</h1>
        <p class="muted">整理个人与团队资料，为创作保留可核对的依据。</p>
      </div>
      <button
        class="primary"
        :disabled="!canCreate || busy || editorOpen || !!sourceKnowledge"
        @click="open(null, $event)"
      >
        ＋ 新建知识库
      </button>
    </header>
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
          scope === 'personal' ? '只有当前账号可以访问个人资料。' : '按当前团队授权读取共享资料。'
        }}
      </p>
    </div>
    <form class="resource-toolbar knowledge-toolbar" @submit.prevent="search">
      <label class="search-field"
        >搜索知识库<input
          v-model="queryDraft"
          :disabled="busy || editorOpen || !!sourceKnowledge"
          maxlength="200"
          placeholder="按知识库名称查询"
      /></label>
      <button :disabled="busy || !canRead || editorOpen">查询</button
      ><button type="button" :disabled="busy || !canRead || editorOpen" @click="load()">
        刷新列表
      </button>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <div class="knowledge-table">
      <table class="design-table">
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
      <span>已显示 {{ items.length }} 个知识库</span
      ><button :disabled="busy || !nextCursor || editorOpen" @click="more">加载更多知识库</button>
    </div>
    <p class="design-notice">
      知识库与资料版本管理已开放。删除先停用资料，再核对后台清理结果；扫描型PDF的OCR仍待接续。
    </p>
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
    <SourceDocuments
      v-if="sourceKnowledge"
      :knowledge="sourceKnowledge"
      :actions="actions"
      :can-manage="managesSources(sourceKnowledge)"
      @close="closeSources"
      @changed="load()"
    />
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
  sourceKnowledge.value = null
  await nextTick()
  trigger?.focus()
}
async function load(append = false) {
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
    const params = new URLSearchParams({ limit: '20', query: query.value })
    if (append && nextCursor.value) params.set('cursor', nextCursor.value)
    const data = (
      await api.request<KnowledgeList>(`/knowledge-bases?${params}`, {
        schema: 'KnowledgeList',
        ...(workspaceId.value ? { workspaceId: workspaceId.value } : {}),
      })
    ).data
    items.value = append ? [...items.value, ...data.items] : data.items
    nextCursor.value = data.nextCursor
  } catch (failure) {
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
      items.value = []
      nextCursor.value = null
    }
    error.value = failure instanceof Error ? failure.message : '知识库读取失败'
  } finally {
    busy.value = false
  }
}
async function changeScope() {
  items.value = []
  nextCursor.value = null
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
  nextCursor.value = null
  void load()
}
function more() {
  void load(true)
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
.knowledge-scope {
  display: flex;
  align-items: end;
  gap: 20px;
  margin: 24px 0;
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
