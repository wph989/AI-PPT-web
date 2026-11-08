<template>
  <section class="design-page" aria-labelledby="template-title">
    <header class="design-heading">
      <div>
        <p class="eyebrow">PAGECRAFT / 我的创作空间</p>
        <h1 id="template-title">模板与布局</h1>
        <p class="muted">预览真实模板，在线调整并保存自己的模板版本。</p>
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
    <aside class="template-introduction" aria-label="模板与布局说明">
      <span class="template-introduction-icon" aria-hidden="true">▤</span>
      <div>
        <strong>风格保持一致，布局随内容变化</strong>
        <p>模板管理配色与品牌，布局承载封面、观点、数据和行动计划。</p>
      </div>
      <span class="template-introduction-tag">内容驱动布局</span>
    </aside>
    <div class="template-browse-heading">
      <nav class="line-tabs template-tabs" aria-label="模板浏览分类">
        <button aria-current="page">全部模板</button>
        <button disabled title="按上传者分类尚未开放">我的上传</button>
        <button disabled title="请在具体模板版本中查看布局与槽位">布局与槽位</button>
      </nav>
      <form class="resource-toolbar template-search" @submit.prevent="search">
        <label class="search-field"
          ><span class="sr-only">搜索模板</span
          ><input v-model="queryDraft" maxlength="200" placeholder="搜索模板名称" :disabled="busy"
        /></label>
        <button :disabled="busy || !canRead">查询</button>
        <button v-if="query || queryDraft" type="button" :disabled="busy" @click="clearSearch">
          清除
        </button>
        <button type="button" :disabled="busy" @click="refreshCatalog">刷新列表</button>
      </form>
    </div>
    <!-- 可用范围优先显示；未开放筛选渐进展开，避免把整排灰色控件当作可用能力。 -->
    <div class="template-filter-bar">
      <label
        >模板范围<select
          ref="scopeSelect"
          v-model="scope"
          :disabled="detailPending || detailDirty || editor"
          @change="changeScope"
        >
          <option value="personal">我的模板</option>
          <option v-for="team in session.workspaces" :key="team.id" :value="team.id">
            {{ team.name }}
          </option>
        </select></label
      >
      <details class="unavailable-filters">
        <summary>更多筛选 · 尚未开放</summary>
        <div class="template-filters">
          <label
            >用途<select disabled title="用途筛选尚未开放">
              <option>全部用途</option>
            </select></label
          >
          <label
            >比例<select disabled title="比例筛选尚未开放">
              <option>全部比例</option>
            </select></label
          >
          <label
            >风格<select disabled title="风格筛选尚未开放">
              <option>全部风格</option>
            </select></label
          >
          <label
            >状态<select disabled title="状态筛选尚未开放">
              <option>全部状态</option>
            </select></label
          >
          <label
            >版本<select disabled title="版本筛选尚未开放">
              <option>全部版本</option>
            </select></label
          >
        </div>
      </details>
    </div>
    <div class="template-scope-note">
      <p class="muted">
        {{ workspaceId ? '按当前团队授权预览与核验共享模板。' : '查看和管理当前账号的个人模板。' }}
        用途、比例、风格、状态及版本筛选尚未开放。
      </p>
      <button
        v-if="session.workspaceCursor"
        :disabled="session.busy || detailPending || editor"
        @click="session.moreWorkspaces"
      >
        加载更多团队
      </button>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <div class="template-results-heading">
      <p>
        {{ total === null ? `本页 ${items.length} 套模板 · 总数待统计` : `找到 ${total} 套模板` }}
      </p>
      <div class="view-toggle">
        <button
          :disabled="detailPending"
          :aria-pressed="layout === 'cards'"
          @click="layout = 'cards'"
        >
          卡片</button
        ><button
          :disabled="detailPending"
          :aria-pressed="layout === 'list'"
          @click="layout = 'list'"
        >
          列表
        </button>
      </div>
    </div>
    <table v-if="layout === 'list'" class="design-table">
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
            <button
              class="template-name"
              :title="item.name"
              :disabled="detailPending || detailDirty"
              @click="openPreview(item, $event)"
            >
              {{ item.name }}</button
            ><small>{{ item.id }}</small>
          </td>
          <td>{{ names[item.status] }}</td>
          <td>{{ item.visibility === 'private' ? '个人' : '团队共享' }}</td>
          <td>
            <button :disabled="detailPending || detailDirty" @click="openPreview(item, $event)">
              在线预览
            </button>
            <button :disabled="detailPending || detailDirty" @click="openVersions(item, $event)">
              查看版本
            </button>
          </td>
        </tr>
      </tbody>
    </table>
    <div v-else class="catalog-cards">
      <article v-for="item in items" :key="item.id">
        <button
          class="template-cover-trigger"
          :disabled="detailPending || detailDirty"
          :aria-label="`预览${item.name}`"
          @click="openPreview(item, $event)"
        >
          <TemplateCover :template="item" :workspace-id="workspaceId" :can-read="canRead" />
        </button>
        <div class="template-card-body">
          <h3>
            <button
              class="template-name"
              :title="item.name"
              :disabled="detailPending || detailDirty"
              @click="openPreview(item, $event)"
            >
              {{ item.name }}
            </button>
          </h3>
          <p>
            {{ names[item.status] }} · {{ item.visibility === 'private' ? '个人' : '团队共享' }}
          </p>
          <div class="template-card-actions">
            <button
              class="primary"
              :disabled="detailPending || detailDirty"
              @click="openPreview(item, $event)"
            >
              在线预览
            </button>
            <button :disabled="detailPending || detailDirty" @click="openVersions(item, $event)">
              查看版本
            </button>
          </div>
        </div>
      </article>
    </div>
    <p v-if="!items.length" class="design-empty" role="status">
      {{
        canRead
          ? busy
            ? '正在读取模板…'
            : error
              ? '模板读取失败，请重试。'
              : query
                ? '没有匹配的模板，请调整查询。'
                : '当前暂无可用模板。'
          : '当前范围没有读取模板的权限。'
      }}
    </p>
    <div class="design-pager">
      <span
        >第 {{ pageHistory.length + 1 }} 页 ·
        {{ total === null ? '总数待统计' : `共 ${total} 个模板` }}</span
      >
      <label
        >每页模板<select v-model.number="limit" :disabled="busy" @change="resetPage">
          <option :value="10">10</option>
          <option :value="20">20</option>
          <option :value="50">50</option>
        </select></label
      >
      <button :disabled="busy || !pageHistory.length" @click="previousPage">上一页</button
      ><button :disabled="busy || !cursor" @click="nextPage">下一页</button>
    </div>
    <TemplateImportPanel v-if="editor" @close="closeImport" @accepted="importAccepted" />
    <TemplateWorkspace
      v-if="previewTemplate"
      :key="`${workspaceId ?? 'personal'}:${previewTemplate.id}`"
      :template="previewTemplate"
      :workspace-id="workspaceId"
      :can-manage="canManageTemplate(previewTemplate)"
      :actions="actions"
      :trigger="previewTrigger"
      @close="previewTemplate = null"
      @versions="previewVersions"
      @saved="templateSaved"
      @denied="authorizationLost"
    />
    <aside
      v-if="selected"
      class="resource-editor"
      role="region"
      aria-labelledby="template-version-title"
    >
      <header>
        <h2 id="template-version-title" ref="versionHeading" tabindex="-1">
          {{ selected.name }} · 版本
        </h2>
        <button :disabled="detailPending || detailDirty" @click="closeVersions">关闭</button>
      </header>
      <TemplateLifecyclePanel
        :key="selected.id"
        :template="selected"
        :can-manage="canManage"
        :workspace-id="workspaceId"
        :blocked="versionPending || detailDirty"
        @pending="lifecyclePending = $event"
        @updated="templateUpdated"
        @changed="showVersions(selected)"
        @denied="authorizationLost"
      />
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
          <tr
            v-for="version in versions"
            :key="version.id"
            :class="{ 'selected-version': detail?.id === version.id }"
          >
            <td>{{ version.id }}</td>
            <td>{{ versionNames[version.status] }}</td>
            <td>{{ readinessNames[version.generationReadiness.state] }}</td>
            <td class="version-controls">
              <button
                :disabled="detailPending || detailDirty"
                :aria-pressed="detail?.id === version.id"
                @click="detail = version"
              >
                查看报告与布局
              </button>
              <button
                class="primary"
                :disabled="detailPending || detailDirty || !canStart(version)"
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
      <button
        :disabled="detailPending || versionBusy || !versionCursor"
        @click="showVersions(selected, true)"
      >
        加载更多模板版本
      </button>
      <TemplateVersionDetails
        v-if="detail"
        :key="`${workspaceId ?? 'personal'}:${detail.id}`"
        :version="detail"
        :can-manage="canManage"
        :workspace-id="workspaceId"
        :actions="actions"
        :blocked="lifecyclePending"
        @updated="updateVersion"
        @pending="versionPending = $event"
        @dirty="detailDirty = $event"
        @denied="authorizationLost"
      />
    </aside>
  </section>
