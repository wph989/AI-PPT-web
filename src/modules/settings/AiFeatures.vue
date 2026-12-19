<template>
  <section class="space-y-4" aria-labelledby="features-title" :aria-busy="busy">
    <h2 id="features-title" class="sr-only">{{ translate('默认功能模型') }}</h2>
    <Alert v-if="error" tone="error" class="my-0">{{ error }}</Alert>
    <div class="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <nav
        ref="navigation"
        class="flex flex-col rounded-xl border border-border bg-card overflow-hidden"
        :aria-label="translate('选择AI功能')"
      >
        <div class="flex items-center justify-between border-b border-border px-3 py-2">
          <span class="text-[12px] font-semibold text-muted-foreground">
            {{ translate('业务能力槽位') }}
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            class="size-7"
            :disabled="busy || !canRead"
            :aria-label="translate('刷新功能')"
            :title="translate('刷新功能绑定')"
            type="button"
            @click="load"
          >
            <RefreshCw :class="['size-3.5', busy ? 'animate-spin' : '']" aria-hidden="true" />
          </Button>
        </div>

        <div class="p-1.5 space-y-0.5">
          <div
            v-for="feature in items"
            :key="feature.key"
            :data-feature-key="feature.key"
            :data-selected="editingKey === feature.key"
          >
            <button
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
                  ? translate('当前功能有未保存更改，请先保存或放弃')
                  : undefined
              "
              :aria-current="editingKey === feature.key ? 'page' : undefined"
              type="button"
              :class="[
                'flex w-full cursor-pointer flex-col gap-1 rounded-lg px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                editingKey === feature.key
                  ? 'bg-secondary text-foreground'
                  : 'text-foreground/85 hover:bg-secondary/60',
              ]"
              @click="open(feature.key)"
            >
              <span class="flex w-full items-center justify-between gap-2">
                <strong class="truncate text-[13px] font-medium">{{ feature.name }}</strong>
                <Badge :tone="feature.bindings.length ? 'brand' : 'neutral'" class="tabular-nums">
                  {{ feature.bindings.length }}
                </Badge>
              </span>
              <span class="truncate text-[11px] text-muted-foreground">
                {{
                  feature.bindings[0]
                    ? `${translate('首选')}: ${feature.bindings[0].modelName}`
                    : translate('尚未绑定候选模型')
                }}
              </span>
            </button>
          </div>
          <p
            v-if="!items.length"
            class="px-3 py-6 text-center text-xs text-muted-foreground"
            role="status"
          >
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
        </div>
      </nav>

      <Card v-if="editingKey" as="div" class="p-5">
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
      <EmptyState
        v-else
        :title="translate('选择左侧业务能力配置默认模型')"
        :description="translate('为对话创作、内容审查、向量化与检索重排指定主备模型链路。')"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { RefreshCw } from '@lucide/vue'
import type { AiFeature, AiFeatureList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { api } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'
import { useAiAccess } from './ai-access'
import AiFeatureEditor from './AiFeatureEditor.vue'
import { translate } from './messages'

const props = defineProps<{ workspaceId: string | null; actions: string[] }>()
const emit = defineEmits<{ editing: [boolean]; loading: [boolean] }>()
const { canRead, owns } = useAiAccess(() => props.actions)
const navigation = ref<HTMLElement>()
const editingKey = ref<AiFeature['key'] | null>(null)
const editorLocked = ref(false)

let autoSelect = true
let closedKey: AiFeature['key'] | null = null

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
  load()
})
onMounted(load)
</script>
