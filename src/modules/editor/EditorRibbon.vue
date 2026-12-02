<template>
  <section
    class="editor-ribbon flex h-[42px] min-w-0 items-center gap-1.5 overflow-x-auto border-b border-border bg-card px-3.5 text-xs"
    role="toolbar"
    aria-label="画布快捷工具栏"
    :inert="disabled || undefined"
  >
    <div class="flex shrink-0 items-center gap-0.5" role="group" aria-label="撤销与重做">
      <button
        type="button"
        class="ribbon-btn inline-flex size-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-secondary hover:text-foreground transition-colors duration-[160ms] ease-[var(--ease-apple)] disabled:text-[#AEAEB2] disabled:pointer-events-none cursor-pointer"
        aria-label="撤销"
        title="撤销（Ctrl + Z）"
        :disabled="!canUndo"
        @click="undo"
      >
        <Undo2 class="size-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="ribbon-btn inline-flex size-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-secondary hover:text-foreground transition-colors duration-[160ms] ease-[var(--ease-apple)] disabled:text-[#AEAEB2] disabled:pointer-events-none cursor-pointer"
        aria-label="重做"
        title="重做（Ctrl + Y）"
        :disabled="!canRedo"
        @click="redo"
      >
        <Redo2 class="size-3.5" aria-hidden="true" />
      </button>
    </div>

    <Separator orientation="vertical" class="h-4 mx-1" />

    <div class="flex shrink-0 items-center gap-1" role="group" aria-label="插入元素">
      <div id="editor-ribbon-tools" class="ribbon-native" />
    </div>

    <Separator orientation="vertical" class="h-4 mx-1" />

    <div class="flex shrink-0 items-center gap-1" role="group" aria-label="样式与排列">
      <Popover v-model:open="textMenuOpen" class="w-[540px] max-w-[90vw] p-3">
        <template #trigger>
          <button
            type="button"
            :disabled="!textSelected"
            :class="
              cn(
                'inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium whitespace-nowrap transition-colors duration-[160ms] ease-[var(--ease-apple)] cursor-pointer disabled:text-[#AEAEB2] disabled:pointer-events-none',
                textSelected && textMenuOpen
                  ? 'bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)] ring-1 ring-[var(--status-brand-border)]'
                  : 'text-[var(--text-secondary)] hover:bg-secondary hover:text-foreground'
              )
            "
            :title="
              textSelected ? '调整选中文字的字体、字号、加粗与颜色' : '选中文本后可调整文字样式'
            "
          >
            <Type class="size-3.5" aria-hidden="true" />
            <span>文字样式</span>
            <ChevronDown class="size-3 text-muted-foreground" aria-hidden="true" />
          </button>
        </template>
        <div class="text-style-popover">
          <RichTextBase />
        </div>
      </Popover>

      <Popover v-model:open="arrangeOpen" class="w-64 p-3">
        <template #trigger>
          <button
            type="button"
            title="组合、层级排序与锁定"
            aria-label="排列"
            :class="
              cn(
                'inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium whitespace-nowrap transition-colors duration-[160ms] ease-[var(--ease-apple)] cursor-pointer',
                arrangeOpen
                  ? 'bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)] ring-1 ring-[var(--status-brand-border)]'
                  : 'text-[var(--text-secondary)] hover:bg-secondary hover:text-foreground'
              )
            "
          >
            <Layers class="size-3.5" aria-hidden="true" />
            <span>排列</span>
            <ChevronDown class="size-3 text-muted-foreground" aria-hidden="true" />
          </button>
        </template>
        <div class="space-y-2.5" role="group" aria-label="对象排列操作">
          <p class="text-xs text-muted-foreground">
            {{
              activeElementList.length > 1
                ? `已选中 ${activeElementList.length} 个对象`
                : handleElement
                  ? '调整层级或锁定当前对象'
                  : '请先在画布选中一个对象'
            }}
          </p>
          <div class="grid grid-cols-2 gap-1.5">
            <Button
              variant="outline"
              size="sm"
              class="justify-start"
              :disabled="!canCombine"
              @click="combine"
            >
              组合
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="justify-start"
              :disabled="!canUncombine"
              @click="uncombine"
            >
              取消组合
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="justify-start"
              :disabled="!canRaise"
              @click="arrange(ElementOrderCommands.UP)"
            >
              上移一层
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="justify-start"
              :disabled="!canLower"
              @click="arrange(ElementOrderCommands.DOWN)"
            >
              下移一层
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="justify-start"
              :disabled="!canRaise"
              @click="arrange(ElementOrderCommands.TOP)"
            >
              置于顶层
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="justify-start"
              :disabled="!canLower"
              @click="arrange(ElementOrderCommands.BOTTOM)"
            >
              置于底层
            </Button>
          </div>
          <Button
            variant="outline"
            size="sm"
            class="w-full justify-start"
            :disabled="!activeElementList.length"
            title="锁定选中对象（Ctrl + L）"
            @click="lockSelected"
          >
            <Lock class="size-3.5" aria-hidden="true" />
            锁定选中对象
          </Button>
        </div>
      </Popover>

      <DropdownMenuRoot :modal="false">
        <DropdownMenuTrigger as-child>
          <button
            type="button"
            class="ribbon-unlock-trigger inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium whitespace-nowrap text-[var(--text-secondary)] hover:bg-secondary hover:text-foreground transition-colors duration-[160ms] ease-[var(--ease-apple)] disabled:text-[#AEAEB2] disabled:pointer-events-none cursor-pointer"
            :disabled="!lockedElements.length"
            title="选择本页已锁定的对象以解锁"
          >
            <Unlock class="size-3.5" aria-hidden="true" />
            <span>解锁对象</span>
            <ChevronDown class="size-3 text-muted-foreground" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent
            align="start"
            :side-offset="6"
            class="unlock-object-menu z-[65] max-h-72 min-w-56 overflow-y-auto rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-[0_4px_20px_rgba(0,0,0,0.08),0_1px_3px_rgba(0,0,0,0.04)]"
          >
            <DropdownMenuItem
              v-for="element in lockedElements"
              :key="element.id"
              :disabled="brandProtection?.has(element.id)"
              :title="objectLabel(element)"
              class="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-sm outline-none data-[highlighted]:bg-accent data-[disabled]:text-muted-foreground"
              @select="unlock(element.id)"
            >
              <span class="truncate">{{ objectLabel(element) }}</span>
              <Badge v-if="brandProtection?.has(element.id)" tone="brand" effect="soft">
                品牌保护
              </Badge>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </div>

    <div class="ml-auto flex shrink-0 items-center gap-2.5">
      <span
        class="hidden lg:inline-block rounded-md bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums"
      >
        {{ selection }}
      </span>
      <button
        type="button"
        class="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium whitespace-nowrap text-[var(--text-secondary)] hover:bg-secondary hover:text-foreground transition-colors duration-[160ms] ease-[var(--ease-apple)] cursor-pointer"
        title="在右侧打开对象属性详情"
        @click="$emit('panel', '对象')"
      >
        <SlidersHorizontal class="size-3.5" aria-hidden="true" />
        <span>对象属性</span>
      </button>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, inject, nextTick, provide, ref } from 'vue'
