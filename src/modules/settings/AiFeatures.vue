<template>
  <section class="ai-features" aria-labelledby="features-title" :aria-busy="busy">
    <h2 id="features-title" class="sr-only">功能绑定</h2>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="feature-workspace">
      <nav ref="navigation" class="feature-navigation" aria-label="选择AI功能">
        <div class="feature-navigation-tools">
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
            native-type="button"
            @click="load"
          >
            刷新
          </ElButton>
        </div>
        <div
          v-for="feature in items"
          :key="feature.key"
          :data-feature-key="feature.key"
          :data-selected="editingKey === feature.key"
        >
          <ElButton
            :aria-label="`${owns(feature.ownerId, !!workspaceId) ? '编辑' : '查看'}功能绑定：${feature.name}`"
            :disabled="editorLocked && editingKey !== feature.key"
            :title="
              editorLocked && editingKey !== feature.key
                ? '当前功能有未保存的更改或待确认的保存，处理后才能切换'
                : undefined
            "
            :aria-current="editingKey === feature.key ? 'page' : undefined"
            native-type="button"
            @click="open(feature.key)"
          >
            <strong>{{ feature.name }}</strong><small>{{ feature.bindings.length }} 个已绑定</small>
          </ElButton>
        </div>
        <p v-if="!items.length" role="status">
          {{
            !canRead
              ? '当前范围没有读取功能绑定的权限。'
              : busy
                ? '正在读取功能绑定…'
                : error
                  ? '功能读取失败，请重试。'
                  : '当前范围没有功能配置。'
          }}
        </p>
      </nav>
      <SurfaceCard v-if="editingKey" as="div">
        <AiFeatureEditor
          :key="`${workspaceId ?? 'personal'}:${editingKey}`"
          :feature-key="editingKey"
          :workspace-id="workspaceId"
          :actions="actions"
          @close="close"
          @changed="load"
          @locked="setLocked"
        />
      </SurfaceCard>
      <SurfaceCard v-else as="section" class="feature-overview">
        <h3>配置创作 Agent 与资料服务</h3>
        <p>创作 Agent 共用一套模型与预算；资料服务按需要配置。</p>
        <p class="muted">保存绑定不会发起模型请求。</p>
      </SurfaceCard>
    </div>
    <p class="design-notice">
      模型停用或撤权会保留原绑定位置。调用按候选顺序、输入能力和预算选择模型。
    </p>
  </section>
</template>
<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { ElButton } from 'element-plus'
import type { AiFeature, AiFeatureList } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { useAiAccess } from './ai-access'
import AiFeatureEditor from './AiFeatureEditor.vue'

const props = defineProps<{ workspaceId: string | null; actions: string[] }>()
const emit = defineEmits<{ editing: [boolean]; loading: [boolean] }>()
const { canRead, owns } = useAiAccess(() => props.actions)
const navigation = ref<HTMLElement>(),
  editingKey = ref<AiFeature['key'] | null>(null),
  editorLocked = ref(false)
// 默认展开第一项功能；用户自己关掉之后不再替他展开。
let autoSelect = true,
  /** 编辑器关闭后，焦点要回到这项功能的入口。 */
  closedKey: AiFeature['key'] | null = null

// 功能清单一次读完，没有下一页；读取状态、无权限清空和读取途中条件变化后的重读沿用列表的共用实现。
const {
  items,
  busy,
  error,
  load: read,
} = useCursorList<AiFeature>({
  canRead: () => canRead.value,
  failureText: '功能读取失败',
  async read() {
    const { items: features } = (
      await api.request<AiFeatureList>('/ai/features', {
        schema: 'AiFeatureList',
        ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
      })
    ).data
    return { items: features, nextCursor: null }
  },
})
const load = () => void read()

function setLocked(value: boolean) {
  editorLocked.value = value
  emit('editing', value)
}
async function open(key: AiFeature['key']) {
  if (editorLocked.value && editingKey.value !== key) return
  closedKey = null
  editingKey.value = key
  // 用户点开某项功能才把焦点交给编辑器标题；自动展开第一项时焦点留在页签上。
  await nextTick()
  document.getElementById('feature-editor-title')?.focus()
}
async function restoreFocus() {
  await nextTick()
  if (!closedKey || busy.value || editingKey.value) return
  navigation.value?.querySelector<HTMLElement>(`[data-feature-key="${closedKey}"] button`)?.focus()
  closedKey = null
}
async function close() {
  autoSelect = false
  closedKey = editingKey.value
  editingKey.value = null
  setLocked(false)
  await restoreFocus()
}
watch(items, (features) => {
  if (autoSelect && !editingKey.value && features.length) editingKey.value = features[0].key
})
watch(busy, (value) => {
  emit('loading', value)
  if (!value) void restoreFocus()
})
watch([() => props.workspaceId, canRead], ([workspaceId], [before]) => {
  if (workspaceId !== before) {
    editingKey.value = null
    closedKey = null
    setLocked(false)
    autoSelect = true
  }
  // 换了范围，或读取权限有变化（重新核对后恢复、被撤销）都要重读；没有权限时这一步只清空。
  load()
})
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
.feature-navigation-tools {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
}
.feature-navigation-tools button {
  width: auto;
  padding: 8px;
  flex-shrink: 0;
  border-color: #dbe3f1;
  background: #fff;
}
.feature-overview {
  min-height: 260px;
  padding: 28px;
}
</style>
