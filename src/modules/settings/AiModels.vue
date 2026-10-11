<template>
  <section class="ai-providers" aria-labelledby="models-title" :aria-busy="busy">
    <header class="design-heading">
      <div>
        <h2 id="models-title">模型</h2>
        <p class="muted">登记模型能力和请求参数，使用范围继承供应商。能力测试单独执行。</p>
      </div>
      <button
        ref="createButton"
        class="primary"
        :disabled="!canManage || busy || editorOpen"
        @click="open(null, $event)"
      >
        ＋ 新增模型
      </button>
    </header>
    <form class="provider-toolbar" @submit.prevent="search">
      <label
        >搜索模型名称或标识<input
          v-model="draftQuery"
          maxlength="200"
          placeholder="输入名称或模型标识"
          :disabled="busy" /></label
      ><button :disabled="busy || !canRead">查询</button
      ><button type="button" :disabled="busy || !canRead" @click="load">刷新列表</button>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="message" role="status">{{ message }}</p>
    <div class="ai-table-panel">
      <table class="design-table">
        <thead>
          <tr>
            <th>模型</th>
            <th>供应商 / 模型标识</th>
            <th>能力</th>
            <th>状态 / 最近测试</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="provider in items"
            :key="provider.id"
            :data-selected="editorOpen && editingId === provider.id"
          >
            <td>
              <strong>{{ provider.displayName }}</strong
              ><small
                >{{ provider.enabled ? '已启用' : '已停用' }} ·
                {{ provider.scope === 'personal' ? '个人' : '团队共享' }}</small
              >
            </td>
            <td>
              {{ provider.providerName }}<small>{{ provider.modelKey }}</small
              ><small>{{ kindLabels[provider.kind] }} · {{ provider.apiMode }}</small>
            </td>
            <td>{{ provider.capabilities.map((key) => capabilityLabels[key]).join('、') }}</td>
            <td>
              <span
                class="design-pill"
                :class="{ failed: provider.availability !== 'available' }"
                >{{ availabilityLabels[provider.availability] }}</span
              ><small>{{ testStatus(provider) }}</small
              ><small v-if="provider.lastTest">{{ formatTime(provider.lastTest.startedAt) }}</small>
            </td>
            <td>
              <button :disabled="editorOpen" @click="open(provider.id, $event)">
                {{ manages(provider) ? '编辑配置' : '查看配置' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="!items.length" class="design-empty" role="status">
        {{
          !canRead
            ? '当前范围没有读取模型的权限。'
            : busy
              ? '正在读取模型…'
              : error
                ? '模型读取失败，请重试。'
                : query
                  ? '没有匹配的模型，请调整查询条件。'
                  : '当前范围暂无模型，请先配置供应商，再登记模型。'
        }}
      </div>
    </div>
    <div class="provider-pagination">
      <label
        >每页<select v-model.number="limit" :disabled="busy" @change="resetPage">
          <option :value="10">10 条</option>
          <option :value="20">20 条</option>
          <option :value="50">50 条</option>
        </select></label
      ><span>第 {{ pageIndex + 1 }} 页 · 本页 {{ items.length }} 项</span
      ><button :disabled="busy || pageIndex === 0" @click="previous">上一页</button
      ><button :disabled="busy || !nextCursor" @click="next">下一页</button>
    </div>
    <p class="design-notice">
      保存配置不会发起收费请求。能力声明不等于测试证明；可在配置面板单独发起能力测试，生图及联合向量测试待接入。
    </p>
    <AiModelEditor
      v-if="editorOpen"
      :key="editingId ?? 'new'"
      :model-id="editingId"
      :workspace-id="workspaceId"
      :actions="actions"
      @close="close"
      @changed="changed"
      @pending="emit('pending', $event)"
    />
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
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
  limit = ref(20),
  nextCursor = ref<string | null>(null),
  pageIndex = ref(0)
const cursors = ref<(string | null)[]>([null])
const editorOpen = ref(false),
  editingId = ref<string | null>(null),
  createButton = ref<HTMLButtonElement>()
let trigger: HTMLElement | null = null
let restoreAfterLoad = false
const canRead = computed(
  () => props.actions.includes('ai.use') || props.actions.includes('ai.manage')
)
const canManage = computed(() => props.actions.includes('ai.manage'))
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
function open(id: string | null, event: Event) {
  if (editorOpen.value) return
  trigger = event.currentTarget as HTMLElement
  editingId.value = id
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
</script>
