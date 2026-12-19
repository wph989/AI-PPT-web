<template>
  <div 
    class="shape-create-canvas"
    ref="shapeCanvasRef"
    @mousedown.left.stop="addPoint"
    @mousemove="!isMouseDown && updateMousePosition($event)"
    @contextmenu.stop.prevent="close()"
  >
    <svg overflow="visible">
			<path
        :d="path" 
        stroke="#d14424" 
        :fill="closed ? 'rgba(226, 83, 77, 0.15)' : 'none'" 
        stroke-width="2" 
      ></path>
		</svg>
  </div>
</template>

<script lang="ts" setup>
import { computed, inject, onMounted, onUnmounted, ref, useTemplateRef, nextTick } from 'vue'
import { canvasActiveKey } from '@/modules/editor/pptist-context'
import { storeToRefs } from 'pinia'
import { useKeyboardStore, useMainStore, useSlidesStore } from '@/store'
import type { CreateCustomShapeData } from '@/types/edit'
import { KEYS } from '@/configs/hotkey'
import message, { type MessageIntance } from '@/utils/message'

const emit = defineEmits<{
  (event: 'created', payload: CreateCustomShapeData): void
}>()
const mainStore = useMainStore()
const { ctrlOrShiftKeyActive } = storeToRefs(useKeyboardStore())
const { theme } = storeToRefs(useSlidesStore())

const shapeCanvasRef = useTemplateRef<HTMLElement>('shapeCanvasRef')
const isMouseDown = ref(false)
const offset = ref({
  x: 0,
  y: 0,
})
onMounted(() => {
  if (!shapeCanvasRef.value) return
  const { x, y } = shapeCanvasRef.value.getBoundingClientRect()
  offset.value = { x, y }
})

const mousePosition = ref<[number, number] | null>(null)
const points = ref<[number, number][]>([])
const closed = ref(false)
let drawingHint: MessageIntance | null = null

const getPoint = (e: MouseEvent, custom = false) => {
  let pageX = e.clientX - offset.value.x
  let pageY = e.clientY - offset.value.y

  if (custom) return { pageX, pageY }

  if (ctrlOrShiftKeyActive.value && points.value.length) {
    const [lastPointX, lastPointY] = points.value[points.value.length - 1]
    if (Math.abs(lastPointX - pageX) - Math.abs(lastPointY - pageY) > 0) {
      pageY = lastPointY
    }
    else pageX = lastPointX
  }
  return { pageX, pageY }
}

const updateMousePosition = (e: MouseEvent) => {
  if (isMouseDown.value) {
    const { pageX, pageY } = getPoint(e, true)
    appendPoint(pageX, pageY)
    mousePosition.value = null
    return
  }

  const { pageX, pageY } = getPoint(e)
  mousePosition.value = [pageX, pageY]

  if (points.value.length >= 3) {
    const [firstPointX, firstPointY] = points.value[0]
    if (Math.abs(firstPointX - pageX) < 5 && Math.abs(firstPointY - pageY) < 5) {
      closed.value = true
    }
    else closed.value = false
  }
  else closed.value = false
}

const path = computed(() => {
  let d = ''
  for (let i = 0; i < points.value.length; i++) {
    const point = points.value[i]
    if (i === 0) d += `M ${point[0]} ${point[1]} `
    else d += `L ${point[0]} ${point[1]} `
  }
  if (points.value.length && mousePosition.value) {
    d += `L ${mousePosition.value[0]} ${mousePosition.value[1]}`
  }
  return d
})

