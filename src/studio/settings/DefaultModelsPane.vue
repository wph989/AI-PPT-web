<template>
  <div class="space-y-4 p-6">
    <header class="flex items-center justify-between gap-3 pr-9">
      <div>
        <h2 class="workspace-section-title">{{ isEn ? 'Default models' : '默认功能模型' }}</h2>
        <p class="mt-1 text-[13px] leading-5 text-muted-foreground">
          {{
            isEn
              ? 'Models are tried in order, using their capabilities and your request limits.'
              : '自动选择时，按顺序使用符合当前任务要求的模型。'
          }}
        </p>
      </div>
      <Button variant="outline" size="sm" :disabled="loading || !!saving" @click="refresh">
        <RefreshCw
          class="size-3.5"
          :class="loading && 'motion-safe:animate-spin'"
          aria-hidden="true"
        />
        {{ isEn ? 'Refresh' : '刷新' }}
      </Button>
    </header>
    <div
      v-if="refreshPending && hasEdits"
      role="alert"
      class="flex items-center gap-2 rounded-lg bg-secondary p-3 text-[13px]"
    >
      <span class="mr-auto">{{
        isEn ? 'Refreshing discards unsaved changes.' : '刷新会放弃本页尚未保存的修改。'
      }}</span>
      <Button size="sm" variant="ghost" @click="refreshPending = false">{{
        isEn ? 'Cancel' : '取消'
      }}</Button>
      <Button size="sm" :disabled="!!saving" @click="reload">{{
        isEn ? 'Discard and refresh' : '放弃修改并刷新'
      }}</Button>
    </div>
    <Alert v-if="error" tone="error" class="sticky top-1 z-10">{{ error }}</Alert>
    <div v-if="loading" role="status" class="space-y-3">
      <Skeleton v-for="i in 3" :key="i" class="h-28 rounded-xl" />
    </div>
    <section
      v-for="feature in features"
      :key="feature.key"
      :aria-label="feature.name"
      class="rounded-2xl border border-border p-4"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-sm font-semibold">{{ feature.name }}</h3>
        <span class="text-xs text-muted-foreground tabular-nums">
          {{
            isEn
              ? 'Up to ' +
                feature.failoverLimit +
                ' candidates · Up to ' +
                feature.maxTotalRequests +
                ' calls'
              : '最多尝试 ' +
                feature.failoverLimit +
                ' 个候选 · 每轮最多 ' +
                feature.maxTotalRequests +
                ' 次调用'
          }}
        </span>
      </div>
      <p class="my-2 text-[13px] leading-5 text-muted-foreground">
        {{
          feature.key === 'conversation'
            ? isEn
              ? 'Chat and slide editing share this list. Add a vision model to ask about images. You can choose a specific model in the composer.'
              : '通用对话与文稿编辑共用这份列表。添加标有“可读图”的模型后就能发送图片，也可在输入框中指定模型。'
            : feature.description
        }}
      </p>
      <ol v-if="drafts[feature.key]?.length" class="divide-y divide-border">
        <li
          v-for="(id, index) in drafts[feature.key]"
          :key="id"
          class="flex min-h-12 items-center gap-2 py-1"
        >
          <span class="w-5 shrink-0 text-center text-xs text-muted-foreground tabular-nums">{{
            index + 1
          }}</span>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-x-2">
              <span class="text-[13px] font-medium [overflow-wrap:anywhere]">{{
                name(feature, id)
              }}</span>
              <span v-if="vision(id)" class="text-xs text-teal-700 dark:text-teal-300">{{
                isEn ? 'Vision' : '可读图'
              }}</span>
              <span v-if="availability(feature, id)" class="text-xs text-destructive">{{
                availability(feature, id)
              }}</span>
            </div>
            <span class="block truncate text-xs text-muted-foreground">{{
              modelById.get(id)?.providerName ?? binding(feature, id)?.providerName
            }}</span>
          </div>
          <div v-if="editable(feature)" class="flex shrink-0 gap-1">
            <Button
              size="icon-sm"
              variant="ghost"
              :disabled="index === 0 || !!saving"
              :aria-label="(isEn ? 'Move up ' : '上移 ') + name(feature, id)"
              @click="move(feature.key, index, -1, $event)"
              ><ArrowUp class="size-4"
            /></Button>
            <Button
              size="icon-sm"
              variant="ghost"
              :disabled="index === drafts[feature.key]!.length - 1 || !!saving"
              :aria-label="(isEn ? 'Move down ' : '下移 ') + name(feature, id)"
              @click="move(feature.key, index, 1, $event)"
              ><ArrowDown class="size-4"
            /></Button>
            <Button
              size="icon-sm"
              variant="ghost"
              :disabled="!!saving"
              :aria-label="(isEn ? 'Remove ' : '移除 ') + name(feature, id)"
              @click="remove(feature.key, index, $event)"
              ><X class="size-4"
            /></Button>
          </div>
        </li>
      </ol>
      <p
        v-else
        class="py-1 text-[13px]"
        :class="dirty(feature) ? 'text-destructive' : 'text-muted-foreground'"
      >
        {{
          dirty(feature)
            ? isEn
              ? 'Saving will remove all models for this feature.'
              : '保存后这项功能将没有可用模型。'
            : isEn
              ? 'No model assigned.'
              : '未设置模型。'
        }}
      </p>
      <div v-if="editable(feature)" class="mt-3 flex flex-wrap items-center gap-2">
        <select
          v-if="(drafts[feature.key]?.length ?? 0) < 10"
          :aria-label="(isEn ? 'Add model to ' : '添加模型到 ') + feature.name"
          class="h-9 min-w-40 max-w-full flex-1 rounded-lg border border-border bg-card px-2 text-[13px] text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:text-muted-foreground"
          :disabled="!!saving || !choices(feature.key).length"
          @change="add(feature.key, $event)"
        >
          <option value="" selected disabled>
            {{
              choices(feature.key).length
                ? isEn
                  ? 'Add a model…'
                  : '添加模型…'
                : isEn
                  ? 'No more eligible models'
                  : '暂无其他符合要求的模型'
            }}
          </option>
          <option v-for="m in choices(feature.key)" :key="m.id" :value="m.id">
            {{ m.displayName }} · {{ m.providerName
            }}{{ vision(m.id) ? (isEn ? ' · Vision' : ' · 可读图') : '' }}
          </option>
        </select>
        <span v-else class="mr-auto text-xs text-muted-foreground">{{
          isEn ? '10 models added' : '已添加 10 个模型'
        }}</span>
        <Button
          v-if="nextCursor"
          variant="outline"
          size="sm"
          :disabled="loadingMore || !!saving"
          @click="more"
          >{{ isEn ? 'Load more' : '加载更多模型' }}</Button
        >
        <template v-if="dirty(feature)">
          <Button size="sm" variant="ghost" :disabled="!!saving" @click="reset(feature)">{{
            isEn ? 'Undo' : '还原'
          }}</Button>
          <Button size="sm" :disabled="!!saving" @click="saveOrder(feature)">{{
            saving === feature.key ? (isEn ? 'Saving…' : '保存中…') : isEn ? 'Save' : '保存'
          }}</Button>
        </template>
        <span
          v-else-if="saved === feature.key"
          role="status"
          class="flex items-center gap-1 text-[13px]"
          ><Check class="size-4" />{{ isEn ? 'Saved' : '已保存' }}</span
        >
      </div>
      <p v-else class="mt-2 text-xs text-muted-foreground">
        {{
          isEn
            ? 'Only an authorized manager can edit this list.'
            : '当前账号可查看此列表，修改请联系配置管理员。'
        }}
      </p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { ArrowDown, ArrowUp, Check, RefreshCw, X } from '@lucide/vue'
