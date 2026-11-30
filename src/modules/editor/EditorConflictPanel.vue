<template>
  <section class="editor-conflict" aria-label="保存冲突内容比较">
    <h3>保存冲突，草稿已保留</h3>
    <p>请比较当前服务器内容与本地草稿。采用服务器版本会放弃本地未保存修改。</p>
    <div class="conflict-columns">
      <section v-for="entry in comparisons" :key="entry.name" :aria-label="entry.name">
        <h4>{{ entry.name }}</h4>
        <ol>
          <li v-for="(page, index) in entry.pages" :key="index">
            <strong>第 {{ index + 1 }} 页</strong>
            <p v-for="(text, item) in page" :key="item">{{ text }}</p>
          </li>
        </ol>
      </section>
    </div>
    <ElButton :disabled="busy" native-type="button" @click="ask($event.currentTarget)">
      采用服务器版本
    </ElButton>
    <ModalDialog
      v-if="asking"
      class="discard-conflict resource-dialog"
      labelledby="discard-conflict-title"
      :trigger="trigger"
      @dismiss="keep"
    >
      <h3 id="discard-conflict-title" tabindex="-1">放弃本地未保存修改？</h3>
      <p>服务器内容将重新载入，本地草稿会被清除。此操作不会修改服务器文稿。</p>
      <div class="row-actions">
        <!-- 放弃草稿需要主动选择：默认焦点落在保留上，Esc 走的也是保留。 -->
        <ElButton autofocus :disabled="busy" native-type="button" @click="keep">
          保留本地草稿
        </ElButton>
        <ElButton :disabled="busy" native-type="button" @click="emit('discard', conflict.local)">
          确认放弃并读取服务器
        </ElButton>
      </div>
    </ModalDialog>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { ElButton } from 'element-plus'
import type { DocWriteElement, DocumentModel } from '@aippt/protocol/types'
import ModalDialog from '../ui/ModalDialog.vue'
import type { EditorConflict } from './save-queue'

/**
 * 保存被服务器拒绝后的比较：左右并排列出服务器当前内容与本地草稿的逐页文字，由用户决定是否放弃草稿。
 * 放弃成功后冲突随之解除，这个面板连同确认窗口一起被收走。
 */
const props = defineProps<{ conflict: EditorConflict; busy: boolean }>()
const emit = defineEmits<{
  /** 用户确认放弃；local 是他比较时看到的那份草稿，之后又有改动则须重新比较。 */
  discard: [local: DocumentModel]
}>()
const asking = ref(false),
  trigger = shallowRef<HTMLElement | null>(null)

function content(element: DocWriteElement): string[] {
  const text = (value: { paragraphs: { runs: { kind: string; text?: string }[] }[] }) =>
    value.paragraphs.map((p) => p.runs.map((r) => r.text ?? '\n').join('')).join('\n')
  if (element.kind === 'text') return [text(element.content)]
  if (element.kind === 'table') return element.content.cells.map((cell) => text(cell.text))
  if (element.kind === 'chart')
    return element.content.series.map(
      (series) =>
        `${series.name}：${series.points
          .map((point) => {
            if ('categoryId' in point && 'categories' in element.content) {
              const category = element.content.categories.find(
                (item) => item.categoryId === point.categoryId
              )
              return `${category?.label ?? ''} ${point.value ?? '无数据'}`
            }
            // 散点与气泡图保留坐标和尺寸，不能把其数据误当成分类数值。
            if ('x' in point && 'y' in point)
              return `${point.x ?? '无数据'}, ${point.y ?? '无数据'}${'size' in point ? `，大小 ${point.size ?? '无数据'}` : ''}`
            return '无数据'
          })
          .join('、')}`
    )
  if (element.kind === 'group') return element.content.children.flatMap(content)
  const geometry = element.geometry
  const description = `位置 ${geometry.x}, ${geometry.y}；尺寸 ${geometry.width} × ${geometry.height}`
  if (element.kind === 'shape')
    return [...(element.content.text ? [text(element.content.text)] : []), `形状：${description}`]
  if (element.kind === 'image')
    return [`图片：${element.content.altText || '无替代文字'}；${description}`]
  return [`对象：${description}`]
}
const comparisons = computed(() =>
  [
    { name: '服务器当前内容', model: props.conflict.server },
    { name: '本地未保存草稿', model: props.conflict.local },
  ].map(({ name, model }) => {
    const pages = new Map(model.pages.map((page) => [page.slideId, page]))
    return {
      name,
      pages: model.slideOrder.map((id) => {
        const page = pages.get(id)
        return page
          ? [...page.elements.flatMap(content), ...(page.notes ? [`备注：${page.notes}`] : [])]
          : []
      }),
    }
  })
)
function ask(origin: EventTarget | null) {
  trigger.value = origin instanceof HTMLElement ? origin : null
  asking.value = true
}
function keep() {
  // 放弃正在进行时不能中途改主意：结果出来之前窗口留着。
  if (!props.busy) asking.value = false
}
</script>
<style scoped>
.editor-conflict {
  margin: 12px;
  padding: 16px;
  border: 1px solid #9b5b00;
  border-radius: 8px;
  background: #fff8ed;
  max-height: 40vh;
  overflow: auto;
  flex-shrink: 0;
}
.conflict-columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.conflict-columns p {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.discard-conflict {
  width: min(520px, calc(100vw - 96px));
  padding: 24px 28px 28px;
}
.discard-conflict .row-actions {
  margin-top: 20px;
}
</style>
