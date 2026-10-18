<template>
  <section class="design-page" aria-labelledby="template-title">
    <header class="design-heading">
      <div>
        <p class="eyebrow">PAGECRAFT / 我的创作空间</p>
        <h1 id="template-title">模板与布局</h1>
        <p class="muted">选择已验证的页面结构，让每一页保持品牌一致。</p>
      </div>
      <button
        ref="importButton"
        class="primary"
        :disabled="!canCreate || busy"
        :title="
          workspaceId
            ? '当前导入入口用于个人模板，请切换到我的模板'
            : canCreate
              ? '上传本地PPTX模板'
              : '需要个人模板创建、资产创建和上传管理权限'
        "
        @click="openCreate"
      >
        ＋ 导入模板
      </button>
    </header>
    <div class="template-scope">
      <label
        >模板范围<select v-model="scope" :disabled="detailPending || editor" @change="changeScope">
          <option value="personal">我的模板</option>
          <option v-for="team in session.workspaces" :key="team.id" :value="team.id">
            {{ team.name }}
          </option>
        </select></label
      >
      <button
        v-if="session.workspaceCursor"
        :disabled="session.busy || detailPending || editor"
        @click="session.moreWorkspaces"
      >
        加载更多团队
      </button>
      <p class="muted">
        {{ workspaceId ? '按当前团队授权预览与核验共享模板。' : '查看和管理当前账号的个人模板。' }}
      </p>
    </div>
    <form class="resource-toolbar" @submit.prevent="search">
      <label class="search-field"
        >搜索模板<input v-model="queryDraft" placeholder="按模板名称搜索" :disabled="busy" /></label
      ><button>查询</button><button type="button" :disabled="busy" @click="load()">刷新列表</button>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <table class="design-table">
      <thead>
        <tr>
          <th>模板</th>
          <th>状态</th>
          <th>范围</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in items" :key="item.id">
          <td>
            <strong>{{ item.name }}</strong
            ><small>{{ item.id }}</small>
          </td>
          <td>{{ names[item.status] }}</td>
          <td>{{ item.visibility === 'private' ? '个人' : '团队共享' }}</td>
          <td><button :disabled="detailPending" @click="showVersions(item)">查看版本</button></td>
        </tr>
      </tbody>
    </table>
    <p v-if="!items.length" class="design-empty" role="status">
      {{
        canRead ? (busy ? '正在读取模板…' : '当前暂无可用模板。') : '当前范围没有读取模板的权限。'
      }}
    </p>
    <div class="design-pager">
      <span>已显示 {{ items.length }} 个模板</span
      ><button :disabled="busy || !cursor" @click="load(true)">加载更多</button>
    </div>
    <TemplateImportPanel v-if="editor" @close="closeImport" @accepted="importAccepted" />
    <aside
      v-if="selected"
      class="resource-editor"
      role="region"
      aria-labelledby="template-version-title"
    >
      <header>
        <h2 id="template-version-title">{{ selected.name }} · 版本</h2>
        <button :disabled="detailPending" @click="selected = null">关闭</button>
      </header>
      <p v-if="versionBusy" role="status">正在读取模板版本…</p>
      <p v-else-if="versionError" class="error" role="alert">{{ versionError }}</p>
      <p v-else-if="!versions.length" role="status">当前暂无模板版本。</p>
      <table v-else class="design-table">
        <thead>
          <tr>
            <th>版本</th>
            <th>状态</th>
            <th>生成就绪</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="version in versions" :key="version.id">
            <td>{{ version.id }}</td>
            <td>{{ versionNames[version.status] }}</td>
            <td>{{ readinessNames[version.generationReadiness.state] }}</td>
            <td class="version-controls">
              <button :disabled="detailPending" @click="detail = version">查看报告与布局</button>
              <button
                class="primary"
                :disabled="detailPending || !canStart(version)"
                :title="
                  canStart(version)
                    ? selectionMode === 'change'
                      ? '为当前文稿选择此确切版本'
                      : '使用此确切版本起稿'
                    : '需要文稿创建权限，以及已发布、可用于生成的模板版本'
                "
                @click="emit('start', version.id, $event.currentTarget as HTMLElement, workspaceId)"
              >
                {{ selectionMode === 'change' ? '选择此版本换模板' : '使用此版本创作' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <TemplateVersionDetails
        v-if="detail && !versionBusy && !versionError"
        :key="`${workspaceId ?? 'personal'}:${detail.id}`"
        :version="detail"
        :can-manage="canManage"
        :workspace-id="workspaceId"
        :actions="actions"
        @updated="updateVersion"
        @pending="detailPending = $event"
        @denied="authorizationLost"
      />
    </aside>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import type {
  Accepted,
  Template,
  TemplateList,
  TemplateVersion,
  TemplateVersionList,
  Workspace,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import TemplateVersionDetails from './TemplateVersionDetails.vue'
import TemplateImportPanel from './TemplateImportPanel.vue'
const props = defineProps<{ selectionMode?: 'create' | 'change' }>()
const emit = defineEmits<{
  start: [versionId: string, trigger: HTMLElement, workspaceId: string | undefined]
}>()
const scope = ref('personal'),
  teamActions = ref<string[]>([])
const workspaceId = computed(() => (scope.value === 'personal' ? undefined : scope.value))
const actions = computed(() =>
  workspaceId.value ? teamActions.value : (session.me?.personalActions ?? [])
)
const session = useSession(),
  items = ref<Template[]>([]),
  cursor = ref<string | null>(null),
  query = ref(''),
  queryDraft = ref(''),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  editor = ref(false),
  selected = ref<Template | null>(null),
  versions = ref<TemplateVersion[]>([]),
  versionBusy = ref(false),
  versionError = ref('')
const detail = ref<TemplateVersion | null>(null)
const detailPending = ref(false)
const importButton = ref<HTMLButtonElement>()
function canStart(version: TemplateVersion) {
  return (
    session.me?.personalActions.includes(
      props.selectionMode === 'change' ? 'deck.edit' : 'deck.create'
    ) &&
    canRead.value &&
    selected.value?.status === 'published' &&
    version.status === 'published' &&
    version.generationReadiness.state === 'ready'
  )
}
const versionNames = {
  parsing: '正在解析',
  draft: '待确认',
  validating: '正在验证',
  validated: '验证通过',
  published: '已发布',
  failed: '验证失败',
}
const readinessNames = { preparing: '准备中', ready: '可用于生成', blocked: '需要处理问题' }
const canManage = computed(
  () =>
    actions.value.includes('template.manage') &&
    (selected.value?.ownerId === session.me?.user.id ||
      (!!workspaceId.value &&
        [
          'workspace.read',
          'workspace.manage',
          'workspace.members.manage',
          'workspace.roles.assign',
        ].every((action) => actions.value.includes(action))))
)
function updateVersion(value: TemplateVersion) {
  if (detail.value?.id !== value.id || selected.value?.id !== value.templateId) return
  versions.value = versions.value.map((version) => (version.id === value.id ? value : version))
  detail.value = value
}
function authorizationLost() {
  listRequest++
  versionRequest++
  items.value = []
  cursor.value = null
  selected.value = null
  detail.value = null
  versions.value = []
  detailPending.value = false
  busy.value = false
  teamActions.value = []
  error.value = '模板访问资格已变化，请重新选择范围核对当前授权。'
}
let versionRequest = 0,
  listRequest = 0,
  scopeRequest = 0
const canRead = computed(() => actions.value.includes('template.read')),
  canCreate = computed(
    () =>
      !workspaceId.value &&
      ['template.create', 'asset.create', 'asset.owner'].every((action) =>
        session.me?.personalActions.includes(action)
      )
  ),
  names = { draft: '草稿', published: '已发布', inactive: '已停用' }
async function load(append = false) {
  const request = ++listRequest
  if (!canRead.value) {
    items.value = []
    cursor.value = null
    return
  }
  busy.value = true
  error.value = ''
  try {
    const params = new URLSearchParams({ limit: '20', query: query.value })
    if (append && cursor.value) params.set('cursor', cursor.value)
    const data = (
      await api.request<TemplateList>(`/templates?${params}`, {
        schema: 'TemplateList',
        workspaceId: workspaceId.value,
      })
    ).data
    if (request !== listRequest) return
    items.value = append ? [...items.value, ...data.items] : data.items
    cursor.value = data.nextCursor
  } catch (failure) {
    if (request !== listRequest) return
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
      items.value = []
      cursor.value = null
      selected.value = null
      detail.value = null
      versions.value = []
      versionRequest++
    }
    error.value = failure instanceof Error ? failure.message : '模板读取失败'
  } finally {
    if (request === listRequest) busy.value = false
  }
}
async function changeScope() {
  const request = ++scopeRequest,
    workspace = workspaceId.value
  // 范围切换同时隔离列表、版本和预览，迟到的旧团队响应不能恢复敏感内容。
  listRequest++
  versionRequest++
  items.value = []
  cursor.value = null
  selected.value = null
  detail.value = null
  versions.value = []
  versionBusy.value = false
  versionError.value = ''
  teamActions.value = []
  query.value = ''
  queryDraft.value = ''
  notice.value = ''
  error.value = ''
  busy.value = true
  try {
    if (workspace) {
      const result = await api.request<Workspace>(`/workspaces/${workspace}`, {
        workspaceId: workspace,
        schema: 'Workspace',
      })
      if (request !== scopeRequest) return
      teamActions.value = result.data.actions
    }
  } catch (failure) {
    if (request === scopeRequest)
      error.value = failure instanceof Error ? failure.message : '团队授权读取失败'
  } finally {
    if (request === scopeRequest) {
      busy.value = false
      await load()
    }
  }
}
function search() {
  query.value = queryDraft.value.trim()
  cursor.value = null
  void load()
}
function openCreate() {
  editor.value = true
}
function closeImport() {
  editor.value = false
  void nextTick(() => importButton.value?.focus())
}
function importAccepted(receipt: Accepted) {
  notice.value = `模板已受理验证，任务 ${receipt.taskId}`
  void load()
}
async function showVersions(item: Template) {
  const request = ++versionRequest
  selected.value = item
  detail.value = null
  versions.value = []
  versionError.value = ''
  versionBusy.value = true
  // 使用请求序号，连同同一模板重复打开时的旧响应也一起隔离。
  try {
    const data = (
      await api.request<TemplateVersionList>(`/templates/${item.id}/versions?limit=20`, {
        schema: 'TemplateVersionList',
        workspaceId: workspaceId.value,
      })
    ).data
    if (request === versionRequest && selected.value?.id === item.id) versions.value = data.items
  } catch (failure) {
    if (request === versionRequest && selected.value?.id === item.id)
      versionError.value = failure instanceof Error ? failure.message : '模板版本读取失败'
  } finally {
    if (request === versionRequest) versionBusy.value = false
  }
}
onMounted(() => load())
</script>
<style scoped>
.template-scope {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 20px;
  margin: 24px 0;
}
.template-scope label {
  display: flex;
  align-items: center;
  gap: 12px;
  white-space: nowrap;
}
.template-scope select {
  min-width: 180px;
  max-width: 320px;
}
.version-controls button {
  margin: 4px 8px 4px 0;
}
.resource-editor {
  background: #fff;
  border: 1px solid #dbe3f1;
  border-radius: 10px;
  padding: 24px;
  margin-top: 24px;
}
.resource-editor form {
  display: grid;
  gap: 16px;
  max-width: 680px;
}
.resource-editor label {
  display: grid;
  gap: 8px;
}
.resource-editor header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.design-table small {
  display: block;
  overflow-wrap: anywhere;
}
</style>