import type { AiFeature } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { availabilityLabels } from '@/modules/settings/ai-labels'
import { useModelBindings } from '@/modules/settings/use-model-bindings'

const {
  isEn,
  features,
  drafts,
  modelById,
  choices,
  editable,
  dirty,
  hasEdits,
  loading,
  loadingMore,
  nextCursor,
  saving,
  error,
  saved,
  reset,
  load,
  more,
  save,
} = useModelBindings()
const refreshPending = ref(false)
const binding = (feature: AiFeature, id: string) => feature.bindings.find((b) => b.modelId === id)
const name = (feature: AiFeature, id: string) =>
  modelById.value.get(id)?.displayName ?? binding(feature, id)?.modelName ?? id
const vision = (id: string) => modelById.value.get(id)?.capabilities.includes('image_input')
function availability(feature: AiFeature, id: string) {
  const state = binding(feature, id)?.availability ?? modelById.value.get(id)?.availability
  return state && state !== 'available' ? availabilityLabels[state] : ''
}
function add(key: AiFeature['key'], event: Event) {
  const select = event.target as HTMLSelectElement
  const ids = drafts.value[key]!
  if (ids.length < 10 && choices(key).some((model) => model.id === select.value))
    ids.push(select.value)
  select.value = ''
}
async function move(key: AiFeature['key'], index: number, step: number, event: MouseEvent) {
  const trigger = event.currentTarget as HTMLButtonElement
  const ids = drafts.value[key]!
  ids.splice(index + step, 0, ...ids.splice(index, 1))
  await nextTick()
  // 重排会让浏览器丢失焦点。移到端点时聚焦相反方向，键盘仍能继续调整同一项。
  const target = trigger.disabled ? trigger.closest('li')?.querySelector('button:enabled') : trigger
  if (target instanceof HTMLButtonElement) target.focus()
}
async function remove(key: AiFeature['key'], index: number, event: MouseEvent) {
  const section = (event.currentTarget as HTMLButtonElement).closest('section')
  const ids = drafts.value[key]!
  ids.splice(index, 1)
  await nextTick()
  const neighbour = section?.querySelectorAll('li')[Math.min(index, ids.length - 1)]
  const target =
    neighbour?.querySelector('button:enabled') ??
    section?.querySelector('select:enabled, button:enabled')
  if (target instanceof HTMLElement) target.focus()
}
function saveOrder(feature: AiFeature) {
  refreshPending.value = false
  void save(feature)
}
function reload() {
  if (saving.value) return
  refreshPending.value = false
  void load()
}
function refresh() {
  if (hasEdits.value) refreshPending.value = true
  else reload()
}
watch(hasEdits, (dirty) => {
  if (!dirty) refreshPending.value = false
})
</script>
