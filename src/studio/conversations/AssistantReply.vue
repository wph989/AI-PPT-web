<template>
  <div class="assistant-reply" :class="{ 'receiving-text': streaming && !parts }">
    <template v-for="(block, index) in blocks" :key="index">
      <component :is="'h' + block.level" v-if="block.kind === 'heading'"
        ><Inline :text="block.text"
      /></component>
      <ReplyCode
        v-else-if="block.kind === 'code'"
        :is-en="isEn"
        :text="block.text"
        :language="block.language"
        :streaming="streaming"
      />
      <div
        v-else-if="block.kind === 'table'"
        class="overflow-x-auto rounded-xl border border-border"
        tabindex="0"
        role="region"
        :aria-label="isEn ? 'Table' : '表格'"
      >
        <div
          v-if="!streaming"
          class="sticky left-0 flex items-center justify-end gap-1 border-b border-border px-1 py-0.5"
        >
          <CopyButton
            :title="isEn ? 'Copy table' : '复制表格'"
            :text="exportTable(block.columns, block.rows, '\t')"
            :is-en="isEn"
            show-label
          />
          <button
            v-if="openTable"
            type="button"
            class="table-action"
            :aria-label="isEn ? 'Edit table' : '编辑表格'"
            @click="editTable(block, $event)"
          >
            <Pencil class="size-3.5" aria-hidden="true" />{{ isEn ? 'Edit' : '编辑' }}
          </button>
          <button
            type="button"
            class="table-action"
            :aria-label="isEn ? 'Download table as CSV' : '下载 CSV 表格'"
            @click="downloadWorkFile(tableFile(block))"
          >
            <Download class="size-3.5" aria-hidden="true" />CSV
          </button>
        </div>
        <table>
          <thead>
            <tr>
              <th
                v-for="(cell, n) in block.columns"
                :key="n"
                scope="col"
                :style="{ textAlign: block.align[n] }"
              >
                <Inline :text="cell" />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, m) in block.rows" :key="m">
              <td v-for="(cell, n) in row" :key="n" :style="{ textAlign: block.align[n] }">
                <Inline :text="cell" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <component
        :is="block.start === undefined ? 'ul' : 'ol'"
        v-else-if="block.kind === 'list'"
        :start="block.start"
      >
        <li v-for="(item, n) in block.items" :key="n">
          <Inline v-if="item.length === 1 && item[0]?.kind === 'text'" :text="item[0].text" />
          <AssistantReply
            v-else
            :parts="item"
            :is-en="isEn"
            :streaming="streaming"
            :open-table="openTable"
          />
        </li>
      </component>
      <blockquote v-else-if="block.kind === 'quote'"><Inline :text="block.text" /></blockquote>
      <hr v-else-if="block.kind === 'rule'" />
      <p v-else><Inline :text="block.text" /></p>
    </template>
  </div>
</template>
<script setup lang="ts">
import { Download, Pencil } from '@lucide/vue'
import {
  downloadWorkFile,
  exportTable,
  type WorkFileView,
} from '@/modules/conversations/work-files'
import { computed } from 'vue'
import { inlineContent, markdownBlocks, type Block } from '@/modules/conversations/markdown'
import CopyButton from './CopyButton.vue'
import ReplyCode from './ReplyCode.vue'
const props = defineProps<{
  text?: string
  parts?: Block[]
  streaming?: boolean
  isEn: boolean
  openTable?: (view: WorkFileView) => void
}>()
const blocks = computed(() => props.parts ?? markdownBlocks(props.text ?? ''))
const Inline = (props: { text: string }) => inlineContent(props.text)
type ReplyTable = Extract<Block, { kind: 'table' }>
function tableFile(block: ReplyTable) {
  return {
    format: 'csv' as const,
    name: props.isEn ? 'Table.csv' : '表格.csv',
    content: exportTable(block.columns, block.rows, ','),
  }
}
function editTable(block: ReplyTable, event: MouseEvent) {
  // 文档预览也使用这个渲染器。只有对话正文传入编辑入口，避免在副本内再次打开副本。
  if (event.currentTarget instanceof HTMLElement)
    props.openTable?.({ file: tableFile(block), trigger: event.currentTarget, edit: true })
}
</script>
<style scoped>
.table-action {
  display: inline-flex;
  min-height: 1.75rem;
  align-items: center;
  gap: 0.25rem;
  padding-inline: 0.5rem;
  border-radius: 0.5rem;
  color: var(--muted-foreground);
  font-size: 0.75rem;
  cursor: pointer;
}
.table-action:hover {
  color: var(--foreground);
  background: var(--secondary);
}
.table-action:focus-visible {
  outline: 2px solid var(--ring);
}
.assistant-reply {
  min-width: 0;
  line-height: 1.82;
  overflow-wrap: anywhere;
}
.assistant-reply > * + * {
  margin-block-start: 0.9em;
}
.assistant-reply :is(h2, h3, h4, h5, h6) {
  font-size: 1.08em;
  font-weight: 650;
  line-height: 1.5;
  text-wrap: balance;
}
.assistant-reply h2 {
  font-size: 1.32em;
}
.assistant-reply h3 {
  font-size: 1.16em;
}
.assistant-reply > * + :is(h2, h3, h4, h5, h6) {
  margin-block-start: 1.55em;
}
.assistant-reply :is(h2, h3, h4, h5, h6) + * {
  margin-block-start: 0.45em;
}
.assistant-reply :is(p, li, blockquote) {
  white-space: pre-wrap;
}
.assistant-reply :deep(a) {
  color: var(--primary);
  text-decoration: underline;
  text-underline-offset: 0.22em;
}
.assistant-reply :deep(math) {
  font-size: 1.1em;
  max-width: 100%;
}
.assistant-reply :deep(math[display='block']) {
  margin-block: 0.5em;
  padding-block: 0.2em;
  overflow-x: auto;
}
.assistant-reply :deep(strong) {
  font-weight: 650;
}
.assistant-reply :deep(code) {
  font-family: var(--font-mono, monospace);
  font-size: 0.9em;
}
.assistant-reply :deep(:not(pre) > code) {
  padding: 0.12em 0.36em;
  background: var(--secondary);
  border-radius: 5px;
}
.assistant-reply :is(ul, ol) {
  padding-left: 1.6em;
}
.assistant-reply ul {
  list-style: disc;
}
.assistant-reply li ul {
  list-style: circle;
}
.assistant-reply li .assistant-reply > * + * {
  margin-block-start: 0.4em;
}
.assistant-reply ol {
  list-style: decimal;
}
.assistant-reply li + li {
  margin-top: 0.3em;
}
.assistant-reply table {
  width: 100%;
  font-size: 0.93em;
  text-align: left;
  line-height: 1.65;
  font-variant-numeric: tabular-nums;
}
.assistant-reply :is(td, th) {
  padding: 0.54em 0.84em;
  min-width: 7em;
  vertical-align: top;
}
.assistant-reply th {
  background: var(--secondary);
  font-weight: 600;
}
.assistant-reply td {
  border-top: 1px solid var(--border);
}
.assistant-reply blockquote {
  padding: 0.65em 1em;
  border-radius: 10px;
  background: var(--secondary);
}
.receiving-text > p:last-child::after,
.receiving-text > :is(ol, ul):last-child > li:last-child:not(:has(.assistant-reply))::after {
  content: '';
  display: inline-block;
  width: 0.47em;
  height: 0.47em;
  border-radius: 50%;
  background: currentColor;
  vertical-align: middle;
  margin-left: 0.25em;
}
</style>
