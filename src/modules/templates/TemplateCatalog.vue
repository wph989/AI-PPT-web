<template>
  <section class="design-page" aria-label="模板库">
    <PageHeader
      v-show="!selected && !previewTemplate"
      id="template-title"
      title="模板与布局"
      description="选择模板作为创作起点，管理个人与团队的品牌版式。"
      ><template #actions>
        <button
          ref="importButton"
          aria-label="＋ 导入模板"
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
          <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5" /></svg
          >导入模板
        </button>
      </template></PageHeader
    >
    <p v-if="checkingAuthorization" role="status">正在核对当前团队权限…</p>
    <div v-if="authorizationFailed" role="alert">
      <p>{{ authorizationError }}</p>
      <ElButton @click="refreshTeamAuthorization">重新核对权限</ElButton>
    </div>
    <!-- 保留版本面板实例；临时核对失败时隐藏旧内容，恢复后继续原草稿和待核对操作。 -->
    <div
      class="template-catalog-content"
      v-show="!authorizationBlocked"
      :inert="authorizationBlocked"
    >
      <!-- 列表留在原实例中，预览和版本替换主区，返回后仍在原来的搜索与分页位置。 -->
      <div v-show="!selected && !previewTemplate">
        <details class="template-introduction">
          <summary>模板与布局使用说明</summary>
          <p>模板管理配色与品牌，布局承载封面、观点、数据和行动计划。</p>
        </details>
        <div class="template-browse-heading">
          <label class="template-scope-field"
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
            </select>
          </label>
          <form class="resource-toolbar template-search" @submit.prevent="search">
            <label class="search-field"
              ><span class="sr-only">搜索模板</span
              ><input
                v-model="queryDraft"
                maxlength="200"
                placeholder="搜索模板名称"
                :disabled="busy"
            /></label>
            <ElButton :disabled="busy || !canRead" native-type="submit">查询</ElButton>
            <ElButton
              v-if="query || queryDraft || hasFilters || hasDraftFilters"
              native-type="button"
              :disabled="busy"
              @click="clearSearch"
            >
              清除
            </ElButton>
            <ElButton
              native-type="button"
              :aria-expanded="filtersExpanded"
              aria-controls="template-catalog-filters"
              @click="filtersExpanded = !filtersExpanded"
            >
              筛选{{ hasFilters ? ' · 已应用' : '' }}
            </ElButton>
            <ElButton native-type="button" :disabled="busy" @click="refreshCatalog"
              >刷新列表</ElButton
            >
          </form>
        </div>
        <form
          v-show="filtersExpanded"
          id="template-catalog-filters"
          class="template-catalog-filters"
          @submit.prevent="search"
        >
          <div class="template-filter-fields">
            <label
              >用途<input
                v-model="filtersDraft.purpose"
                maxlength="200"
                placeholder="用途关键词"
                :disabled="busy"
            /></label>
            <label
              >页面比例<select v-model="filtersDraft.aspectRatio" :disabled="busy">
                <option value="">全部比例</option>
                <option value="16:9">16:9 宽屏</option>
                <option value="4:3">4:3 标准</option>
              </select></label
            >
            <label
              >风格<input
                v-model="filtersDraft.style"
                maxlength="200"
                placeholder="风格关键词"
                :disabled="busy"
            /></label>
            <label
              >所有者<input
                v-model="filtersDraft.ownerQuery"
                maxlength="200"
                placeholder="所有者名称"
                :disabled="busy"
            /></label>
            <label
              >状态<select v-model="filtersDraft.status" :disabled="busy">
                <option value="">全部状态</option>
                <option value="draft">草稿</option>
                <option value="published">已发布</option>
                <option value="inactive">已停用</option>
              </select></label
            >
            <label
              >目录版本号<input
                v-model="filtersDraft.versionNumber"
                type="number"
                min="1"
                max="100000"
                step="1"
                placeholder="全部版本号"
                :disabled="busy"
            /></label>
          </div>
          <div class="template-filter-actions">
            <p class="muted">比例与版本号按当前发布版筛选；没有发布版时使用最新版本。</p>
            <ElButton native-type="submit" type="primary" :disabled="busy || !canRead"
              >应用筛选</ElButton
            >
          </div>
        </form>
        <div class="template-scope-note">
          <p class="muted">
            {{
              workspaceId ? '按当前团队授权预览与核验共享模板。' : '查看和管理当前账号的个人模板。'
            }}
          </p>
          <LoadMoreButton
            v-if="session.workspaceCursor"
            :disabled="session.busy || detailPending || editor"
            @click="session.moreWorkspaces"
            native-type="button"
          >
            加载更多团队
          </LoadMoreButton>
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <p v-if="notice" role="status">{{ notice }}</p>
        <div class="template-results-heading">
          <p>
            {{
              total === null ? `本页 ${items.length} 套模板 · 总数待统计` : `找到 ${total} 套模板`
            }}
          </p>
          <CollectionViewToggle v-model="layout" label="显示方式" :disabled="detailPending">
          </CollectionViewToggle>
        </div>
        <ResourceTable v-if="layout === 'list'" class="design-table" :data="items"
          ><UiTableColumn0 min-width="200"
            ><template #header>模板</template
            ><template #default="{ row: item }">
              <ElButton
                class="template-name"
                link
                :title="item.name"
                :disabled="detailPending || detailDirty"
                @click="openPreview(item, $event)"
                native-type="button"
              >
                {{ item.name }}</ElButton
              >
            </template></UiTableColumn0
          ><UiTableColumn0 min-width="160"
            ><template #header>状态</template
            ><template #default="{ row: item }">{{ names[item.status] }}</template></UiTableColumn0
          ><UiTableColumn0 min-width="160"
            ><template #header>范围</template
            ><template #default="{ row: item }">{{
              item.visibility === 'private' ? '个人' : '团队共享'
            }}</template></UiTableColumn0
          ><UiTableColumn0 min-width="200"
            ><template #header>用途与风格</template>
            <template #default="{ row: item }"
              ><span :title="catalogLabels(item)">{{
                catalogLabels(item) || '未填写'
              }}</span></template
            > </UiTableColumn0
          ><UiTableColumn0 min-width="240"
            ><template #header>操作</template
            ><template #default="{ row: item }">
              <ElButton
                :disabled="detailPending || detailDirty"
                @click="openPreview(item, $event)"
                native-type="button"
              >
                在线预览
              </ElButton>
              <ElButton
                :disabled="detailPending || detailDirty"
                @click="openVersions(item, $event)"
                native-type="button"
              >
                查看版本
              </ElButton>
            </template></UiTableColumn0
          ><template #empty><span class="table-empty-placeholder" /></template
        ></ResourceTable>
        <ResourceGrid v-else class="catalog-cards">
          <ResourceCard v-for="item in items" :key="item.id">
            <template #cover
              ><ElButton
                class="template-cover-trigger"
                text
                :disabled="detailPending || detailDirty"
                :aria-label="`预览${item.name}`"
                @click="openPreview(item, $event)"
                native-type="button"
              >
                <TemplateCover
                  :template="item"
                  :workspace-id="workspaceId"
                  :can-read="canRead"
                /> </ElButton
            ></template>
            <div class="template-card-body">
              <h3>
                <ElButton
                  class="template-name"
                  link
                  :title="item.name"
                  :disabled="detailPending || detailDirty"
                  @click="openPreview(item, $event)"
                  native-type="button"
                >
                  {{ item.name }}
                </ElButton>
              </h3>
              <p>
                {{ names[item.status] }} · {{ item.visibility === 'private' ? '个人' : '团队共享' }}
              </p>
              <p
                v-if="catalogLabels(item)"
                class="template-catalog-labels"
                :title="catalogLabels(item)"
              >
                {{ catalogLabels(item) }}
              </p>
              <div class="template-card-actions">
                <ElButton
                  class="primary"
                  :disabled="detailPending || detailDirty"
                  @click="openPreview(item, $event)"
                  native-type="button"
                  type="primary"
                >
                  在线预览
                </ElButton>
                <ElButton
                  :disabled="detailPending || detailDirty"
                  @click="openVersions(item, $event)"
                  native-type="button"
                >
                  查看版本
                </ElButton>
              </div>
            </div>
          </ResourceCard>
        </ResourceGrid>
        <p v-if="!items.length" class="design-empty" role="status">
          {{
            canRead
              ? busy
                ? '正在读取模板…'
                : error
                  ? '模板读取失败，请重试。'
                  : query || hasFilters
                    ? '没有匹配的模板，请调整查询。'
                    : '当前暂无可用模板。'
              : '当前范围没有读取模板的权限。'
          }}
        </p>
        <CursorPager
          id="template-page-size"
          :page="pageHistory.length + 1"
          :count="items.length"
          :total="total"
          v-model:size="limit"
          :has-next="!!cursor"
          :disabled="busy"
          @size="resetPage"
          @previous="previousPage"
          @next="nextPage"
        />
      </div>
      <TemplateImportPanel v-if="editor" @close="closeImport" @accepted="importAccepted" />
      <TemplateWorkspace
        ref="previewWorkspace"
        v-if="previewTemplate"
        :key="`${workspaceId ?? 'personal'}:${previewTemplate.id}`"
        :template="previewTemplate"
        :workspace-id="workspaceId"
        :can-manage="canManageTemplate(previewTemplate)"
        :actions="actions"
        :trigger="previewTrigger"
        embedded
        @close="closeTemplateDetail"
        @versions="previewVersions"
        @saved="templateSaved"
        @denied="authorizationLost"
      />
      <SurfaceCard
        as="aside"
        v-if="selected"
        v-show="!previewTemplate"
        class="resource-editor"
        role="region"
        aria-labelledby="template-version-title"
      >
        <header>
          <h1 id="template-version-title" ref="versionHeading" tabindex="-1">
            {{ selected.name }} · 版本
          </h1>
          <div class="row-actions">
            <ElButton
              :disabled="detailPending || detailDirty"
              @click="openPreview(selected, $event)"
              native-type="button"
              >在线预览</ElButton
            ><ElButton
              :disabled="detailPending || detailDirty"
              @click="closeVersions"
              native-type="button"
              >返回模板列表</ElButton
            >
          </div>
        </header>
        <details
          class="template-management"
          :open="managementExpanded"
          @toggle="managementExpanded = ($event.target as HTMLDetailsElement).open"
        >
          <summary>共享与模板管理</summary>
          <TemplateLifecyclePanel
            :key="selected.id"
            :template="selected"
            :can-manage="canManage"
            :workspace-id="workspaceId"
            :blocked="versionPending || detailDirty || metadataPending"
            @pending="lifecyclePending = $event"
            @updated="templateUpdated"
            @changed="showVersions(selected)"
            @denied="authorizationLost"
          />
          <TemplateCatalogMetadataPanel
            :key="`${workspaceId ?? 'personal'}:${selected.id}`"
            :template="selected"
            :workspace-id="workspaceId"
            :can-manage="canManage"
            :blocked="versionPending || lifecyclePending || detailDirty"
            @pending="metadataPending = $event"
            @updated="templateUpdated"
            @denied="authorizationLost"
          />
        </details>
        <p v-if="versionBusy" role="status">正在读取模板版本…</p>
        <p v-else-if="versionError" class="error" role="alert">{{ versionError }}</p>
        <p v-else-if="!versions.length" role="status">当前暂无模板版本。</p>
        <ResourceTable v-else class="design-table" :data="versions"
          ><UiTableColumn1 min-width="200"
            ><template #header>版本</template
            ><template #default="{ row: version }"
              ><div class="template-version-number" :data-version-id="version.id">
                <strong>版本 {{ version.id.slice(-8) }}</strong>
                <details>
                  <summary>版本编号</summary>
                  {{ version.id }}
                </details>
              </div></template
            ></UiTableColumn1
          ><UiTableColumn1 min-width="160"
            ><template #header>状态</template
            ><template #default="{ row: version }">{{
              versionNames[version.status]
            }}</template></UiTableColumn1
          ><UiTableColumn1 min-width="160"
            ><template #header>生成就绪</template
            ><template #default="{ row: version }">{{
              readinessNames[version.generationReadiness.state]
            }}</template></UiTableColumn1
          ><UiTableColumn1 min-width="240"
            ><template #header>操作</template
            ><template #default="{ row: version }">
              <ElButton
                :disabled="detailPending || detailDirty"
                :aria-pressed="detail?.id === version.id"
                @click="detail = version"
                native-type="button"
              >
                查看报告与布局
              </ElButton>
              <ElButton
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
                native-type="button"
                type="primary"
              >
                {{ selectionMode === 'change' ? '选择此版本换模板' : '使用此版本创作' }}
              </ElButton>
            </template></UiTableColumn1
          ><template #empty><span class="table-empty-placeholder" /></template
        ></ResourceTable>
        <LoadMoreButton
          v-if="versionCursor"
          :disabled="detailPending || versionBusy || !versionCursor"
          @click="showVersions(selected, true)"
          native-type="button"
        >
          加载更多模板版本
        </LoadMoreButton>
        <TemplateVersionDetails
          v-if="detail"
          :key="`${workspaceId ?? 'personal'}:${detail.id}`"
          :version="detail"
          :can-manage="canManage"
          :workspace-id="workspaceId"
          :actions="actions"
          :blocked="lifecyclePending || metadataPending"
          @updated="updateVersion"
          @pending="versionPending = $event"
          @dirty="detailDirty = $event"
          @denied="authorizationLost"
        />
      </SurfaceCard>
    </div>
  </section>
