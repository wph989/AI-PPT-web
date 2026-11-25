<template>
  <section class="ai-providers ai-models" aria-labelledby="models-title" :aria-busy="busy">
    <header class="design-heading">
      <div>
        <h2 id="models-title">模型</h2>
        <p class="muted">管理允许能力、请求策略和最近测试。模型使用范围继承供应商。</p>
      </div>
      <ElButton
        ref="createButton"
        type="primary"
        :disabled="!canManage || busy || editorOpen"
        :title="
          !canManage
            ? '需要模型管理权限才能新增模型'
            : busy
              ? '正在读取模型，请稍候'
              : editorOpen
                ? '请先关闭当前模型编辑器'
                : '新增模型'
        "
        @click="open(null, $event)"
      >
        ＋ 新增模型
      </ElButton>
    </header>
    <form class="provider-toolbar" @submit.prevent="search">
      <label
        >搜索模型名称或标识<input
          v-model="draftQuery"
          maxlength="200"
          placeholder="输入名称或模型标识"
          :disabled="busy" /></label
      ><ElButton :disabled="busy || !canRead" native-type="submit">查询</ElButton
      ><ElButton native-type="button" :disabled="busy || !canRead" @click="load">刷新列表</ElButton>
    </form>
    <div class="model-filters" aria-label="模型筛选">
      <label
        >模型种类<select v-model="filters.kind" :disabled="busy" @change="changeKindFilter">
          <option value="">全部类型</option>
          <option v-for="(label, key) in kindLabels" :key="key" :value="key">{{ label }}</option>
        </select></label
      >
      <label v-if="filters.kind === 'embedding'"
        >Embedding 输入类型<select
          v-model="filters.embeddingInputType"
          :disabled="busy"
          @change="resetPage"
        >
          <option value="">全部输入类型</option>
          <option value="text">纯文本</option>
          <option value="multimodal">文本与图片</option>
        </select></label
      >
      <label
        >启用状态<select v-model="filters.enabled" :disabled="busy" @change="resetPage">
          <option value="">全部启用状态</option>
          <option value="true">已启用</option>
          <option value="false">已停用</option>
        </select></label
      >
      <label
        >可用状态<select v-model="filters.availability" :disabled="busy" @change="resetPage">
          <option value="">全部可用状态</option>
          <option v-for="(label, key) in availabilityLabels" :key="key" :value="key">
            {{ label }}
          </option>
        </select></label
      >
      <details class="additional-filters">
        <summary>更多筛选{{ filters.access ? '（已应用）' : '' }}</summary>
        <label
          >创建者关系<select v-model="filters.access" :disabled="busy" @change="resetPage">
            <option value="">全部创建者</option>
            <option value="owned">本人创建</option>
            <option value="shared">他人共享</option>
          </select></label
        >
      </details>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="message" role="status">{{ message }}</p>
    <SurfaceCard as="div" variant="resource" class="ai-table-panel">
      <ResourceTable class="design-table" :data="items" :row-class-name="uiTableRowClass0"
        ><UiTableColumn0 min-width="200"
          ><template #header>模型 / 来源</template
          ><template #default="{ row: provider }">
            <strong>{{ provider.displayName }}</strong
            ><small class="model-key">{{ provider.modelKey }}</small>
            <small
              >{{ provider.providerName }} ·
              {{ provider.scope === 'personal' ? '个人' : '团队共享' }}</small
            >
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>种类与允许能力</template
          ><template #default="{ row: provider }">
            {{ kindLabels[provider.kind] }}
            <div class="model-capability-tags">
              <span v-for="capability in provider.capabilities" :key="capability">{{
                capabilityLabels[capability]
              }}</span>
            </div>
            <small v-if="provider.kind === 'embedding'">{{
              provider.embeddingInputType === 'multimodal' ? '文本与图片' : '纯文本'
            }}</small>
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>状态与请求策略</template
          ><template #default="{ row: provider }">
            <span class="design-pill" :class="{ failed: provider.availability !== 'available' }">{{
              availabilityLabels[provider.availability]
            }}</span
            ><small
              >额外重试 {{ provider.extraRetries }} 次 · 超时
              {{ provider.timeoutSeconds }} 秒</small
            ><small>{{ provider.apiMode }}</small>
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>最近能力测试</template
          ><template #default="{ row: provider }">
            {{ testStatus(provider)
            }}<small v-if="provider.lastTest">{{ formatTime(provider.lastTest.startedAt) }}</small>
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="240"
          ><template #header>操作</template
          ><template #default="{ row: provider }">
            <div class="provider-row-actions">
              <ElButton
                class="text-button"
                :aria-label="manages(provider) ? '编辑配置' : '查看配置'"
                :title="actionTitle('config', provider)"
                :disabled="editorOpen"
                @click="open(provider.id, $event)"
                native-type="button"
                link
              >
                {{ manages(provider) ? '配置' : '查看' }}
              </ElButton>
              <ElButton
                class="text-button"
                :disabled="editorOpen || !canTest"
                :title="actionTitle('test', provider)"
                @click="open(provider.id, $event, 'test')"
                native-type="button"
                link
              >
                测试
              </ElButton>
              <ElButton
                class="text-button"
                :disabled="editorOpen || !manages(provider)"
                :title="actionTitle('delete', provider)"
                @click="open(provider.id, $event, 'delete')"
                native-type="button"
                link
              >
                删除
              </ElButton>
            </div>
          </template></UiTableColumn0
        ><template #empty><span class="table-empty-placeholder" /></template
      ></ResourceTable>
      <div v-if="!items.length" class="design-empty" role="status">
        {{
          !canRead
            ? '当前范围没有读取模型的权限。'
            : busy
              ? '正在读取模型…'
              : error
                ? '模型读取失败，请重试。'
                : query || Object.values(filters).some(Boolean)
                  ? '没有匹配的模型，请调整查询条件。'
                  : '当前范围暂无模型，请先配置供应商，再登记模型。'
        }}
      </div>
      <CursorPager
        id="aimodels-page-size"
        :page="pageIndex + 1"
        :count="items.length"
        v-model:size="limit"
        :has-next="!!nextCursor"
        :disabled="busy"
        @size="resetPage"
        @previous="previous"
        @next="next"
      />
    </SurfaceCard>
    <p class="design-notice">
      保存配置不会发起收费请求。能力声明与测试结论分别记录；目录导入的模型默认停用，测试不会自动启用或调整顺序。
    </p>
    <AiModelEditor
      v-if="editorOpen"
      :key="editingId ?? 'new'"
      :model-id="editingId"
      :mode="editorMode"
      :workspace-id="workspaceId"
      :actions="actions"
      @close="close"
      @changed="changed"
      @pending="emit('pending', $event)"
    />
  </section>