</template>
<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'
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
import TemplateLifecyclePanel from './TemplateLifecyclePanel.vue'
import TemplateCover from './TemplateCover.vue'
const TemplateWorkspace = defineAsyncComponent(() => import('./TemplateWorkspace.vue'))
import { removeTemplateEdit } from './template-edit-save'
const props = defineProps<{ selectionMode?: 'create' | 'change' }>()
const emit = defineEmits<{
  start: [versionId: string, trigger: HTMLElement, workspaceId: string | undefined]
  locked: [boolean]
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
const previewTemplate = ref<Template | null>(null),
  previewTrigger = ref<HTMLElement | null>(null)
const versionPending = ref(false),
  lifecyclePending = ref(false),
  detailDirty = ref(false)
const detailPending = computed(() => versionPending.value || lifecyclePending.value)
watch(
  () => detailPending.value || detailDirty.value || editor.value || !!previewTemplate.value,
  (value) => emit('locked', value),
  { flush: 'sync' }
)
const scopeSelect = ref<HTMLSelectElement>()
const ownerId = session.me?.user.id
const accessLost = ref(false)
let active = true
const layout = ref('cards'),
  limit = ref(10),
  total = ref<number | null>(null),
  pageCursor = ref<string | null>(null),
  pageHistory = ref<(string | null)[]>([]),
  versionCursor = ref<string | null>(null)
function resetPage() {
  items.value = []
  cursor.value = null
  total.value = null
  pageCursor.value = null
  pageHistory.value = []
  void load()
}
async function nextPage() {
  const previous = pageCursor.value
  if (cursor.value && (await load(cursor.value))) pageHistory.value.push(previous)
}
async function previousPage() {
  if (
    pageHistory.value.length &&
    (await load(pageHistory.value[pageHistory.value.length - 1] ?? null))
  )
    pageHistory.value.pop()
}
function templateUpdated(value: Template) {
  selected.value = value
  items.value = items.value.map((item) => (item.id === value.id ? value : item))
  if (value.workspaceId !== (workspaceId.value ?? null)) {
    selected.value = null
    detail.value = null
    versions.value = []
    versionCursor.value = null
    resetPage()
    void nextTick(() => scopeSelect.value?.focus())
  }
}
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
function canManageTemplate(template: Template) {
  return (
    canRead.value &&
    actions.value.includes('template.manage') &&
    (template.ownerId === session.me?.user.id ||
      (!!workspaceId.value &&
        [
          'workspace.read',
          'workspace.manage',
          'workspace.members.manage',
          'workspace.roles.assign',
        ].every((action) => actions.value.includes(action))))
  )
}
const canManage = computed(() => !!selected.value && canManageTemplate(selected.value))
async function updateVersion(value: TemplateVersion) {
  if (detail.value?.id !== value.id || selected.value?.id !== value.templateId) return
  versions.value = versions.value.map((version) => (version.id === value.id ? value : version))
  detail.value = value
  if (value.status !== 'published') return
  const request = scopeRequest,
    selectedId = selected.value.id
  try {
    // 发布版本并不等于目录模板已经可选，必须重新读取服务端模板状态。
    const latest = (
      await api.request<Template>(`/templates/${selectedId}`, {
        schema: 'Template',
        workspaceId: workspaceId.value,
      })
    ).data
    if (
      active &&
      canRead.value &&
      request === scopeRequest &&
      selected.value?.id === selectedId &&
      latest.id === selectedId
    )
      templateUpdated(latest)
  } catch (failure) {
    if (!active || request !== scopeRequest) return
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) authorizationLost()
    else versionError.value = '版本已发布，但模板状态读取失败，请刷新列表后重新查看版本。'
  }
}
function authorizationLost() {
  if (previewTemplate.value && ownerId)
    void removeTemplateEdit(ownerId, previewTemplate.value.id).catch(() => {
      error.value = '模板访问资格已变化，本地保存文件清理失败，请清除本站浏览器存储。'
    })
  previewTemplate.value = null
  scopeRequest++
  listRequest++
  versionRequest++
  items.value = []
  cursor.value = null
  versionCursor.value = null
  pageCursor.value = null
  pageHistory.value = []
  total.value = null
  selected.value = null
  detail.value = null
  versions.value = []
  versionPending.value = false
  lifecyclePending.value = false
  detailDirty.value = false
  versionBusy.value = false
  versionError.value = ''
  accessLost.value = true
  busy.value = false
  teamActions.value = []
  error.value = '模板访问资格已变化，请重新选择范围核对当前授权。'
}
let versionRequest = 0,
  listRequest = 0,
  scopeRequest = 0