</template>
<script setup lang="ts">
import CollectionViewToggle from '../ui/CollectionViewToggle.vue'
import ResourceCard from '../ui/ResourceCard.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import ResourceGrid from '../ui/ResourceGrid.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import PageHeader from '../ui/PageHeader.vue'
import CursorPager from '../ui/CursorPager.vue'
import { ElTableColumn, ElButton } from 'element-plus'

import {
  computed,
  defineAsyncComponent,
  nextTick,
  onActivated,
  onDeactivated,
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
import TemplateCatalogMetadataPanel from './TemplateCatalogMetadataPanel.vue'
import TemplateCover from './TemplateCover.vue'
const TemplateWorkspace = defineAsyncComponent(() => import('./TemplateWorkspace.vue'))
const previewWorkspace = ref<InstanceType<typeof TemplateWorkspace>>()
function requestLeave() {
  // 主区预览可直接离开；已有未保存的模板编辑由原工作区显示放弃确认，保护原生画布草稿。
  return previewWorkspace.value?.requestClose() ?? true
}
defineExpose({ requestLeave })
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
  detailDirty = ref(false),
  metadataPending = ref(false)
const detailPending = computed(
  () => versionPending.value || lifecyclePending.value || metadataPending.value
)
const emptyFilters = () => ({
  purpose: '',
  style: '',
  ownerQuery: '',
  aspectRatio: '',
  status: '',
  versionNumber: '',
})
const filters = ref(emptyFilters()),
  filtersDraft = ref(emptyFilters()),
  filtersExpanded = ref(false)
const hasFilters = computed(() => Object.values(filters.value).some(Boolean))
const hasDraftFilters = computed(() => Object.values(filtersDraft.value).some(Boolean))
const managementExpanded = ref(false)
watch(
  () => lifecyclePending.value || metadataPending.value,
  (pending) => {
    // 未确认的共享或停用必须保持核对入口可见，确认结束后仍保留用户展开状态和焦点。
    if (pending) managementExpanded.value = true
  }
)
watch(
  () => detailPending.value || detailDirty.value || editor.value || !!previewTemplate.value,
  (value) => emit('locked', value),
  { flush: 'sync' }
)
const scopeSelect = ref<HTMLSelectElement>()
const ownerId = session.me?.user.id
const accessLost = ref(false)
const checkingAuthorization = ref(false),
  authorizationFailed = ref(false),
  authorizationError = ref('')
const authorizationBlocked = computed(
  () => checkingAuthorization.value || authorizationFailed.value
)
let authorizationEpoch = 0,
  visible = true
async function refreshTeamAuthorization() {
  const workspace = workspaceId.value
  if (!workspace) {
    await refreshCatalog()
    return
  }
  const epoch = ++authorizationEpoch
  const current = () =>
    active && visible && epoch === authorizationEpoch && workspaceId.value === workspace
  checkingAuthorization.value = true
  authorizationFailed.value = false
  authorizationError.value = ''
  try {
    const result = await api.request<Workspace>(`/workspaces/${workspace}`, {
      workspaceId: workspace,
      schema: 'Workspace',
    })
    if (!current()) return
    teamActions.value = result.data.actions
    if (!teamActions.value.includes('template.read')) authorizationLost()
    else await refreshCatalog()
  } catch (failure) {
    if (!current()) return
    authorizationFailed.value = true
    authorizationError.value =
      failure instanceof Error ? failure.message : '团队权限核对失败，请重试。'
  } finally {
    if (current()) checkingAuthorization.value = false
  }
}
let active = true
const layout = ref<'cards' | 'list'>('cards'),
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
  } else if (hasFilters.value || query.value) {
    // 标签、状态或发布版本变化可能使记录离开筛选结果，返回时重新读取真实总数与第一页。
    resetPage()
  }
}
function catalogLabels(item: Template) {
  return [item.catalogMetadata?.purpose, item.catalogMetadata?.style].filter(Boolean).join(' · ')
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
    for (const [key, value] of Object.entries(filters.value))
      if (value) params.set(key, String(value))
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
  authorizationEpoch++
  checkingAuthorization.value = false
  authorizationFailed.value = false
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
  filters.value = emptyFilters()
  filtersDraft.value = emptyFilters()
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
  const versionNumber = String(filtersDraft.value.versionNumber).trim()
  if (
    versionNumber &&
    (!Number.isInteger(Number(versionNumber)) ||
      Number(versionNumber) < 1 ||
      Number(versionNumber) > 100000)
  ) {
    error.value = '目录版本号须为1—100000之间的整数。'
    return
  }
  filters.value = Object.fromEntries(
    Object.entries(filtersDraft.value).map(([key, value]) => [key, String(value).trim()])
  ) as ReturnType<typeof emptyFilters>
  query.value = queryDraft.value.trim()
  resetPage()
}
function clearSearch() {
  if (busy.value) return
  queryDraft.value = ''
  filtersDraft.value = emptyFilters()
  search()
}
async function refreshCatalog() {
  if (busy.value) return
  if (accessLost.value) await changeScope()
  else await load()
}
const versionHeading = ref<HTMLElement>(),
  versionTrigger = ref<HTMLElement | null>(null)