</template>
<script setup lang="ts">
import SurfaceCard from '../ui/SurfaceCard.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import CursorPager from '../ui/CursorPager.vue'
import { ElTableColumn, ElButton, type ButtonInstance } from 'element-plus'

import { computed, nextTick, onActivated, onMounted, reactive, ref, watch } from 'vue'
import type { AiModel, AiModelList } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
import AiModelEditor from './AiModelEditor.vue'
import { formatTime } from './ai-provider-view'
import { kindLabels, availabilityLabels, capabilityLabels } from './ai-model-view'
import './ai-providers.css'
const props = defineProps<{ workspaceId: string | null; actions: string[] }>()
const emit = defineEmits<{ editing: [boolean]; pending: [boolean]; loading: [boolean] }>()
const session = useSession()
const items = ref<AiModel[]>([]),
  busy = ref(false),
  error = ref(''),
  message = ref('')
const draftQuery = ref(''),
  query = ref(''),
  limit = ref(10),
  nextCursor = ref<string | null>(null),
  pageIndex = ref(0)
const cursors = ref<(string | null)[]>([null])
// 筛选交给服务端后再分页，避免只筛本页造成漏项。
const filters = reactive({
  kind: '',
  embeddingInputType: '',
  enabled: '',
  availability: '',
  access: '',
})
function changeKindFilter() {
  if (filters.kind !== 'embedding') filters.embeddingInputType = ''
  resetPage()
}
const editorOpen = ref(false),
  editorMode = ref<'config' | 'test' | 'delete'>('config'),
  editingId = ref<string | null>(null),
  createButton = ref<ButtonInstance>()