import { storeToRefs } from 'pinia'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import {
  ChevronDown,
  Layers,
  Lock,
  Redo2,
  SlidersHorizontal,
  Type,
  Undo2,
  Unlock,
} from '@lucide/vue'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTElement } from '@/types/slides'
import { ElementOrderCommands } from '@/types/edit'
import { ELEMENT_TYPE_ZH } from '@/configs/element'
import { htmlToText } from '@/utils/common'
import useLockElement from '@/hooks/useLockElement'
import useCombineElement from '@/hooks/useCombineElement'
import useOrderElement from '@/hooks/useOrderElement'
import RichTextBase from '@/views/Editor/Toolbar/common/RichTextBase.vue'
import { usePptistDirectives } from '@/directive'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Popover from '@/components/ui/Popover.vue'
import Separator from '@/components/ui/Separator.vue'
import { cn } from '@/lib/utils'
import { cloudEditorKey, cloudHistoryKey, cloudBrandProtectionKey } from './pptist-context'

defineProps<{ disabled: boolean }>()
defineEmits<{ panel: [name: '对象'] }>()

usePptistDirectives()
provide(cloudEditorKey, true)

const textMenuOpen = ref(false)
const arrangeOpen = ref(false)

const { handleElement, activeElementList, activeGroupElementId } = storeToRefs(useMainStore())
const { currentSlide } = storeToRefs(useSlidesStore())
const brandProtection = inject(cloudBrandProtectionKey, null)
const { lockElement, unlockElement } = useLockElement()
const { canCombine, canUncombine, combineElements, uncombineElements } = useCombineElement()
const { orderElement } = useOrderElement()

