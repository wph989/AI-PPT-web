<template>
  <section
    class="editor-conflict rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] m-3 p-4 space-y-4"
    :aria-label="translate('editor.conflictLabel')"
  >
    <div class="space-y-1">
      <h3 class="text-base font-semibold text-[var(--status-warning-fg)]">
        {{ translate('editor.conflictTitle') }}
      </h3>
      <p class="text-sm text-foreground/85">{{ translate('editor.conflictDescription') }}</p>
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
            <strong class="text-xs font-medium text-muted-foreground">{{
              translate('editor.pageNumber', { number: index + 1 })
            }}</strong>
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
      {{ translate('editor.useServerVersion') }}
    </Button>

    <Dialog
      v-if="asking"
      open
      class="discard-conflict max-w-md"
      labelledby="discard-conflict-title"
      :title="translate('editor.discardTitle')"
      :trigger="trigger"
      @dismiss="keep"
    >
      <p class="text-sm text-muted-foreground leading-relaxed mb-4">
        {{ translate('editor.discardDescription') }}
      </p>
      <div class="flex items-center justify-end gap-2.5">
        <!-- 放弃草稿需要主动选择：默认焦点落在保留上，Esc 走的也是保留。 -->
        <Button autofocus variant="outline" :disabled="busy" @click="keep">{{
          translate('editor.keepLocalDraft')
        }}</Button>
        <Button variant="destructive" :disabled="busy" @click="emit('discard', conflict.local)">
          {{ translate('editor.confirmDiscard') }}
        </Button>
      </div>
    </Dialog>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { translate } from './messages'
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
    return element.content.series.map((series) => {
      const points = series.points.map((point) => {
        if ('categoryId' in point && 'categories' in element.content) {
          const category = element.content.categories.find(
            (item) => item.categoryId === point.categoryId
          )
          return `${category?.label ?? ''} ${point.value ?? translate('editor.noData')}`
        }
        if ('x' in point && 'y' in point)
          return translate('editor.pointXY', {
            x: point.x ?? translate('editor.noData'),
            y: point.y ?? translate('editor.noData'),
          })
        return translate('editor.noData')
      })
      return translate('editor.chartSeries', { name: series.name, points: points.join(' · ') })
    })
  if (element.kind === 'group') return element.content.children.flatMap(content)
  const geometry = element.geometry
  const description = translate('editor.geometry', {
    x: geometry.x,
    y: geometry.y,
    width: geometry.width,
    height: geometry.height,
  })
  if (element.kind === 'shape')
    return [
      ...(element.content.text ? [text(element.content.text)] : []),
      translate('editor.shape', { description }),
    ]
  if (element.kind === 'image')
    return [
      translate('editor.image', {
        alt: element.content.altText || translate('editor.imageWithoutAlt'),
        description,
      }),
    ]
  return [translate('editor.object', { description })]
}

const comparisons = computed(() =>
  [
    { name: translate('editor.serverContent'), model: props.conflict.server },
    { name: translate('editor.localDraft'), model: props.conflict.local },
  ].map(({ name, model }) => {
    const pages = new Map(model.pages.map((page) => [page.slideId, page]))
    return {
      name,
      pages: model.slideOrder.map((id) => {
        const page = pages.get(id)
        if (!page) return [translate('editor.missingPage')]
        const entries = page.elements.flatMap(content).filter(Boolean)
        return entries.length ? entries : [translate('editor.blankPage')]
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
