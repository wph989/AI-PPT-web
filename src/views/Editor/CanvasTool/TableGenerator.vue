<template>
  <section
    ref="panel"
    class="table-generator"
    role="region"
    aria-label="插入表格"
    @keydown.esc.stop.prevent="emit('close')"
  >
    <div class="title">
      <strong>{{ isCustom ? '自定义表格' : `${endCell[0]} 行 × ${endCell[1]} 列` }}</strong>
      <button type="button" class="mode-button" @click="toggleMode">
        {{ isCustom ? '返回网格' : '自定义尺寸' }}
      </button>
    </div>
    <div v-if="!isCustom" class="table-grid" @keydown="navigateGrid">
      <template v-for="row in 10" :key="row">
        <button
          v-for="col in 10"
          :key="col"
          type="button"
          class="grid-cell"
          :class="{ active: row <= endCell[0] && col <= endCell[1] }"
          :aria-label="`${row} 行 ${col} 列`"
          :tabindex="row === endCell[0] && col === endCell[1] ? 0 : -1"
          @mouseenter="endCell = [row, col]"
          @focus="endCell = [row, col]"
          @click="emit('insert', { row, col })"
        />
      </template>
    </div>
    <form v-else class="custom" @submit.prevent="insertCustomTable">
      <label
        >行数<input
          ref="rowInput"
          v-model="customRow"
          type="number"
          min="1"
          max="20"
          step="1"
          required
          aria-label="表格行数"
      /></label>
      <label
        >列数<input
          v-model="customCol"
          type="number"
          min="1"
          max="20"
          step="1"
          required
          aria-label="表格列数"
      /></label>
      <p class="hint">行数和列数均为 1–20。</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="actions">
        <button type="button" @click="emit('close')">取消</button>
        <button type="submit" class="primary">插入表格</button>
      </div>
    </form>
  </section>
</template>

<script lang="ts" setup>
import { nextTick, onMounted, ref } from 'vue'

const emit = defineEmits<{
  (event: 'insert', payload: { row: number; col: number }): void
  (event: 'close'): void
}>()
const panel = ref<HTMLElement>()
const rowInput = ref<HTMLInputElement>()
const endCell = ref([1, 1])
const customRow = ref<number | string>(3)
const customCol = ref<number | string>(3)
const isCustom = ref(false)
const error = ref('')
function focusFirst() {
  if (isCustom.value) rowInput.value?.focus()
  else panel.value?.querySelector<HTMLButtonElement>('.grid-cell[tabindex="0"]')?.focus()
}
defineExpose({ focusFirst })
onMounted(() => nextTick(focusFirst))
async function toggleMode() {
  isCustom.value = !isCustom.value
  error.value = ''
  await nextTick()
  focusFirst()
}
function navigateGrid(event: KeyboardEvent) {
  const moves: Record<string, [number, number]> = {
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
  }
  if (!(event.key in moves) && !['Home', 'End'].includes(event.key)) return
  event.preventDefault()
  event.stopPropagation()
  const [row, col] = endCell.value
  const move = moves[event.key] ?? [0, 0]
  endCell.value =
    event.key === 'Home'
      ? [1, 1]
      : event.key === 'End'
        ? [10, 10]
        : [Math.min(10, Math.max(1, row + move[0])), Math.min(10, Math.max(1, col + move[1]))]
  // 网格只占一个Tab停靠点，方向键选尺寸，Enter插入，避免逐一穿过100个按钮。
  nextTick(focusFirst)
}
function insertCustomTable() {
  const row = Number(customRow.value),
    col = Number(customCol.value)
  if (![row, col].every((value) => Number.isInteger(value) && value >= 1 && value <= 20)) {
    error.value = '请输入 1–20 之间的整数。'
    return
  }
  emit('insert', { row, col })
}
</script>

<style lang="scss" scoped>
.table-generator {
  width: 280px;
  max-height: calc(100vh - 220px);
  overflow: auto;
  color: var(--ui-text, #202a36);
}
.title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  font-size: 15px;
}
.mode-button {
  border: 0;
  background: transparent;
  color: $themeColor;
  cursor: pointer;
  padding: 6px 0;
}
.table-grid {
  display: grid;
  grid-template-columns: repeat(10, minmax(0, 1fr));
  gap: 4px;
}
// 弹层挂在应用根下，网格单元格须覆盖业务按钮的最小高度，保持十列完整可见。
.grid-cell {
  aspect-ratio: 1;
  width: 100%;
  min-width: 0;
  min-height: 0;
  border-radius: 2px;
  box-sizing: border-box;
  border: 1px solid var(--el-border-color, #d4dae2);
  padding: 0;
  background: var(--ui-surface, #f6f7f9);
  cursor: pointer;
  &.active {
    background: rgba($themeColor, 0.1);
    border-color: $themeColor;
  }
}
button:focus-visible,
input:focus-visible {
  outline: 2px solid $themeColor;
  outline-offset: 1px;
}
.custom label {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 12px;
  font-size: 15px;
}
.custom input {
  flex: 1;
  min-width: 0;
  height: 36px;
  border: 1px solid var(--el-border-color, #d4dae2);
  border-radius: $borderRadius;
  padding: 0 10px;
}
.hint {
  color: var(--ui-muted, #5f6c7b);
  font-size: 13px;
  margin: 12px 0;
}
.error {
  color: #a93434;
  font-size: 13px;
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
  button {
    height: 36px;
    padding: 0 14px;
    border: 1px solid var(--el-border-color, #d4dae2);
    border-radius: $borderRadius;
    background: #fff;
    cursor: pointer;
  }
  .primary {
    color: #fff;
    background: $themeColor;
    border-color: $themeColor;
  }
}
</style>