const lockedElements = computed(() =>
  [...(currentSlide.value?.elements ?? [])].reverse().filter((element) => element.lock)
)
const selectedIndex = computed(
  () =>
    currentSlide.value?.elements.findIndex((element) => element.id === handleElement.value?.id) ??
    -1
)
const canRaise = computed(
  () =>
    selectedIndex.value >= 0 &&
    !handleElement.value?.lock &&
    selectedIndex.value < currentSlide.value.elements.length - 1
)
const canLower = computed(() => selectedIndex.value > 0 && !handleElement.value?.lock)

function objectLabel(element: PPTElement) {
  const text =
    element.type === 'text'
      ? htmlToText(element.content)
      : element.type === 'shape' && element.text
        ? htmlToText(element.text.content)
        : element.name
  return (
    text?.trim() ||
    `${ELEMENT_TYPE_ZH[element.type]} ${currentSlide.value.elements.findIndex((entry) => entry.id === element.id) + 1}`
  )
}
function focusCanvas() {
  void nextTick(() => document.querySelector<HTMLElement>('.cloud-pptist .canvas')?.focus())
}
function arrange(command: ElementOrderCommands) {
  if (!handleElement.value || handleElement.value.lock) return
  orderElement(handleElement.value, command)
}
function combine() {
  combineElements()
  arrangeOpen.value = false
  focusCanvas()
}
function uncombine() {
  uncombineElements()
  arrangeOpen.value = false
  focusCanvas()
}
function lockSelected() {
  lockElement()
  arrangeOpen.value = false
  focusCanvas()
}
function unlock(id: string) {
  const element = currentSlide.value.elements.find((entry) => entry.id === id)
  if (!element || brandProtection?.value.has(id)) return
  unlockElement(element)
  focusCanvas()
}

const { canUndo, canRedo, undo, redo } = inject(cloudHistoryKey)!
const textSelected = computed(
  () =>
    !!handleElement.value &&
    ['text', 'shape'].includes(handleElement.value.type) &&
    !handleElement.value.lock
)
const selection = computed(() => {
  if (!activeElementList.value.length) return '未选中对象'
  if (activeElementList.value.length > 1 && !activeGroupElementId.value)
    return `已选中 ${activeElementList.value.length} 项`
  return `已选中：${ELEMENT_TYPE_ZH[handleElement.value?.type ?? ''] ?? '对象'}`
})
</script>
<style scoped>
.ribbon-native {
  display: flex;
  align-items: center;
}
.ribbon-native :deep(.canvas-tool) {
  position: static;
  display: flex;
  align-items: center;
  height: auto;
  padding: 0;
  background: transparent;
  border: 0;
}
.ribbon-native :deep(.left-handler),
.ribbon-native :deep(.right-handler) {
  display: none;
}
.ribbon-native :deep(.add-element-handler) {
  position: static;
  top: auto;
  left: auto;
  transform: none;
  display: flex;
  align-items: center;
}
.ribbon-native :deep(.handler-item) {
  height: 28px;
  min-width: 28px;
  padding: 0 7px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--text-secondary);
  transition:
    background-color 160ms var(--ease-apple),
    color 160ms var(--ease-apple);
}
.ribbon-native :deep(.handler-item:hover) {
  background: var(--secondary);
  color: var(--foreground);
}
.text-style-popover :deep(.rich-text-base) {
  padding: 2px;
}
</style>