let trigger: HTMLElement | null = null
let restoreAfterLoad = false
let hasBeenActivated = false
const canRead = computed(
  () => props.actions.includes('ai.use') || props.actions.includes('ai.manage')
)
const canManage = computed(() => props.actions.includes('ai.manage'))
const canTest = computed(
  () => props.actions.includes('ai.use') && props.actions.includes('ai.test')
)
const teamAdminActions = [
  'workspace.read',
  'workspace.manage',
  'workspace.members.manage',
  'workspace.roles.assign',
]
function manages(provider: AiModel) {
  return (
    canManage.value &&
    (provider.ownerId === session.me?.user.id ||
      (provider.visibility === 'workspace' &&
        teamAdminActions.every((action) => props.actions.includes(action))))
  )
}
function actionTitle(action: 'config' | 'test' | 'delete', provider: AiModel) {
  // 禁用按钮无法用键盘聚焦，悬停说明需覆盖编辑器占用、测试权限与资源归属三种原因。
  if (editorOpen.value) return '请先关闭当前模型编辑器'
  if (action === 'test' && !canTest.value) return '需要模型测试权限'
  if (action === 'delete') {
    if (!canManage.value) return '需要模型管理权限才能删除'
    if (!manages(provider)) return '只能管理本人创建的模型，团队共享模型需团队管理员操作'
  }
  return {
    config: manages(provider) ? '编辑模型配置' : '查看模型配置',
    test: '测试模型能力',
    delete: '删除模型',
  }[action]
}
function testStatus(provider: AiModel) {
  const test = provider.lastTest
  if (!test) return '尚未测试'
  if (test.validity.state === 'invalidated') return '配置已变更，需重新测试'
  if (test.validity.state === 'expired') return '测试已过期'
  return {
    accepted: '等待测试',
    running: '测试中',
    succeeded: '测试通过',
    failed: '测试失败',
    unsupported: '不支持所选测试',
  }[test.status]
}
async function load() {
  if (busy.value) return
  error.value = ''
  message.value = ''
  if (!canRead.value) {
    items.value = []
    nextCursor.value = null
    return
  }
  busy.value = true
  try {
    const params = new URLSearchParams({
      limit: String(limit.value),
      ...(query.value ? { query: query.value } : {}),
      ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
    })
    if (cursors.value[pageIndex.value]) params.set('cursor', cursors.value[pageIndex.value]!)
    const result = await api.request<AiModelList>(`/ai/models?${params}`, {
      schema: 'AiModelList',
      ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
    })
    items.value = result.data.items
    nextCursor.value = result.data.nextCursor
  } catch (value) {
    items.value = []
    nextCursor.value = null
    error.value = value instanceof Error ? value.message : '模型读取失败'
  } finally {
    busy.value = false
  }
}
function resetPage() {
  pageIndex.value = 0
  cursors.value = [null]
  void load()
}
function search() {
  query.value = draftQuery.value.trim()
  resetPage()
}
function previous() {
  if (pageIndex.value > 0) {
    pageIndex.value--
    void load()
  }
}
function next() {
  if (nextCursor.value) {
    cursors.value[pageIndex.value + 1] = nextCursor.value
    pageIndex.value++
    void load()
  }
}
function open(id: string | null, event: Event, mode: 'config' | 'test' | 'delete' = 'config') {
  if (editorOpen.value) return
  trigger = event.currentTarget as HTMLElement
  editingId.value = id
  editorMode.value = mode
  editorOpen.value = true
  emit('editing', true)
}
async function close() {
  editorOpen.value = false
  editingId.value = null
  emit('editing', false)
  emit('pending', false)
  restoreAfterLoad = true
  await restoreFocus()
}
async function restoreFocus() {
  await nextTick()
  // 保存后列表刷新会暂时禁用触发按钮，等本次读取结束再还原焦点。
  if (!restoreAfterLoad || busy.value || editorOpen.value) return
  restoreAfterLoad = false
  if (trigger?.isConnected && !(trigger as HTMLButtonElement).disabled) trigger.focus()
  else createButton.value?.ref?.focus()
}
watch(busy, (value) => {
  emit('loading', value)
  if (!value) void restoreFocus()
})
function changed() {
  resetPage()
}
watch(
  () => props.workspaceId,
  () => {
    query.value = ''
    draftQuery.value = ''
    Object.assign(filters, {
      kind: '',
      embeddingInputType: '',
      enabled: '',
      availability: '',
      access: '',
    })
    resetPage()
  }
)
onMounted(load)
onActivated(() => {
  // KeepAlive 会保留列表快照；重新进入模型页时读取一次，才能看到其他模块刚导入的模型。
  if (hasBeenActivated) void load()
  hasBeenActivated = true
})
const uiTableRows0 = () => items.value
type UiTableRow0 = ReturnType<typeof uiTableRows0>[number]
function uiTableRowClass0({ row: provider }: { row: UiTableRow0 }) {
  return editorOpen.value && editingId.value === provider.id ? 'is-selected' : ''
}
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const UiTableColumn0 = ElTableColumn<UiTableRow0>
</script>
<style scoped>
.additional-filters summary {
  padding-block: 10px;
  font-size: 15px;
  cursor: pointer;
}
.additional-filters summary:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}
</style>
