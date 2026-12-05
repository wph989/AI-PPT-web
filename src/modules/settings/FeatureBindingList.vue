<template>
  <ol ref="list" class="binding-draft mb-4 divide-y divide-border p-0 list-none">
    <li
      v-for="(binding, index) in bindings"
      :key="binding.modelId"
      class="flex flex-wrap items-center gap-3.5 py-4"
    >
      <span class="min-w-7 text-base font-medium tabular-nums text-muted-foreground">
        {{ String(index + 1).padStart(2, '0') }}
      </span>
      <div class="min-w-0 flex-1 space-y-1 break-words">
        <strong class="block text-sm font-semibold text-foreground">{{ binding.modelName }}</strong>
        <p class="text-xs text-muted-foreground">
          {{ binding.providerName }} ·
          {{ binding.source === 'platform' ? translate('平台共享') : translate('当前空间') }}
        </p>
        <p class="text-xs text-muted-foreground">
          {{ translate('首次 1 次 + 额外重试') }} {{ binding.extraRetries }} {{ translate('次') }}
        </p>
      </div>
      <Badge
        :class="[
          'binding-state shrink-0 whitespace-nowrap',
          binding.availability === 'available' ? 'available' : 'unavailable',
        ]"
        :tone="binding.availability === 'available' ? 'success' : 'danger'"
      >
        {{ availabilityLabels[binding.availability] }}
      </Badge>
      <div class="flex shrink-0 items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          type="button"
          data-action="up"
          :disabled="index === 0"
          :aria-label="translate('上移 {value1}', { value1: binding.modelName })"
          @click="move(index, -1)"
        >
          {{ translate('上移') }}
        </Button>
        <Button
          variant="outline"
          size="sm"
          type="button"
          data-action="down"
          :disabled="index === bindings.length - 1"
          :aria-label="translate('下移 {value1}', { value1: binding.modelName })"
          @click="move(index, 1)"
        >
          {{ translate('下移') }}
        </Button>
        <Button
          variant="outline"
          size="sm"
          type="button"
          data-action="remove"
          :aria-label="translate('移除 {value1}', { value1: binding.modelName })"
          @click="remove(index)"
        >
          {{ translate('移除') }}
        </Button>
      </div>
    </li>
  </ol>
  <p
    v-if="!bindings.length"
    ref="empty"
    class="rounded-lg border border-dashed border-border px-4 py-4 text-center text-[13px] text-muted-foreground focus:outline-none"
    tabindex="-1"
  >
    {{ translate('当前草稿没有候选模型。') }}
  </p>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { nextTick, ref } from 'vue'
import type { AiBinding } from '@aippt/protocol/types'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import { availabilityLabels } from './ai-labels'

/** 候选模型的顺序草稿：从上到下就是优先级。所在的 fieldset 置灰时，这里的按钮跟着不可用。 */
const bindings = defineModel<AiBinding[]>({ required: true })
const list = ref<HTMLOListElement>(),
  empty = ref<HTMLElement>()

// 行换了位置、按钮到了边上置灰、行被移除，键盘焦点都会落空：
// 把它放回这一行（或顶替它的那一行）还能用的按钮上；一行不剩时交给“没有候选”的说明。
async function focusControl(index: number, actions: string[]) {
  await nextTick()
  const row = list.value?.children[index]
  for (const action of actions) {
    const button = row?.querySelector<HTMLButtonElement>(`button[data-action="${action}"]:enabled`)
    if (button) {
      button.focus()
      return
    }
  }
  empty.value?.focus()
}
function move(index: number, direction: -1 | 1) {
  const next = [...bindings.value],
    target = index + direction
  ;[next[index], next[target]] = [next[target], next[index]]
  bindings.value = next
  void focusControl(target, direction < 0 ? ['up', 'down'] : ['down', 'up'])
}
function remove(index: number) {
  const next = bindings.value.filter((_, position) => position !== index)
  bindings.value = next
  void focusControl(Math.min(index, next.length - 1), ['remove'])
}
</script>