let catalogScrollTop = 0
function openPreview(item: Template, event: Event) {
  if (detailPending.value || detailDirty.value || !canRead.value) return
  if (!selected.value && !previewTemplate.value) catalogScrollTop = window.scrollY
  if (!selected.value) versionTrigger.value = null
  previewTrigger.value = event.currentTarget as HTMLElement
  previewTemplate.value = item
  window.scrollTo({ top: 0 })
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
  if (!selected.value && !previewTemplate.value) catalogScrollTop = window.scrollY
  versionTrigger.value = event.currentTarget as HTMLElement
  const loading = showVersions(item)
  await nextTick()
  // 详情替换主内容，保持焦点随工作上下文切换，返回时仍交还原列表入口。
  versionHeading.value?.focus({ preventScroll: true })
  versionHeading.value?.scrollIntoView({ block: 'start' })
  await loading
}
function closeTemplateDetail() {
  previewTemplate.value = null
  closeVersions()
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
  void nextTick(() => {
    window.scrollTo({ top: catalogScrollTop })
    ;(versionTrigger.value ?? previewTrigger.value)?.focus({ preventScroll: true })
  })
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
  visible = true
  if (firstActivation) firstActivation = false
  else void refreshTeamAuthorization()
})
onDeactivated(() => {
  visible = false
  authorizationEpoch++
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
  authorizationEpoch++
  listRequest++
  versionRequest++
  scopeRequest++
})
const uiTableRows0 = () => items.value
type UiTableRow0 = ReturnType<typeof uiTableRows0>[number]
const uiTableRows1 = () => versions.value
type UiTableRow1 = ReturnType<typeof uiTableRows1>[number]
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const UiTableColumn0 = ElTableColumn<UiTableRow0>
const UiTableColumn1 = ElTableColumn<UiTableRow1>
</script>
<style scoped>
.template-catalog-filters {
  padding: 20px;
  margin: 16px 0;
  background: var(--ui-surface-muted, #f4f6f8);
  border-radius: 12px;
}
.template-catalog-labels {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow-wrap: anywhere;
}
.template-filter-fields {
  display: grid;
  /* 六项条件使用完整行，避免桌面窄屏自动排成五项加孤立的一项。 */
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
@media (min-width: 1800px) {
  .template-filter-fields {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
}
.template-filter-fields label {
  display: grid;
  gap: 6px;
  min-width: 0;
}
.template-filter-fields input,
.template-filter-fields select {
  width: 100%;
  min-width: 0;
}
.template-filter-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  margin-top: 16px;
}
.template-filter-actions p {
  margin: 0;
}
.template-introduction {
  color: #52647d;
  font-size: 14px;
  margin: 0 0 16px;
}
.template-introduction summary {
  cursor: pointer;
  width: fit-content;
}
.template-introduction p {
  margin: 6px 0 0;
  color: #52647d;
  font-size: 15px;
}
.template-browse-heading {
  display: flex;
  align-items: flex-end;
  gap: 16px;
  padding: 16px 0;

  margin-bottom: 18px;
}
.template-scope-field {
  display: grid;
  gap: 7px;
  flex: 0 0 220px;
}
.template-tabs {
  flex-shrink: 0;
  border: 0;
  margin: 0;
}
.template-browse-heading .template-search {
  margin: 0;
  padding: 0;
  border: 0;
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
  padding-top: 0;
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
  margin: 0 0 18px;
  font-size: 14px;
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
.template-card-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: flex-start;
}
.template-card-actions {
  display: flex;
  gap: 12px;
  margin-top: 12px;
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
  min-height: 0;
  margin: 0;
  font-size: 16px;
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
  /* 版本区与其它完整面板共用外观，仅保留返回列表所需的滚动定位。 */
  margin-top: 0;
  scroll-margin-top: 24px;
}
.template-management {
  margin: 20px 0;
  padding: 12px 0;
  border-block: 1px solid var(--ui-border);
}
.template-management > summary {
  cursor: pointer;
  color: var(--ui-muted);
  font-size: 15px;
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
.template-cover-trigger {
  height: auto;
}
.template-cover-trigger :deep(> span) {
  display: block;
  width: 100%;
}
.template-card-body p {
  margin: 10px 0 0;
  color: var(--ui-muted);
  font-size: 13px;
}
</style>