const getCreateData = (close = true) => {
  const xList = points.value.map(item => item[0])
  const yList = points.value.map(item => item[1])
  const minX = Math.min(...xList)
  const minY = Math.min(...yList)
  const maxX = Math.max(...xList)
  const maxY = Math.max(...yList)

  const formatedPoints = points.value.map(point => {
    return [point[0] - minX, point[1] - minY]
  })

  let path = ''
  for (let i = 0; i < formatedPoints.length; i++) {
    const point = formatedPoints[i]
    if (i === 0) path += `M ${point[0]} ${point[1]} `
    else path += `L ${point[0]} ${point[1]} `
  }
  if (close) path += 'Z'

  const start: [number, number] = [minX + offset.value.x, minY + offset.value.y]
  // 水平或竖直笔迹也需要有效的坐标范围；增加空白范围不改变路径端点。
  const viewBox: [number, number] = [Math.max(1, maxX - minX), Math.max(1, maxY - minY)]
  const end: [number, number] = [minX + viewBox[0] + offset.value.x, minY + viewBox[1] + offset.value.y]

  return {
    start,
    end,
    path,
    viewBox,
  }
}

const addPoint = (e: MouseEvent) => {
  const { pageX, pageY } = getPoint(e)
  isMouseDown.value = true

  if (closed.value) emit('created', getCreateData())
  else appendPoint(pageX, pageY)
  // 使用可清理监听，不覆盖原生画布或其他工具的鼠标释放处理。
  document.addEventListener('mousemove', updateMousePosition)
  document.addEventListener('mouseup', releaseMouse)
}

const appendPoint = (x: number, y: number) => {
  const last = points.value[points.value.length - 1]
  if (last && Math.hypot(x - last[0], y - last[1]) < 1) return
  // 留出闭合命令的预算，达到上限仍可按Enter保存当前笔迹。
  if (points.value.length >= 9999) return
  points.value.push([x, y])
}
const releaseMouse = () => {
  isMouseDown.value = false
  document.removeEventListener('mousemove', updateMousePosition)
  document.removeEventListener('mouseup', releaseMouse)
}

const close = () => {
  mainStore.setCreatingCustomShapeState(false)
  nextTick(() => document.querySelector<HTMLElement>('.pptist-editor .center-body.canvas')?.focus())
}

const create = () => {
  // 空笔迹、单点或重复点击没有可保存路径，继续绘制而不是生成NaN对象。
  if (points.value.length < 2) return
  emit('created', {
    ...getCreateData(false),
    fill: 'rgba(0, 0, 0, 0)',
    outline: {
      width: 2,
      color: theme.value.themeColors[0],
      style: 'solid',
    },
  })
  close()
}

const canvasActive = inject(canvasActiveKey, null)
const keydownListener = (e: KeyboardEvent) => {
  // 捕获阶段早于命令面板和输入框，隐藏画布必须保留笔迹并让出按键。
  if (canvasActive?.value === false || e.isComposing) return
  const target = e.target instanceof Element ? e.target : null
  if (target?.closest('input, textarea, select, button, a[href], [contenteditable="true"]')) return
  const dialog = target?.closest('[role="dialog"], [role="alertdialog"], dialog')
  if (dialog && !dialog.contains(shapeCanvasRef.value)) return
  const key = e.key.toUpperCase()
  if (key !== KEYS.ESC && key !== KEYS.ENTER) return
  e.preventDefault()
  e.stopImmediatePropagation()
  if (key === KEYS.ESC) close()
  if (key === KEYS.ENTER) create()
}
onMounted(() => {
  drawingHint = message.info('点击或拖动绘制，首尾闭合完成；Enter 保留开放笔迹，Esc 或右键取消。', {
    duration: 0,
  })
  // 优先消费绘制的完成/取消键，避免同一次按键触发原生编辑快捷操作。
  document.addEventListener('keydown', keydownListener, true)
  window.addEventListener('blur', releaseMouse)
})
onUnmounted(() => {
  document.removeEventListener('keydown', keydownListener, true)
  window.removeEventListener('blur', releaseMouse)
  releaseMouse()
  // 只移除当前工具的操作说明，保留同时出现的保存或网络错误。
  drawingHint?.close()
})
</script>

<style lang="scss" scoped>
.shape-create-canvas {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 2;
  cursor: crosshair;

  svg {
    width: 100%;
    height: 100%;
    overflow: visible;
  }
}
</style>
