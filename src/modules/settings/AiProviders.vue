<template>
  <section class="ai-providers" aria-labelledby="providers-title" :aria-busy="busy">
    <header class="design-heading">
      <div>
        <h2 id="providers-title">供应商</h2>
      </div>
      <button
        ref="createButton"
        class="primary"
        :disabled="!canManage || busy || editorOpen"
        :title="
          !canManage
            ? '需要供应商管理权限才能新增供应商'
            : busy
              ? '正在读取供应商，请稍候'
              : editorOpen
                ? '请先关闭当前供应商编辑器'
                : '新增供应商'
        "
        @click="open(null, $event)"
      >
        ＋ 新增供应商
      </button>
    </header>
    <form class="provider-toolbar" @submit.prevent="search">
      <label
        >搜索供应商名称或身份<input
          v-model="draftQuery"
          maxlength="200"
          placeholder="输入名称或供应商 ID"
          :disabled="busy" /></label
      ><ElButton :disabled="busy || !canRead" native-type="submit">查询</ElButton
      ><ElButton native-type="button" :disabled="busy || !canRead" @click="load">刷新列表</ElButton>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="message" role="status">{{ message }}</p>
    <SurfaceCard as="div" variant="resource" class="ai-table-panel">
      <ResourceTable class="design-table" :data="items" :row-class-name="uiTableRowClass0"
        ><UiTableColumn0 min-width="200"
          ><template #header>供应商</template
          ><template #default="{ row: provider }">
            <strong>{{ provider.name }}</strong
            ><span class="provider-status" :class="{ enabled: provider.enabled }">{{
              provider.enabled ? '已启用' : '已停用'
            }}</span>
            <small
              >配置 v{{ provider.revision }} ·
              {{ provider.scope === 'personal' ? '个人' : '团队共享' }}</small
            >
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>协议 / API 根地址</template
          ><template #default="{ row: provider }">
            {{ protocols[provider.protocol]
            }}<small class="provider-endpoint">{{ provider.baseUrl }}</small>
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>凭证状态</template
          ><template #default="{ row: provider }">
            <span
              :class="{ 'provider-credential-error': provider.credentialState === 'unreadable' }"
              >{{ credentialLabels[provider.credentialState] }}</span
            ><small v-if="provider.apiKeyHint">{{ provider.apiKeyHint }}</small>
            <small>{{
              provider.apiKeyUpdatedAt
                ? '更新于 ' + formatTime(provider.apiKeyUpdatedAt)
                : '尚无密钥更新时间'
            }}</small>
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>最近测试</template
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
                :disabled="editorOpen"
                :title="actionTitle('catalog', provider)"
                @click="open(provider.id, $event, 'catalog')"
                native-type="button"
                link
              >
                拉取模型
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
            ? '当前范围没有读取供应商的权限。'
            : busy
              ? '正在读取供应商…'
              : error
                ? '供应商读取失败，请重试。'
                : query
                  ? '没有匹配的供应商，请调整查询条件。'
                  : '当前范围暂无供应商，可新增连接后配置模型。'
        }}
      </div>
      <CursorPager
        id="aiproviders-page-size"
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
    <details class="provider-help">
      <summary>连接、密钥与测试说明</summary>
      <p class="muted">密钥只写不回显。连接测试与模型能力测试分别记录。</p>
      <p class="muted">
        保存连接不会发起收费请求。可在供应商面板测试连接、拉取模型并导入所选模型；能力测试在模型面板单独发起。
      </p>
    </details>
    <AiProviderEditor
      v-if="editorOpen"
      :key="editingId ?? 'new'"
      :provider-id="editingId"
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
import { ElTableColumn, ElButton } from 'element-plus'

import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { AiProvider, AiProviderList } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
import AiProviderEditor from './AiProviderEditor.vue'
import { credentialLabels, protocols, formatTime } from './ai-provider-view'
import './ai-providers.css'
const props = defineProps<{ workspaceId: string | null; actions: string[] }>()
const emit = defineEmits<{ editing: [boolean]; pending: [boolean]; loading: [boolean] }>()
const session = useSession()
const items = ref<AiProvider[]>([]),
  busy = ref(false),
  error = ref(''),
  message = ref('')
const draftQuery = ref(''),
  query = ref(''),
  limit = ref(10),
  nextCursor = ref<string | null>(null),
  pageIndex = ref(0)
const cursors = ref<(string | null)[]>([null])
const editorOpen = ref(false),
  editorMode = ref<'config' | 'test' | 'catalog' | 'delete'>('config'),
  editingId = ref<string | null>(null),
  createButton = ref<HTMLButtonElement>()
let trigger: HTMLElement | null = null
let restoreAfterLoad = false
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
function manages(provider: AiProvider) {
  return (
    canManage.value &&
    (provider.ownerId === session.me?.user.id ||
      (provider.visibility === 'workspace' &&
        teamAdminActions.every((action) => props.actions.includes(action))))
  )
}
function actionTitle(action: 'config' | 'test' | 'catalog' | 'delete', provider: AiProvider) {
  // 禁用按钮无法用键盘聚焦，悬停说明需覆盖编辑器占用、测试权限与资源归属三种原因。
  if (editorOpen.value) return '请先关闭当前供应商编辑器'
  if (action === 'test' && !canTest.value) return '需要测试权限'
  if (action === 'delete') {
    if (!canManage.value) return '需要供应商管理权限才能删除'
    if (!manages(provider)) return '只能管理本人创建的供应商，团队共享供应商需团队管理员操作'
  }
  return {
    config: manages(provider) ? '编辑供应商配置' : '查看供应商配置',
    test: '测试供应商连接',
    catalog: '拉取供应商模型列表',
    delete: '删除供应商',
  }[action]
}
function testStatus(provider: AiProvider) {
  const test = provider.lastTest
  if (!test) return '尚未测试'
  if (test.validity.state === 'invalidated') return '配置已变更，需重新测试'
  if (test.validity.state === 'expired') return '测试已过期'
  return {
    accepted: '等待测试',
    running: '测试中',
    succeeded: '测试通过',
    failed: '测试失败',
    unsupported: '不支持连接测试',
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
    })
    if (cursors.value[pageIndex.value]) params.set('cursor', cursors.value[pageIndex.value]!)
    const result = await api.request<AiProviderList>(`/ai/providers?${params}`, {
      schema: 'AiProviderList',
      ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
    })
    items.value = result.data.items
    nextCursor.value = result.data.nextCursor
  } catch (value) {
    items.value = []
    nextCursor.value = null
    error.value = value instanceof Error ? value.message : '供应商读取失败'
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
function open(
  id: string | null,
  event: Event,
  mode: 'config' | 'test' | 'catalog' | 'delete' = 'config'
) {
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
  else createButton.value?.focus()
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
    resetPage()
  }
)
onMounted(load)
const uiTableRows0 = () => items.value
type UiTableRow0 = ReturnType<typeof uiTableRows0>[number]
function uiTableRowClass0({ row: provider }: { row: UiTableRow0 }) {
  return editorOpen.value && editingId.value === provider.id ? 'is-selected' : ''
}
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const UiTableColumn0 = ElTableColumn<UiTableRow0>
</script>
