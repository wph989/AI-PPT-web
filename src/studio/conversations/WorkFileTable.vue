<template>
  <div
    ref="scroll"
    tabindex="0"
    role="region"
    :aria-label="
      editing ? (isEn ? 'Edit spreadsheet' : '编辑表格') : isEn ? 'Spreadsheet preview' : '表格预览'
    "
    class="min-h-0 overflow-auto rounded-xl border border-border"
  >
    <table class="w-full border-separate border-spacing-0 text-left text-sm tabular-nums">
      <thead class="sticky top-0 z-10 bg-secondary">
        <tr>
          <th
            v-if="editing"
            scope="col"
            class="w-12 px-2 text-center font-normal text-muted-foreground"
          >
            <span class="sr-only">{{ isEn ? 'Row' : '行号' }}</span>
            <span aria-hidden="true">#</span>
          </th>
          <th
            v-for="(cell, col) in rows[0]"
            :key="col"
            scope="col"
            class="min-w-24 border-b border-border font-medium"
            :class="editing ? 'border-l p-1' : 'px-3 py-2'"
          >
            <textarea
              v-if="editing"
              v-model="rows[0]![col]"
              :autofocus="col === 0"
              :aria-label="isEn ? 'Column ' + (col + 1) + ' header' : '第 ' + (col + 1) + ' 列标题'"
              class="cell"
              :disabled="busy"
              rows="1"
            />
            <span v-else>{{ cell }}</span>
          </th>
          <th v-if="editing" scope="col" class="w-10">
            <span class="sr-only">{{ isEn ? 'Actions' : '操作' }}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(row, index) in rows.slice(1)"
          :key="index"
          class="group [&:not(:last-child)>td]:border-b hover:bg-secondary/50"
        >
          <th
            v-if="editing"
            scope="row"
            class="px-2 text-center text-xs font-normal text-muted-foreground"
          >
            {{ index + 1 }}
          </th>
          <td
            v-for="(cell, col) in row"
            :key="col"
            class="whitespace-pre-wrap border-border align-top"
            :class="editing ? 'border-l p-1' : 'px-3 py-2'"
          >
            <textarea
              v-if="editing"
              v-model="row[col]"
              :aria-label="
                (isEn ? 'Row ' + (index + 1) : '第 ' + (index + 1) + ' 行') +
                ' · ' +
                (rows[0]![col] || col + 1)
              "
              :disabled="busy"
              rows="1"
              class="cell"
            />
            <span v-else>{{ cell }}</span>
          </td>
          <td v-if="editing" class="border-l border-border px-1 text-center align-middle">
            <Button
              size="icon-sm"
              variant="ghost"
              :aria-label="isEn ? 'Remove row ' + (index + 1) : '删除第 ' + (index + 1) + ' 行'"
              :disabled="busy || rows.length <= 2"
              @click="remove(index + 1)"
              ><Trash2 class="size-3.5"
            /></Button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <div v-if="editing" class="mt-2 flex items-center gap-2">
    <Button size="sm" variant="ghost" :disabled="busy" @click="add">
      <Plus class="size-4" /> {{ isEn ? 'Add row' : '添加一行' }}
    </Button>
    <Button v-if="removed" variant="ghost" size="sm" :disabled="busy" @click="restore">
      <Undo2 class="size-4" /> {{ isEn ? 'Undo row deletion' : '撤销删行' }}
    </Button>
  </div>
</template>
<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { Plus, Trash2, Undo2 } from '@lucide/vue'
import Button from '@/components/ui/Button.vue'

defineProps<{ isEn: boolean; editing: boolean; busy: boolean }>()
const rows = defineModel<string[][]>({ required: true })
const scroll = ref<HTMLElement>()
const removed = ref<{ index: number; row: string[] }>()
async function focusRow(index: number) {
  await nextTick()
  scroll.value
    ?.querySelector<HTMLTextAreaElement>('tbody tr:nth-child(' + index + ') textarea')
    ?.focus()
}
function add() {
  rows.value.push(rows.value[0]!.map(() => ''))
  void focusRow(rows.value.length - 1)
}
function remove(index: number) {
  removed.value = { index, row: rows.value.splice(index, 1)[0]! }
  void focusRow(Math.min(index, rows.value.length - 1))
}
function restore() {
  if (!removed.value) return
  rows.value.splice(removed.value.index, 0, removed.value.row)
  void focusRow(removed.value.index)
  removed.value = undefined
}
</script>
<style scoped>
.cell {
  display: block;
  width: 100%;
  min-width: 9rem;
  min-height: 2rem;
  max-height: 9rem;
  field-sizing: content;
  padding: 6px 8px;
  resize: none;
  border-radius: 6px;
  line-height: 1.45;
}
.cell:hover {
  background: var(--secondary);
}
.cell:focus {
  outline: 2px solid var(--ring);
  background: var(--card);
}
</style>
