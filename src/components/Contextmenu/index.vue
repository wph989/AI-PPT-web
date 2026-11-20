<template>
  <div 
    class="contextmenu-mask"
    @contextmenu.prevent="removeContextmenu()"
    @mousedown.left="removeContextmenu()"
  ></div>

  <div 
    class="contextmenu"
    ref="menu"
    @keydown="navigateMenu"
    :style="{
      left: style.left + 'px',
      top: style.top + 'px',
    }"
    @contextmenu.prevent
  >
    <MenuContent 
      aria-label="操作菜单"
      :menus="menus"
      :handleClickMenuItem="handleClickMenuItem" 
    />
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import type { ContextmenuItem, Axis } from './types'

import MenuContent from './MenuContent.vue'

const props = defineProps<{
  axis: Axis
  el: HTMLElement
  menus: ContextmenuItem[]
  removeContextmenu: () => void
}>()
const menu = ref<HTMLElement>()
const entries = (list: Element) => [...list.querySelectorAll<HTMLElement>(':scope > li > [role="menuitem"]')]
onMounted(() => nextTick(() => menu.value?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()))
function navigateMenu(event: KeyboardEvent) {
  const target = event.target as HTMLElement
  if (!target.matches('[role="menuitem"]')) return
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', ' ', 'Escape', 'Tab'].includes(event.key)) return
  event.preventDefault()
  event.stopPropagation()
  if (['Escape', 'Tab'].includes(event.key)) {
    props.removeContextmenu()
    return
  }
  const list = target.closest('[role="menu"]')!
  const items = entries(list)
  const index = items.indexOf(target)
  if (event.key === 'ArrowLeft') {
    list.parentElement?.closest<HTMLElement>('[role="menuitem"]')?.focus()
    return
  }
  if (['ArrowRight', 'Enter', ' '].includes(event.key)) {
    if (target.getAttribute('aria-disabled') === 'true') return
    const child = target.querySelector<HTMLElement>('[role="menuitem"]')
    if (child) child.focus()
    else if (event.key !== 'ArrowRight') target.click()
    return
  }
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
  items[next]?.focus()
}

const style = computed(() => {
  const MENU_WIDTH = 180
  const MENU_HEIGHT = 30
  const DIVIDER_HEIGHT = 11
  const PADDING = 5

  const { x, y } = props.axis
  const menuCount = props.menus.filter(menu => !(menu.divider || menu.hide)).length
  const dividerCount = props.menus.filter(menu => menu.divider).length

  const menuWidth = MENU_WIDTH
  const menuHeight = menuCount * MENU_HEIGHT + dividerCount * DIVIDER_HEIGHT + PADDING * 2

  const screenWidth = document.body.clientWidth
  const screenHeight = document.body.clientHeight

  return {
    left: screenWidth <= x + menuWidth ? x - menuWidth : x,
    top: screenHeight <= y + menuHeight ? y - menuHeight : y,
  }
})

const handleClickMenuItem = (item: ContextmenuItem) => {
  if (item.disable) return
  if (item.children && !item.handler) return
  if (item.handler) item.handler(props.el)
  props.removeContextmenu()
}
</script>

<style lang="scss">
.contextmenu-mask {
  position: fixed;
  left: 0;
  top: 0;
  width: 100vw;
  height: 100vh;
  z-index: 9998;
}
.contextmenu {
  position: fixed;
  z-index: 9999;
  user-select: none;
  [role='menuitem']:focus-visible { outline: 2px solid $themeColor; outline-offset: 2px; }
}
</style>
