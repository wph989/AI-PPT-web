<template>
  <ol ref="list" class="binding-draft">
    <li v-for="(binding, index) in bindings" :key="binding.modelId">
      <span class="binding-priority">{{ String(index + 1).padStart(2, '0') }}</span>
      <div class="binding-description">
        <strong>{{ binding.modelName }}</strong><small
          >{{ binding.providerName }} ·
          {{ binding.source === 'platform' ? '平台共享' : '当前空间' }}</small
        >
        <small>首次 1 次 + 额外重试 {{ binding.extraRetries }} 次</small>
      </div>
      <span
        class="binding-state"
        :class="binding.availability === 'available' ? 'available' : 'unavailable'"
      >
        {{ availabilityLabels[binding.availability] }}
      </span>
      <div class="binding-controls">
        <ElButton
          native-type="button"
          data-action="up"
          :disabled="index === 0"
          :aria-label="`上移 ${binding.modelName}`"
          @click="move(index, -1)"
        >
          上移</ElButton
        ><ElButton
          native-type="button"
          data-action="down"
          :disabled="index === bindings.length - 1"
          :aria-label="`下移 ${binding.modelName}`"
          @click="move(index, 1)"
        >
          下移</ElButton
        ><ElButton
          native-type="button"
          data-action="remove"
          :aria-label="`移除 ${binding.modelName}`"
          @click="remove(index)"
        >
          移除
        </ElButton>
      </div>
    </li>
  </ol>
  <p v-if="!bindings.length" ref="empty" class="muted" tabindex="-1">当前草稿没有候选模型。</p>
</template>
<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { ElButton } from 'element-plus'
import type { AiBinding } from '@aippt/protocol/types'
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
<style scoped>
.binding-draft {
  list-style: none;
  padding: 0;
  margin: 0 0 18px;
}
.binding-draft li {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 0;
  border-bottom: 1px solid #e5eaf1;
}
.binding-priority {
  font-size: 17px;
  color: var(--el-text-color-secondary);
  font-variant-numeric: tabular-nums;
}
.binding-description {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.binding-description small {
  display: block;
  margin: 6px 0;
  color: var(--el-text-color-secondary);
  font-size: 13px;
}
.binding-state {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 13px;
  white-space: nowrap;
}
.binding-state.available {
  background: #e8f5ee;
  color: var(--el-color-success);
}
.binding-state.unavailable {
  background: #fff0ed;
  color: var(--el-color-danger);
}
.binding-controls {
  display: flex;
  flex-shrink: 0;
  gap: 8px;
}
.binding-controls button {
  padding: 5px 8px;
  min-height: 32px;
  font-size: 13px;
}
</style>
