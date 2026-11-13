<template>
  <section class="ai-providers" aria-labelledby="features-title" :aria-busy="busy">
    <h2 id="features-title" class="sr-only">功能绑定</h2>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="feature-workspace">
      <nav class="feature-navigation" aria-label="选择AI功能">
        <div class="feature-navigation-tools">
          <label class="feature-search"
            ><span class="sr-only">筛选已加载功能</span
            ><input v-model="query" maxlength="100" placeholder="筛选功能"
          /></label>
          <ElButton
            :disabled="busy || !canRead"
            :title="
              !canRead
                ? '需要读取功能绑定的权限'
                : busy
                  ? '正在读取功能绑定，请稍候'
                  : '刷新功能绑定'
            "
            aria-label="刷新功能"
            @click="load"
            native-type="button"
          >
            刷新
          </ElButton>
        </div>
        <div
          v-for="feature in filtered"
          :key="feature.key"
          :data-feature-key="feature.key"
          :data-selected="editingKey === feature.key"
        >
          <ElButton
            :aria-label="`${manages(feature) ? '编辑' : '查看'}功能绑定：${feature.name}`"
            :disabled="editorLocked && editingKey !== feature.key"
            :aria-current="editingKey === feature.key ? 'page' : undefined"
            @click="open(feature.key, $event)"
            native-type="button"
          >
            <strong>{{ feature.name }}</strong
            ><small>{{ feature.bindings.length }} 个已绑定</small>
          </ElButton>
        </div>
        <p v-if="!filtered.length" role="status">
          {{
            !canRead
              ? '当前范围没有读取功能绑定的权限。'
              : busy
                ? '正在读取功能绑定…'
                : error
                  ? '功能读取失败，请重试。'
                  : '没有匹配的功能。'
          }}
        </p>
      </nav>
      <div v-if="editingKey" class="feature-editor-shell design-card">
        <AiFeatureEditor
          :key="`${workspaceId ?? 'personal'}:${editingKey}`"
          :feature-key="editingKey"
          :workspace-id="workspaceId"
          :actions="actions"
          embedded
          @close="close"
          @changed="load"
          @pending="emit('pending', $event)"
          @locked="setLocked"
        />
      </div>
      <section v-else class="design-card feature-overview">
        <h3>按功能安排模型</h3>
        <p>从左侧选择功能，查看候选模型顺序和调用上限。</p>
        <p class="muted">保存绑定不会发起模型请求。</p>
      </section>
    </div>
    <p class="design-notice">
      模型停用或撤权会保留原绑定位置。调用按候选顺序、输入能力和预算选择模型。图片生成仅供配置与测试，页面自动配图尚未开放。
    </p>
  </section>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'

import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { AiFeature, AiFeatureList } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useSession } from '../identity/session'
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
const editorLocked = ref(false)
// 默认展示首个授权功能；仅草稿和在途请求阻止切换，保持左侧为可直接操作的导航。
let autoSelect = true
function setLocked(value: boolean) {
  editorLocked.value = value
  emit('editing', value)
}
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
    if (autoSelect && !editingKey.value && items.value.length) editingKey.value = items.value[0].key
  } catch (value) {
    items.value = []
    error.value = value instanceof Error ? value.message : '功能读取失败'
  } finally {
    busy.value = false
  }
}
function open(key: AiFeature['key'], event: Event) {
  if (editorLocked.value && editingKey.value !== key) return
  trigger = event.currentTarget as HTMLElement
  if (editingKey.value === key) {
    document.getElementById('feature-editor-title')?.focus()
    return
  }
  editingKey.value = key
}
async function close() {
  autoSelect = false
  editingKey.value = null
  editorLocked.value = false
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
    editingKey.value = null
    editorLocked.value = false
    autoSelect = true
    void load()
  }
)
onMounted(load)
</script>
<style scoped>
.feature-workspace {
  display: grid;
  grid-template-columns: 210px minmax(0, 1fr);
  gap: 24px;
  align-items: start;
  margin-bottom: 24px;
}
.feature-navigation {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 12px;
  border: 1px solid #dbe3f1;
  border-radius: 10px;
  background: #f8faff;
}
.feature-navigation > div {
  border-radius: 6px;
}
.feature-navigation > div[data-selected='true'] {
  background: #eef2ff;
}
.feature-navigation button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: 48px;
  padding: 10px 12px;
  background: transparent;
  border: 1px solid transparent;
  text-align: left;
}
.feature-navigation button[aria-current='page'] {
  border-color: #dbe3ff;
  color: #3157d5;
}
.feature-navigation strong {
  font-weight: 500;
  font-size: 15px;
}
.feature-navigation small {
  margin: 0;
  color: #52647d;
  font-size: 13px;
  white-space: nowrap;
}
.feature-overview {
  min-height: 260px;
  padding: 28px;
}
.feature-search {
  display: grid;
  gap: 7px;
  min-width: 0;
}
.feature-navigation-tools {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
}
.feature-editor-shell {
  min-width: 0;
  padding: 0;
}
.feature-editor-shell :deep(.embedded-editor) {
  border: 0;
  padding: 24px;
}
.feature-editor-shell :deep(.editor-topline) {
  padding: 0 0 16px;
  border-bottom: 1px solid #e1e7ef;
}
.feature-navigation-tools input {
  width: 100%;
  min-width: 0;
}
.feature-navigation-tools button {
  width: auto;
  padding: 8px;
  flex-shrink: 0;
  border-color: #dbe3f1;
  background: #fff;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
