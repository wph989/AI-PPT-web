<template>
  <section class="space-y-4" aria-labelledby="features-title" :aria-busy="busy">
    <h2 id="features-title" class="sr-only">{{ translate('功能绑定') }}</h2>
    <Alert v-if="error" tone="error" class="my-0">{{ error }}</Alert>
    <div class="grid items-start gap-6 md:grid-cols-[224px_minmax(0,1fr)]">
      <nav
        ref="navigation"
        class="flex flex-col gap-1.5 rounded-2xl border border-border bg-card p-3 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] md:sticky md:top-[calc(var(--app-topbar-height)+20px)]"
        :aria-label="translate('选择AI功能')"
      >
        <div class="mb-1.5 flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            :disabled="busy || !canRead"
            :title="
              !canRead
                ? translate('需要读取功能绑定的权限')
                : busy
                  ? translate('正在读取功能绑定，请稍候')
                  : translate('刷新功能绑定')
            "
            :aria-label="translate('刷新功能')"
            type="button"
            @click="load"
          >
            {{ translate('刷新') }}
          </Button>
        </div>
        <div
          v-for="feature in items"
          :key="feature.key"
          :data-feature-key="feature.key"
          :data-selected="editingKey === feature.key"
        >
          <Button
            variant="ghost"
            :aria-label="
              translate('{value1}功能绑定：{value2}', {
                value1: owns(feature.ownerId, !!workspaceId)
                  ? translate('编辑')
                  : translate('查看'),
                value2: feature.name,
              })
            "
            :disabled="editorLocked && editingKey !== feature.key"
            :title="
              editorLocked && editingKey !== feature.key
                ? translate('当前功能有未保存的更改或待确认的保存，处理后才能切换')
                : undefined
            "
            :aria-current="editingKey === feature.key ? 'page' : undefined"
            type="button"
            :class="[
              'min-h-12 w-full justify-between gap-2 px-3 py-2 text-left font-normal border',
              editingKey === feature.key
                ? 'border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)] hover:bg-[var(--status-brand-bg)]'
                : 'border-transparent hover:bg-secondary/75',
            ]"
            @click="open(feature.key)"
          >
            <strong class="truncate text-[13px] font-medium">{{ feature.name }}</strong>
            <small class="shrink-0 whitespace-nowrap text-xs text-muted-foreground">
              {{ feature.bindings.length }} {{ translate('个已绑定') }}
            </small>
          </Button>
        </div>
        <p v-if="!items.length" class="px-2 py-3 text-xs text-muted-foreground" role="status">
          {{
            !canRead
              ? translate('当前范围没有读取功能绑定的权限。')
              : busy
                ? translate('正在读取功能绑定…')
                : error
                  ? translate('功能读取失败，请重试。')
                  : translate('当前范围没有功能配置。')
          }}
        </p>
      </nav>
      <Card v-if="editingKey" as="div" class="p-6">
        <AiFeatureEditor
          :key="`${workspaceId ?? 'personal'}:${editingKey}`"
          :feature-key="editingKey"
          :workspace-id="workspaceId"
          :actions="actions"
          @close="close"
          @changed="load"
          @locked="setLocked"
        />
      </Card>
      <Card v-else as="section" class="min-h-[260px] space-y-2 p-7">
        <h3 class="text-base font-semibold text-foreground">
          {{ translate('配置创作 Agent 与资料服务') }}
        </h3>
        <p class="text-sm text-foreground/90">
          {{ translate('创作 Agent 共用一套模型与预算；资料服务按需要配置。') }}
        </p>
      </Card>
    </div>
    <p
      class="rounded-xl border border-border bg-secondary px-4 py-2.5 text-xs leading-relaxed text-muted-foreground"
    >
      {{ translate('模型停用或撤权会保留原绑定位置。调用按候选顺序、输入能力和预算选择模型。') }}
    </p>
  </section>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { nextTick, onMounted, ref, watch } from 'vue'
import type { AiFeature, AiFeatureList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import { api } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'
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
  get failureText() {
    return translate('功能读取失败')
  },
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
