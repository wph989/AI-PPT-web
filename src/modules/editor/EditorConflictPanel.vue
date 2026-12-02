<template>
  <section
    class="editor-conflict rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] m-3 p-4 space-y-4"
    aria-label="保存冲突内容比较"
  >
    <div class="space-y-1">
      <h3 class="text-base font-semibold text-[var(--status-warning-fg)]">保存冲突，草稿已保留</h3>
      <p class="text-sm text-foreground/85">
        请比较当前服务器内容与本地草稿。采用服务器版本会放弃本地未保存修改。
      </p>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Card
        v-for="entry in comparisons"
        :key="entry.name"
        as="section"
        class="p-4 max-h-64 overflow-y-auto bg-card"
        :aria-label="entry.name"
      >
        <h4 class="text-sm font-semibold mb-2.5 text-foreground">{{ entry.name }}</h4>
        <ol class="space-y-2.5 text-sm">
          <li v-for="(page, index) in entry.pages" :key="index" class="space-y-1">
            <strong class="text-xs font-medium text-muted-foreground">第 {{ index + 1 }} 页</strong>
            <p v-for="(text, item) in page" :key="item" class="text-foreground break-words">
              {{ text }}
            </p>
          </li>
        </ol>
      </Card>
    </div>

    <Button
      variant="outline"
      size="sm"
      :disabled="busy"
      @click="ask($event.currentTarget as HTMLElement)"
    >
      采用服务器版本
    </Button>

    <Dialog
      v-if="asking"
      open
      class="discard-conflict max-w-md"
      labelledby="discard-conflict-title"
      title="放弃本地未保存修改？"
      :trigger="trigger"
      @dismiss="keep"
    >
      <p class="text-sm text-muted-foreground leading-relaxed mb-4">
        服务器内容将重新载入，本地草稿会被清除。此操作不会修改服务器文稿。
      </p>
      <div class="flex items-center justify-end gap-2.5">
        <!-- 放弃草稿需要主动选择：默认焦点落在保留上，Esc 走的也是保留。 -->
        <Button autofocus variant="outline" :disabled="busy" @click="keep"> 保留本地草稿 </Button>
        <Button variant="destructive" :disabled="busy" @click="emit('discard', conflict.local)">
          确认放弃并读取服务器
        </Button>
      </div>
    </Dialog>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import type { DocWriteElement, DocumentModel } from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import type { EditorConflict } from './save-queue'

const props = defineProps<{ conflict: EditorConflict; busy: boolean }>()
const emit = defineEmits<{ discard: [local: DocumentModel] }>()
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
        if (!page) return ['缺失页面']
        const entries = page.elements.flatMap(content).filter(Boolean)
        return entries.length ? entries : ['空白页面']
      }),
    }
  })
)

function ask(button: HTMLElement | null) {
  trigger.value = button
  asking.value = true
}
function keep() {
  asking.value = false
}
</script>