const canRead = computed(
    () =>
      active &&
      !accessLost.value &&
      session.me?.user.id === ownerId &&
      actions.value.includes('template.read')
  ),
  canCreate = computed(
    () =>
      !workspaceId.value &&
      session.me?.user.id === ownerId &&
      ['template.create', 'asset.create', 'asset.owner'].every((action) =>
        session.me?.personalActions.includes(action)
      )
  ),
  names = { draft: '草稿', published: '已发布', inactive: '已停用' }
async function load(targetCursor: string | null = pageCursor.value) {
  const request = ++listRequest
  if (!canRead.value) {
    items.value = []
    cursor.value = null
    return
  }
  busy.value = true
  error.value = ''
  try {
    const params = new URLSearchParams({ limit: String(limit.value), query: query.value })
    if (targetCursor) params.set('cursor', targetCursor)
    const data = (
      await api.request<TemplateList>(`/templates?${params}`, {
        schema: 'TemplateList',
        workspaceId: workspaceId.value,
      })
    ).data
    if (request !== listRequest || !canRead.value) return
    items.value = data.items
    cursor.value = data.nextCursor
    pageCursor.value = targetCursor
    total.value = data.totalCount
    return true
  } catch (failure) {
    if (request !== listRequest) return
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
      authorizationLost()
      items.value = []
      cursor.value = null
      selected.value = null
      detail.value = null
      versions.value = []
      versionRequest++
      pageHistory.value = []
      pageCursor.value = null
      total.value = null
      versionCursor.value = null
    }
    error.value =
      (failure instanceof Error ? failure.message : '模板读取失败') +
      (items.value.length ? '；当前显示上次成功读取的快照。' : '')
    return false
  } finally {
    if (request === listRequest) busy.value = false
  }
}
async function changeScope() {
  if (detailDirty.value || detailPending.value) return
  accessLost.value = false
  const request = ++scopeRequest,
    workspace = workspaceId.value
  // 范围切换同时隔离列表、版本和预览，迟到的旧团队响应不能恢复敏感内容。
  listRequest++
  versionRequest++
  items.value = []
  cursor.value = null
  pageCursor.value = null
  pageHistory.value = []
  total.value = null
  versionCursor.value = null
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
  if (busy.value || !canRead.value) return
  query.value = queryDraft.value.trim()
  resetPage()
}
function clearSearch() {
  if (busy.value) return
  queryDraft.value = ''
  search()
}
async function refreshCatalog() {
  if (busy.value) return
  if (accessLost.value) await changeScope()
  else await load()
}
const versionHeading = ref<HTMLElement>(),
  versionTrigger = ref<HTMLElement | null>(null)
