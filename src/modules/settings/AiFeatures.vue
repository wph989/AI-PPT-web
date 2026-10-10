<template>
  <section class="ai-providers" aria-labelledby="features-title" :aria-busy="busy">
    <header class="design-heading">
      <div>
        <h2 id="features-title">功能绑定</h2>
        <p class="muted">为九类功能安排候选模型顺序。保存配置不发起模型请求。</p>
      </div>
      <button :disabled="busy || !canRead" @click="load">刷新功能</button>
    </header>
    <label class="feature-search"
      >筛选已加载功能<input v-model="query" maxlength="100" placeholder="功能名称或说明"
    /></label>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="ai-table-panel">
      <table class="design-table feature-table">
        <thead>
          <tr>
            <th>功能</th>
            <th>优先顺序</th>
            <th>可用状态 / 请求上限</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="feature in filtered"
            :key="feature.key"
            :data-selected="editingKey === feature.key"
          >
            <td>
              <strong>{{ feature.name }}</strong
              ><small>{{ feature.description }}</small
              ><span v-if="feature.managementOnly" class="design-pill">仅配置与测试</span>
            </td>
            <td>
              <ol v-if="feature.bindings.length" class="feature-order">
                <li v-for="binding in feature.bindings" :key="binding.modelId">
                  {{ binding.modelName }}<small>{{ binding.providerName }}</small>
                </li>
              </ol>
              <span v-else class="muted">尚未绑定</span>
            </td>
            <td>
              <div v-for="binding in feature.bindings" :key="binding.modelId" class="feature-state">
                <span class="design-pill" :class="{ failed: binding.availability !== 'available' }"
                  >{{ binding.priority }} · {{ availabilityLabels[binding.availability] }}</span
                >
              </div>
              <small
                >最多 {{ feature.failoverLimit }} 个候选 · 共
                {{ feature.maxTotalRequests }} 次请求</small
              >
            </td>
            <td>
              <button :disabled="!!editingKey" @click="open(feature.key, $event)">
                {{ manages(feature) ? '编辑绑定' : '查看绑定' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="!filtered.length" class="design-empty" role="status">
        {{
          !canRead
            ? '当前范围没有读取功能绑定的权限。'
            : busy
              ? '正在读取功能绑定…'
              : error
                ? '功能读取失败，请重试。'
                : query
                  ? '没有匹配的功能，请调整筛选。'
                  : '当前没有已登记功能。'
        }}
      </div>
    </div>
    <p class="design-notice">
      模型停用或撤权会保留原绑定位置。调用网关尚未接通；接通后按候选顺序与输入能力选择。图片生成仅供配置与测试，页面自动配图尚未开放。
    </p>
    <AiFeatureEditor
      v-if="editingKey"
      :key="editingKey"
      :feature-key="editingKey"
      :workspace-id="workspaceId"
      :actions="actions"
      @close="close"
      @changed="load"
      @pending="emit('pending', $event)"
    />
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { AiFeature, AiFeatureList } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
import { availabilityLabels } from './ai-model-view'
import AiFeatureEditor from './AiFeatureEditor.vue'
import './ai-providers.css'
const props = defineProps<{ workspaceId: string | null; actions: string[] }>()
const emit = defineEmits<{ editing: [boolean]; pending: [boolean]; loading: [boolean] }>()
const session = useSession(),
  items = ref<AiFeature[]>([]),
  busy = ref(false),
  error = ref(''),
  query = ref(''),
  editingKey = ref<AiFeature['key'] | null>(null)
const canRead = computed(
  () => props.actions.includes('ai.use') || props.actions.includes('ai.manage')
)
const filtered = computed(() =>
  items.value.filter((feature) => (feature.name + feature.description).includes(query.value.trim()))
)
let trigger: HTMLElement | null = null,
  restore = false
function manages(feature: AiFeature) {
  return (
    props.actions.includes('ai.manage') &&
    (feature.ownerId === session.me?.user.id ||
      (!!props.workspaceId &&
        [
          'workspace.read',
          'workspace.manage',
          'workspace.members.manage',
          'workspace.roles.assign',
        ].every((action) => props.actions.includes(action))))
  )
}
async function load() {
  if (busy.value) return
  error.value = ''
  if (!canRead.value) {
    items.value = []
    return
  }
  busy.value = true
  try {
    items.value = (
      await api.request<AiFeatureList>('/ai/features', {
        schema: 'AiFeatureList',
        ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
      })
    ).data.items
  } catch (value) {
    items.value = []
    error.value = value instanceof Error ? value.message : '功能读取失败'
  } finally {
    busy.value = false
  }
}
function open(key: AiFeature['key'], event: Event) {
  trigger = event.currentTarget as HTMLElement
  editingKey.value = key
  emit('editing', true)
}
async function close() {
  editingKey.value = null
  emit('editing', false)
  emit('pending', false)
  restore = true
  await restoreFocus()
}
async function restoreFocus() {
  await nextTick()
  if (restore && !busy.value && !editingKey.value) {
    restore = false
    trigger?.focus()
  }
}
watch(busy, (value) => {
  emit('loading', value)
  if (!value) void restoreFocus()
})
watch(
  () => props.workspaceId,
  () => {
    query.value = ''
    void load()
  }
)
onMounted(load)
</script>
<style scoped>
.feature-search {
  display: grid;
  gap: 7px;
  width: min(420px, 100%);
  margin-bottom: 20px;
}
.feature-table th:first-child {
  width: 30%;
}
.feature-table th:nth-child(2) {
  width: 28%;
}
.feature-order {
  padding-left: 22px;
  margin: 0;
}
.feature-order li + li {
  margin-top: 8px;
}
.feature-state {
  margin-bottom: 8px;
}
</style>
