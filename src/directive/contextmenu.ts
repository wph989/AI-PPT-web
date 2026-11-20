import { type Directive, type DirectiveBinding, createVNode, render } from 'vue'
import ContextmenuComponent from '@/components/Contextmenu/index.vue'

const CTX_CONTEXTMENU_HANDLER = 'CTX_CONTEXTMENU_HANDLER'
const CTX_KEYBOARD_HANDLER = 'CTX_KEYBOARD_HANDLER'
const CTX_CLOSE = 'CTX_CONTEXTMENU_CLOSE'

interface CustomHTMLElement extends HTMLElement {
  [CTX_CONTEXTMENU_HANDLER]?: (event: MouseEvent) => void
  [CTX_KEYBOARD_HANDLER]?: (event: KeyboardEvent) => void
  [CTX_CLOSE]?: () => void
} 

const contextmenuListener = (el: CustomHTMLElement, event: MouseEvent, binding: DirectiveBinding) => {
  event.stopPropagation()
  event.preventDefault()

  const menus = binding.value(el)
  if (!menus) return

  let container: HTMLDivElement | null = null
  const mountTarget = el.closest('dialog') ?? document.body
  el[CTX_CLOSE]?.()
  const previousFocus = document.activeElement as HTMLElement | null

  // 移除右键菜单并取消相关的事件监听
  const removeContextmenu = () => {
    if (container) {
      render(null, container)
      mountTarget.removeChild(container)
      container = null
    }
    el.classList.remove('contextmenu-active')
    document.body.removeEventListener('scroll', removeContextmenu)  
    window.removeEventListener('resize', removeContextmenu)
    if (previousFocus?.isConnected) previousFocus.focus()
    delete el[CTX_CLOSE]
  }

  // 创建自定义菜单
  const options = {
    axis: { x: event.x, y: event.y },
    el,
    menus,
    removeContextmenu,
  }
  container = document.createElement('div')
  const vm = createVNode(ContextmenuComponent, options, null)
  render(vm, container)
  mountTarget.appendChild(container)
  el[CTX_CLOSE] = removeContextmenu

  // 为目标节点添加菜单激活状态的className
  el.classList.add('contextmenu-active')

  // 页面变化时移除菜单
  document.body.addEventListener('scroll', removeContextmenu)
  window.addEventListener('resize', removeContextmenu)
}

const ContextmenuDirective: Directive = {
  mounted(el: CustomHTMLElement, binding) {
    el[CTX_CONTEXTMENU_HANDLER] = (event: MouseEvent) => contextmenuListener(el, event, binding)
    el.addEventListener('contextmenu', el[CTX_CONTEXTMENU_HANDLER])
    el[CTX_KEYBOARD_HANDLER] = (event: KeyboardEvent) => {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
      event.preventDefault()
      event.stopPropagation()
      const box = el.getBoundingClientRect()
      // 派发原生事件继续经过云端门禁；键盘不能绕过只读状态或未开放的菜单范围。
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + 8, clientY: box.top + 8 }))
    }
    el.addEventListener('keydown', el[CTX_KEYBOARD_HANDLER])
  },

  unmounted(el: CustomHTMLElement) {
    el[CTX_CLOSE]?.()
    if (el && el[CTX_CONTEXTMENU_HANDLER]) {
      el.removeEventListener('contextmenu', el[CTX_CONTEXTMENU_HANDLER])
      delete el[CTX_CONTEXTMENU_HANDLER]
    }
    if (el[CTX_KEYBOARD_HANDLER]) el.removeEventListener('keydown', el[CTX_KEYBOARD_HANDLER])
    delete el[CTX_KEYBOARD_HANDLER]
  },
}

export default ContextmenuDirective
