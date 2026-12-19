<template>
  <section
    ref="toolbarEl"
    class="editor-ribbon flex h-10 min-w-0 shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border bg-card px-3 text-control"
    role="toolbar"
    :aria-label="translate('editor.ribbon')"
    :inert="disabled || undefined"
    @keydown="onToolbarKeydown"
    @focusin="onToolbarFocusIn"
  >
    <div
      class="flex shrink-0 items-center gap-0.5"
      role="group"
      :aria-label="translate('editor.undoRedo')"
    >
      <button
        type="button"
        class="ribbon-btn inline-flex size-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-secondary hover:text-foreground transition-colors duration-[160ms] ease-[var(--ease-apple)] disabled:text-[var(--disabled-text)] disabled:pointer-events-none cursor-pointer"
        :aria-label="translate('editor.undo')"
        :title="`${translate('editor.undo')} (Ctrl + Z)`"
        :disabled="!canUndo"
        @click="undo"
      >
        <Undo2 class="size-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="ribbon-btn inline-flex size-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-secondary hover:text-foreground transition-colors duration-[160ms] ease-[var(--ease-apple)] disabled:text-[var(--disabled-text)] disabled:pointer-events-none cursor-pointer"
        :aria-label="translate('editor.redo')"
        :title="`${translate('editor.redo')} (Ctrl + Y)`"
        :disabled="!canRedo"
        @click="redo"
      >
        <Redo2 class="size-3.5" aria-hidden="true" />
      </button>
    </div>

    <Separator orientation="vertical" class="h-4 mx-1" />

    <div
      class="flex shrink-0 items-center gap-1"
      role="group"
      :aria-label="translate('editor.insertGroup')"
    >
      <div id="editor-ribbon-tools" class="ribbon-native" />
    </div>

    <Separator orientation="vertical" class="h-4 mx-1" />

    <div
      class="flex shrink-0 items-center gap-1"
      role="group"
      :aria-label="translate('editor.styleArrange')"
    >
      <Popover v-model:open="textMenuOpen" class="w-[540px] max-w-[90vw] p-3">
        <template #trigger>
          <button
            type="button"
            :disabled="!textSelected"
            :class="
              cn(
                'inline-flex h-7 items-center gap-1 rounded-md px-2 text-control font-medium whitespace-nowrap transition-colors duration-[160ms] ease-[var(--ease-apple)] cursor-pointer disabled:text-[var(--disabled-text)] disabled:pointer-events-none',
                textSelected && textMenuOpen
                  ? 'bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)] ring-1 ring-[var(--status-brand-border)]'
                  : 'text-[var(--text-secondary)] hover:bg-secondary hover:text-foreground'
              )
            "
            :title="
              textSelected
                ? translate('editor.textStyleHint')
                : translate('editor.textStyleSelectHint')
            "
          >
            <Type class="size-3.5" aria-hidden="true" />
            <span>{{ translate('editor.textStyle') }}</span>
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
            :title="translate('editor.objectArrange')"
            :aria-label="translate('editor.arrange')"
            :class="
              cn(
                'inline-flex h-7 items-center gap-1 rounded-md px-2 text-control font-medium whitespace-nowrap transition-colors duration-[160ms] ease-[var(--ease-apple)] cursor-pointer',
                arrangeOpen
                  ? 'bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)] ring-1 ring-[var(--status-brand-border)]'
                  : 'text-[var(--text-secondary)] hover:bg-secondary hover:text-foreground'
              )
            "
          >
            <Layers class="size-3.5" aria-hidden="true" />
            <span>{{ translate('editor.arrange') }}</span>
            <ChevronDown class="size-3 text-muted-foreground" aria-hidden="true" />
          </button>
        </template>
        <div class="space-y-2.5" role="group" :aria-label="translate('editor.objectArrange')">
          <p class="text-control text-muted-foreground">
            {{
              activeElementList.length > 1
                ? translate('editor.selectedObjects', { count: activeElementList.length })
                : handleElement
                  ? translate('editor.arrangeSelected')
                  : translate('editor.selectObjectFirst')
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
              {{ translate('editor.combine') }}
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="justify-start"
              :disabled="!canUncombine"
              @click="uncombine"
            >
              {{ translate('editor.ungroup') }}
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="justify-start"
              :disabled="!canRaise"
              @click="arrange(ElementOrderCommands.UP)"
            >
              {{ translate('editor.moveUp') }}
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="justify-start"
              :disabled="!canLower"
              @click="arrange(ElementOrderCommands.DOWN)"
            >
              {{ translate('editor.moveDown') }}
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="justify-start"
              :disabled="!canRaise"
              @click="arrange(ElementOrderCommands.TOP)"
            >
              {{ translate('editor.bringToFront') }}
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="justify-start"
              :disabled="!canLower"
              @click="arrange(ElementOrderCommands.BOTTOM)"
            >
              {{ translate('editor.sendToBack') }}
            </Button>
          </div>
          <Button
            variant="outline"
            size="sm"
            class="w-full justify-start"
            :disabled="!activeElementList.length"
            :title="`${translate('editor.lockSelected')} (Ctrl + L)`"
            @click="lockSelected"
          >
            <Lock class="size-3.5" aria-hidden="true" />
            {{ translate('editor.lockSelected') }}
          </Button>
        </div>
      </Popover>

      <DropdownMenuRoot :modal="false">
        <DropdownMenuTrigger as-child>
          <button
            type="button"
            class="ribbon-unlock-trigger inline-flex h-7 items-center gap-1 rounded-md px-2 text-control font-medium whitespace-nowrap text-[var(--text-secondary)] hover:bg-secondary hover:text-foreground transition-colors duration-[160ms] ease-[var(--ease-apple)] disabled:text-[var(--disabled-text)] disabled:pointer-events-none cursor-pointer"
            :disabled="!lockedElements.length"
            :title="translate('editor.unlockHint')"
          >
            <Unlock class="size-3.5" aria-hidden="true" />
            <span>{{ translate('editor.unlockObjects') }}</span>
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
                {{ translate('editor.brandProtected') }}
              </Badge>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </div>

    <div class="ml-auto flex shrink-0 items-center gap-2">
      <span
        class="hidden xl:inline-block rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums"
      >
        {{ selection }}
      </span>
      <button
        type="button"
        :aria-pressed="!!inspectorOpen"
        :class="
          cn(
            'inline-flex h-7 items-center gap-1 rounded-md px-2 text-control font-medium whitespace-nowrap transition-colors duration-[160ms] ease-[var(--ease-apple)] cursor-pointer',
            inspectorOpen
              ? 'bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)] ring-1 ring-[var(--status-brand-border)]'
              : 'text-[var(--text-secondary)] hover:bg-secondary hover:text-foreground'
          )
        "
        :title="translate('editor.openObjectDetails')"
        @click="$emit('toggleInspector')"
      >
        <SlidersHorizontal class="size-3.5" aria-hidden="true" />
        <span>{{ translate('editor.objectProperties') }}</span>
      </button>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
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
import { translate } from './messages'

defineProps<{ disabled: boolean; inspectorOpen?: boolean }>()
defineEmits<{ toggleInspector: [] }>()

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
  (currentSlide.value?.elements ?? []).toReversed().filter((element) => element.lock)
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
    `${translate(`editor.elementType.${element.type}` as Parameters<typeof translate>[0])} ${currentSlide.value.elements.findIndex((entry) => entry.id === element.id) + 1}`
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
const toolbarEl = ref<HTMLElement | null>(null)
const activeControl = ref<HTMLElement | null>(null)
let toolbarObserver: MutationObserver | undefined

function enabledToolbarControls() {
  return Array.from(
    toolbarEl.value?.querySelectorAll<HTMLElement>('button, [role="button"]') ?? []
  ).filter(
    (control) =>
      !control.matches(':disabled, [aria-disabled="true"]') &&
      !control.closest('[inert]') &&
      control.checkVisibility()
  )
}

function syncToolbarTabindex(preferred?: HTMLElement | null) {
  // 原生工具仍挂载着隐藏的撤销/缩放区，方向键只能遍历实际可操作的控件。
  const controls = enabledToolbarControls()
  if (!controls.length) return
  const target =
    (preferred && controls.includes(preferred) ? preferred : null) ??
    (activeControl.value && controls.includes(activeControl.value) ? activeControl.value : null) ??
    controls[0]
  activeControl.value = target
  for (const control of controls) {
    control.tabIndex = control === target ? 0 : -1
  }
}

function onToolbarFocusIn(event: FocusEvent) {
  if (event.target instanceof HTMLElement && event.target.matches('button, [role="button"]')) {
    syncToolbarTabindex(event.target)
  }
}

function onToolbarKeydown(event: KeyboardEvent) {
  const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
  if (!keys.includes(event.key)) return
  if (!(event.target instanceof HTMLElement)) return
  const controls = enabledToolbarControls()
  const index = controls.indexOf(event.target)
  if (index < 0) return
  event.preventDefault()
  event.stopPropagation()
  const nextIndex =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? controls.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : -1) + controls.length) % controls.length
  const next = controls[nextIndex]
  syncToolbarTabindex(next)
  next?.focus()
}

watch(
  [canUndo, canRedo, () => handleElement.value?.id],
  () => void nextTick(() => syncToolbarTabindex())
)
onMounted(() => {
  syncToolbarTabindex()
  if (toolbarEl.value) {
    toolbarObserver = new MutationObserver(() => syncToolbarTabindex())
    toolbarObserver.observe(toolbarEl.value, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'aria-disabled', 'inert', 'hidden'],
    })
  }
})
onBeforeUnmount(() => toolbarObserver?.disconnect())
const textSelected = computed(
  () =>
    !!handleElement.value &&
    ['text', 'shape'].includes(handleElement.value.type) &&
    !handleElement.value.lock
)
const selection = computed(() => {
  if (!activeElementList.value.length) return translate('editor.noSelection')
  if (activeElementList.value.length > 1 && !activeGroupElementId.value)
    return translate('editor.selectedItems', { count: activeElementList.value.length })
  const type = handleElement.value?.type
  const typeLabel = type
    ? translate(`editor.elementType.${type}` as Parameters<typeof translate>[0])
    : translate('editor.objectProperties')
  return translate('editor.selectedType', { type: typeLabel })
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