function openPreview(item: Template, event: Event) {
  if (detailPending.value || detailDirty.value || !canRead.value) return
  previewTrigger.value = event.currentTarget as HTMLElement
  previewTemplate.value = item
}
async function previewVersions() {
  const item = previewTemplate.value
  if (!item) return
  versionTrigger.value = previewTrigger.value
  previewTemplate.value = null
  const loading = showVersions(item)
  await nextTick()
  versionHeading.value?.focus({ preventScroll: true })
  versionHeading.value?.scrollIntoView({ block: 'start' })
  await loading
}
function templateSaved() {
  notice.value = '新的模板版本已保存，可在版本中完成布局确认与发布。'
  void load()
}
async function openVersions(item: Template, event: Event) {
  if (detailPending.value || detailDirty.value || !canRead.value) return
  versionTrigger.value = event.currentTarget as HTMLElement
  const loading = showVersions(item)
  await nextTick()
  // 原型详情在独立区域；正式目录可能很长，显式交接焦点使键盘用户立即到达版本区。
  versionHeading.value?.focus({ preventScroll: true })
  versionHeading.value?.scrollIntoView({ block: 'start' })
  await loading
}
function closeVersions() {
  if (detailPending.value || detailDirty.value) return
  versionRequest++
  selected.value = null
  detail.value = null
  versions.value = []
  versionCursor.value = null
  versionError.value = ''
  versionBusy.value = false
  void nextTick(() => versionTrigger.value?.focus())
}
function openCreate() {
  if (!canCreate.value || busy.value) return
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
async function showVersions(item: Template, append = false) {
  if (
    !canRead.value ||
    detailPending.value ||
    (!append && detailDirty.value) ||
    (append && versionBusy.value)
  )
    return
  const request = ++versionRequest
  selected.value = item
  if (!append) {
    detail.value = null
    versions.value = []
    versionCursor.value = null
  }
  versionError.value = ''
  versionBusy.value = true
  // 使用请求序号，连同同一模板重复打开时的旧响应也一起隔离。
  try {
    const data = (
      await api.request<TemplateVersionList>(
        `/templates/${item.id}/versions?limit=20${append && versionCursor.value ? `&cursor=${encodeURIComponent(versionCursor.value)}` : ''}`,
        {
          schema: 'TemplateVersionList',
          workspaceId: workspaceId.value,
        }
      )
    ).data
    if (request === versionRequest && selected.value?.id === item.id) {
      versions.value = append ? [...versions.value, ...data.items] : data.items
      versionCursor.value = data.nextCursor
    }
  } catch (failure) {
    if (request === versionRequest && selected.value?.id === item.id) {
      if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
        authorizationLost()
        return
      }
      versionError.value = failure instanceof Error ? failure.message : '模板版本读取失败'
    }
  } finally {
    if (request === versionRequest) versionBusy.value = false
  }
}
// KeepAlive返回时刷新目录；版本工作区的草稿与未知请求保留在原实例中。
let firstActivation = true
onMounted(() => {
  void load()
})
onActivated(() => {
  if (firstActivation) firstActivation = false
  else void refreshCatalog()
})
watch(
  // 分别比较授权字段；普通会话刷新会替换me对象，但不能因此销毁草稿或未知请求。
  [
    () => session.me?.user.id,
    () => session.me?.session.authorizationRevision,
    () => session.me?.personalActions.join('|'),
  ],
  () => {
    authorizationLost()
    if (session.me?.user.id === ownerId && !detailPending.value) void changeScope()
  },
  { flush: 'sync' }
)
onBeforeUnmount(() => {
  active = false
  listRequest++
  versionRequest++
  scopeRequest++
})
</script>
<style scoped>
.template-introduction {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 20px;
  margin: 20px 0;
  border-radius: 10px;
  background: #eaf0ff;
  color: #3157d5;
}
.template-introduction p {
  margin: 6px 0 0;
  color: #52647d;
  font-size: 15px;
}
.template-introduction-icon {
  font-size: 26px;
}
.template-introduction-tag {
  margin-left: auto;
  padding: 6px 10px;
  background: #fff;
  border-radius: 5px;
  font-size: 13px;
  white-space: nowrap;
}
.template-browse-heading {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 24px;
  border-bottom: 1px solid #dbe3f1;
  margin-bottom: 18px;
}
.template-tabs {
  flex-shrink: 0;
  border: 0;
  margin: 0;
}
.template-browse-heading .template-search {
  margin: 0 0 12px;
  flex-wrap: nowrap;
}
.template-search .search-field {
  flex: none;
  width: min(300px, 25vw);
}
.template-filter-bar {
  display: flex;
  align-items: start;
  gap: 24px;
}
.template-filter-bar > label {
  display: grid;
  flex: 0 0 240px;
  gap: 8px;
}
.unavailable-filters {
  flex: 1;
  min-width: 0;
  padding-top: 30px;
}
.unavailable-filters summary {
  width: fit-content;
  padding: 8px 0;
  color: #52647d;
  cursor: pointer;
  font-size: 15px;
}
.template-filters {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
}
.template-filters label {
  display: grid;
  gap: 8px;
  min-width: 0;
  font-size: 15px;
  color: #52647d;
}
.template-filters select {
  width: 100%;
  min-width: 0;
}
.template-scope-note {
  display: flex;
  align-items: center;
  gap: 16px;
  margin: 12px 0 18px;
  font-size: 15px;
}
.template-scope-note p {
  margin: 0;
}
.template-results-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}
.template-results-heading p {
  margin: 0;
  font-size: 15px;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.catalog-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 20px;
  margin-top: 20px;
}
.catalog-cards article {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: white;
  border: 1px solid #dbe3f1;
  border-radius: 10px;
}
.template-card-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: flex-start;
  padding: 20px;
}
.template-card-actions {
  display: flex;
  gap: 12px;
  margin-top: auto;
}
.template-cover-trigger {
  display: block;
  width: 100%;
  border: 0;
  padding: 0;
  border-radius: 0;
  background: #f5f7fb;
  text-align: left;
}
.template-name {
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 2px;
  background: transparent;
  color: #203450;
  font-size: inherit;
  font-weight: 600;
  line-height: 1.5;
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
}
.template-name:hover {
  color: #3157d5;
}
.selected-version {
  background: #f0f5ff;
}
.template-card-body h3 {
  width: 100%;
  min-height: 54px;
  margin: 0;
  font-size: 18px;
  overflow-wrap: anywhere;
}
.template-card-body .template-name {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.catalog-cards small {
  overflow-wrap: anywhere;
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
  scroll-margin-top: 24px;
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
