<template>
  <div class="chart-data-editor" ref="editorRef" @keydown="moveNextRow($event)">
    <div class="editor-content">
      <div class="handler">
        <div class="col-header">
          <div class="col-header-item"
            v-for="colIndex in gridColumns"
            :key="colIndex"
          >
            <div class="col-key">{{ columnName(colIndex - 1) }}</div>
          </div>
        </div>
        <div class="row-header">
          <div class="row-header-item"
            v-for="rowIndex in gridRows"
            :key="rowIndex"
          >
            <div class="row-key">{{ rowIndex }}</div>
          </div>
        </div>
        <div class="all-header">
          <svg class="triangle" width="8" height="8" viewBox="0 0 8 8" xmlns="http://www.w3.org/2000/svg">
            <path d="M8,0 L8,8 L0,8 L8,0" fill="#ccc" />
          </svg>
        </div>
      </div>
      <div class="range-box">
        <div
          class="temp-range"
          :style="{
            width: tempRangeSize.width + 'px',
            height: tempRangeSize.height + 'px',
          }"
        ></div>
        <div
          :class="['range-line', line.type]"
          v-for="line in rangeLines"
          :key="line.type"
          :style="line.style"
        ></div>
        <div
          class="resizable"
          title="拖动调整数据范围，也可使用下方项目数和数据列数"
          :style="resizablePointStyle"
          @mousedown.stop="changeSelectRange($event)"
        ></div>
      </div>
      <table>
        <tbody>
          <tr v-for="rowIndex in gridRows" :key="rowIndex">
            <td
              v-for="colIndex in gridColumns"
              :key="colIndex"
              :class="{ 'head': (colIndex === 1 && rowIndex <= selectedRange[1]) || (rowIndex === 1 && colIndex <= selectedRange[0]) }"
            >
              <input
                :class="['item', { 'selected': rowIndex <= selectedRange[1] && colIndex <= selectedRange[0] }]"
                :id="`cell-${rowIndex - 1}-${colIndex - 1}`"
                v-if="!(rowIndex === 1 && colIndex === 1)"
                :aria-label="rowIndex === 1 ? `系列名称 ${colIndex - 1}` : colIndex === 1 ? `项目名称 ${rowIndex - 1}` : `第${rowIndex - 1}行第${colIndex - 1}列数值`"
                autocomplete="off"
                @focus="focusCell = [rowIndex - 1, colIndex - 1]"
                @paste="$event => handlePaste($event, rowIndex - 1, colIndex - 1)"
              >
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="data-range-controls">
      <label>项目数 <input aria-label="图表项目数" type="number" min="1" :max="gridRows - 1" :value="selectedRange[1] - 1" @change="updateRange($event, 1)" /></label>
      <label>数据列数 <input aria-label="图表数据列数" type="number" min="1" :max="gridColumns - 1" :value="selectedRange[0] - 1" @change="updateRange($event, 0)" /></label>
    </div>
    <p class="data-hint">拖动右下角或填写数量调整数据范围。缩小范围会删除末尾数据；粘贴表格自动扩展范围。</p>
    <p v-if="chartType === 'scatter'" class="data-hint">第一数值列是共享 X 值，后续各列为 Y 系列。</p>
    <p v-if="chartType === 'pie' || chartType === 'ring'" class="data-hint">饼图和环形图使用一个非负系列，至少有一个正值。</p>
    <p v-if="dataError" role="alert">{{ dataError }}</p>
    <div class="btns">
      <div class="left">
        图表类型：{{ CHART_TYPE_MAP[chartType] }}
        <Popover trigger="manual" placement="top" v-model:value="chartTypeSelectVisible" :focus-content="true">
          <template #content>
            <PopoverMenuItem
              center
              v-for="item in chartList"
              :key="item"
              @click="chartType = item; chartTypeSelectVisible = false"
            >{{CHART_TYPE_MAP[item]}}</PopoverMenuItem>
          </template>
          <button type="button" class="change" :aria-expanded="chartTypeSelectVisible" @click="chartTypeSelectVisible = !chartTypeSelectVisible">更换类型</button>
        </Popover>
      </div>
      <div class="right">
        <Button class="btn" @click="closeEditor()">取消</Button>
        <Button class="btn" @click="clear()">清空数据</Button>
        <Button type="primary" class="btn" @click="getTableData()">确认</Button>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, inject, nextTick } from 'vue'
import { cloudEditorKey } from '@/modules/editor/pptist-context'
import type { ChartData, ChartType } from '@/types/slides'
import { validateChartData } from '@/modules/editor/chart-adapter'
import { CHART_TYPE_MAP } from '@/configs/chart'
import { pasteCustomClipboardString, pasteHTMLTableClipboardString } from '@/utils/clipboard'
import Button from '@/components/Button.vue'
import Popover from '@/components/Popover.vue'
import PopoverMenuItem from '@/components/PopoverMenuItem.vue'

const props = defineProps<{
  type: ChartType
  data: ChartData
}>()

const emit = defineEmits<{
  (event: 'save', payload: {
    data: ChartData
    type: ChartType
  }): void
  (event: 'close'): void
}>()

const editorRef = ref<HTMLElement | null>(null)
const gridRows = ref(Math.max(31, props.data.labels.length + 1))
const gridColumns = ref(Math.max(7, props.data.series.length + 1))
const columnName = (index: number): string => index < 26 ? String.fromCharCode(65 + index) : columnName(Math.floor(index / 26) - 1) + columnName(index % 26)
const cell = (row: number, column: number) => editorRef.value?.querySelector<HTMLInputElement>(`#cell-${row}-${column}`) ?? null
const rowIds = [...(props.data.rowIds ?? props.data.labels.map(() => crypto.randomUUID()))]
const seriesIds = [...(props.data.seriesIds ?? props.data.series.map(() => crypto.randomUUID()))]
const updateRange = (event: Event, axis: 0 | 1) => {
  const input = event.target as HTMLInputElement, count = Number(input.value), max = axis === 0 ? gridColumns.value : gridRows.value
  if (!Number.isInteger(count) || count < 1 || count >= max) {
    dataError.value = `数量须为1到${max - 1}的整数。`; input.value = String(selectedRange.value[axis] - 1); return
  }
  selectedRange.value[axis] = count + 1
  dataError.value = ''
}
const cloudEditor = inject(cloudEditorKey, false)
const dataError = ref('')
const CELL_WIDTH = 100
const CELL_HEIGHT = 32

const chartList: ChartType[] = ['bar', 'column', 'line', 'area', 'scatter', 'pie', 'ring', 'radar']
const chartTypeSelectVisible = ref(false)
const selectedRange = ref([0, 0])
const tempRangeSize = ref({ width: 0, height: 0 })
const focusCell = ref<[number, number] | null>(null)
const chartType = ref<ChartType>('bar')

// 当前选区的边框线条位置
const rangeLines = computed(() => {
  const width = selectedRange.value[0] * CELL_WIDTH
  const height = selectedRange.value[1] * CELL_HEIGHT
  return [
    { type: 't', style: {width: width + 'px'} },
    { type: 'b', style: {top: height + 'px', width: width + 'px'} },
    { type: 'l', style: {height: height + 'px'} },
    { type: 'r', style: {left: width + 'px', height: height + 'px'} },
  ]
})

// 当前选区的缩放点位置
const resizablePointStyle = computed(() => {
  const width = selectedRange.value[0] * CELL_WIDTH
  const height = selectedRange.value[1] * CELL_HEIGHT
  return { left: width + 'px', top: height + 'px' }
})

// 初始化图表数据：将数据格式化并填充到DOM
const initData = () => {
  chartType.value = props.type

  const _data: string[][] = []

  const { labels, legends, series } = props.data
  const rowCount = labels.length
  const colCount = series.length

  _data.push(['', ...legends])
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
    const row = [labels[rowIndex]]
    for (let colIndex = 0; colIndex < colCount; colIndex++) {
      row.push(series[colIndex][rowIndex] + '')
    }
    _data.push(row)
  }

  for (let rowIndex = 0; rowIndex < rowCount + 1; rowIndex++) {
    for (let colIndex = 0; colIndex < colCount + 1; colIndex++) {
      const inputRef = cell(rowIndex, colIndex)
      if (!inputRef) continue
      inputRef.value = _data[rowIndex][colIndex] + ''
    }
  }

  selectedRange.value = [colCount + 1, rowCount + 1]
}

onMounted(async () => {
  initData()
  // 等待模态容器完成焦点接管，再交接给首个数值格，避免刚聚焦就被容器覆盖。
  await nextTick()
  cell(1, 1)?.focus()
})
// 只处理当前数据单元格的Enter，确认/取消按钮保持原生键盘行为。
const moveNextRow = (event: KeyboardEvent) => {
  if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement) || !event.target.classList.contains('item') || !focusCell.value) return
  event.preventDefault()
  const [row, column] = focusCell.value
  cell(row + 1, column)?.focus()
}

// 获取当前图表DOM中的数据，整理格式化后传递出去
const getTableData = () => {
  dataError.value = ''
  const [col, row] = selectedRange.value

  const labels: string[] = []
  const legends: string[] = []
  const series: number[][] = []

  // 第一行为系列名，第一列为项目名，实际数据从第二行第二列开始
  for (let rowIndex = 1; rowIndex < row; rowIndex++) {
    let labelsItem = `类别${rowIndex}`
    const labelInputRef = cell(rowIndex, 0)
    if (labelInputRef && labelInputRef.value) labelsItem = labelInputRef.value
    labels.push(labelsItem)
  }
  for (let colIndex = 1; colIndex < col; colIndex++) {
    let legendsItem = `系列${colIndex}`
    const labelInputRef = cell(0, colIndex)
    if (labelInputRef && labelInputRef.value) legendsItem = labelInputRef.value
    legends.push(legendsItem)
  }

  for (let colIndex = 1; colIndex < col; colIndex++) {
    const seriesItem = []
    for (let rowIndex = 1; rowIndex < row; rowIndex++) {
      const valueInputRef = cell(rowIndex, colIndex)
      let value = 0
      // 正式数据不能让空白或“12万元”在上游转换成0后绕过权威模型校验。
      if (cloudEditor) {
        const text = valueInputRef?.value.trim() ?? ''
        if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text) || !Number.isFinite(Number(text))) {
          dataError.value = `第${rowIndex}行第${colIndex}列需要明确的有限数值，不能以0替代空白或文字。`
          return
        }
        value = Number(text)
      }
      else if (valueInputRef && valueInputRef.value && !!(+valueInputRef.value)) {
        value = +valueInputRef.value
      }
      seriesItem.push(value)
    }
    series.push(seriesItem)
  }

  while (rowIds.length < labels.length) rowIds.push(crypto.randomUUID())
  while (seriesIds.length < series.length) seriesIds.push(crypto.randomUUID())
  const data = { labels, legends, series, rowIds: rowIds.slice(0, labels.length), seriesIds: seriesIds.slice(0, series.length) }
  try {
    validateChartData(chartType.value, data)
  }
  catch (error) {
    dataError.value = error instanceof Error ? error.message : '请检查图表数据。'; return
  }
  emit('save', { data, type: chartType.value })
}

// 清空表格数据
const clear = () => {
  for (let rowIndex = 1; rowIndex < gridRows.value; rowIndex++) {
    for (let colIndex = 1; colIndex < gridColumns.value; colIndex++) {
      const inputRef = cell(rowIndex, colIndex)
      if (!inputRef) continue
      inputRef.value = ''
    }
  }
}

const fillTableData = async (data: string[][], rowIndex: number, colIndex: number) => {
  if (!data.length || !data[0].length) return
  const maxRow = rowIndex + data.length
  const maxCol = colIndex + Math.max(...data.map(row => row.length))
  if (maxRow > 501 || maxCol > 101 || data.some(row => row.length !== data[0].length)) {
    dataError.value = '粘贴须为完整表格，最多500个项目和100个数据列；本次没有写入。'; return
  }
  gridRows.value = Math.max(gridRows.value, maxRow)
  gridColumns.value = Math.max(gridColumns.value, maxCol)
  await nextTick()
  selectedRange.value = [Math.max(selectedRange.value[0], maxCol), Math.max(selectedRange.value[1], maxRow)]
  dataError.value = ''
  for (let i = rowIndex; i < maxRow; i++) {
    for (let j = colIndex; j < maxCol; j++) {
      const inputRef = cell(i, j)
      if (!inputRef) continue
      inputRef.value = data[i - rowIndex][j - colIndex]
    }
  }
}

// 自定义粘贴事件（尝试读取剪贴板中的表格数据）
const handlePaste = (e: ClipboardEvent, rowIndex: number, colIndex: number) => {
  e.preventDefault()

  if (!e.clipboardData) return

  const clipboardDataFirstItem = e.clipboardData.items[0]

  if (clipboardDataFirstItem && clipboardDataFirstItem.kind === 'string') {
    if (clipboardDataFirstItem.type === 'text/plain') {
      clipboardDataFirstItem.getAsString(text => {
        const clipboardData = pasteCustomClipboardString(text)
        if (typeof clipboardData === 'object') return

        // 网页和表格软件分别使用LF与CRLF，单列数据也须逐行接收，避免塞进一个数值格。
        const excelData = /[\t\r\n]/.test(text) ? text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map(line => line.split('\t')) : null
        if (excelData) {
          fillTableData(excelData, rowIndex, colIndex)
          return
        }

        document.execCommand('insertText', false, text)
      })
    }
    else if (clipboardDataFirstItem.type === 'text/html') {
      clipboardDataFirstItem.getAsString(html => {
        const htmlData = pasteHTMLTableClipboardString(html)
        if (htmlData) fillTableData(htmlData, rowIndex, colIndex)
      })
    }
  }
}

// 关闭图表数据编辑器
const closeEditor = () => emit('close')

// 鼠标拖拽修改选中的数据范围
const changeSelectRange = (e: MouseEvent) => {
  let isMouseDown = true

  const startPageX = e.pageX
  const startPageY = e.pageY

  const originWidth = selectedRange.value[0] * CELL_WIDTH
  const originHeight = selectedRange.value[1] * CELL_HEIGHT

  document.onmousemove = e => {
    if (!isMouseDown) return

    const currentPageX = e.pageX
    const currentPageY = e.pageY

    const x = currentPageX - startPageX
    const y = currentPageY - startPageY

    const width = originWidth + x
    const height = originHeight + y

    tempRangeSize.value = { width, height }
  }

  document.onmouseup = e => {
    isMouseDown = false
    document.onmousemove = null
    document.onmouseup = null

    const endPageX = e.pageX
    const endPageY = e.pageY

    if (startPageX === endPageX && startPageY === endPageY) return

    // 拖拽结束时，范围超过格子一半自动扩大到下一格（如拖动到一格半多的位置，会自动扩展到两格，横竖都同理）
    let width = tempRangeSize.value.width
    let height = tempRangeSize.value.height
    if (width % CELL_WIDTH > CELL_WIDTH * 0.5) width = width + (CELL_WIDTH - width % CELL_WIDTH)
    if (height % CELL_HEIGHT > CELL_HEIGHT * 0.5) height = height + (CELL_HEIGHT - height % CELL_HEIGHT)

    let row = Math.round(height / CELL_HEIGHT)
    let col = Math.round(width / CELL_WIDTH)

    row = Math.max(2, Math.min(gridRows.value, row))
    col = Math.max(2, Math.min(gridColumns.value, col))

    selectedRange.value = [col, row]
    tempRangeSize.value = { width: 0, height: 0 }
  }
}
</script>

<style lang="scss" scoped>
.chart-data-editor {
  width: 600px;
  position: relative;
}
.data-range-controls { display: flex; gap: 20px; margin-top: 12px; font-size: 15px;
  // 范围标签与数值保持同行，避免公共表单宽度将短中文标签挤成两行。
  label { display: flex; gap: 8px; align-items: center; width: auto; white-space: nowrap; }
  input { width: 76px; padding: 4px 8px; border: 1px solid #d4dae2; border-radius: 4px; font-size: 15px; }
}
.data-hint { color: #5f6c7b; font-size: 13px; line-height: 1.5; margin: 8px 0; }
.editor-content {
  width: 100%;
  height: 360px;
  position: relative;
  border-right: 1px solid #ccc;
  border-bottom: 1px solid #ccc;
  padding-left: 30px;
  padding-top: 20px;

  @include overflow-overlay();
}
.range-box {
  position: absolute;
  top: 20px;
  left: 30px;
  z-index: 100;
  user-select: none;
}
.temp-range {
  width: 0;
  height: 0;
  position: absolute;
  top: 0;
  left: 0;
  background-color: rgba($color: #888, $alpha: .3);
}
.range-line {
  width: 0;
  height: 0;
  position: absolute;
  left: 0;
  top: 0;
  border: 0 solid $themeColor;

  &.t {
    border-top-width: 1px;
  }
  &.b {
    border-bottom-width: 1px;
  }
  &.l {
    border-left-width: 1px;
  }
  &.r {
    border-right-width: 1px;
  }
}
.resizable {
  position: absolute;
  width: 12px;
  height: 12px;
  left: 0;
  top: 0;
  margin: -9px 0 0 -9px;
  cursor: nwse-resize;

  &::after {
    content: '';
    position: absolute;
    width: 4px;
    height: 12px;
    right: 0;
    top: 0;
    background-color: $themeColor;
  }
  &::before {
    content: '';
    position: absolute;
    width: 12px;
    height: 4px;
    right: 0;
    bottom: 0;
    background-color: $themeColor;
  }
}
table {
  width: 100%;
  height: 100%;
  user-select: none;
  table-layout: fixed;

  td {
    text-align: center;
    border: 1px solid #ccc;
    vertical-align: middle;
    width: 100px;
    height: 32px;

    &.head {
      background-color: rgba($color: $themeColor, $alpha: .08);
    }
  }
  .item {
    width: 100%;
    height: 100%;
    border: 0;
    outline: 0;
    &:focus-visible { outline: 2px solid $themeColor; outline-offset: -2px; }
    padding: 0;
    font-size: 15px;
    text-align: center;
    background-color: transparent;
  }
}
.btns {
  margin-top: 10px;
  display: flex;
  justify-content: space-between;

  .btn {
    margin-left: 10px;
  }

  .left {
    display: flex;
    align-items: center;
    font-size: 15px;

    .change {
      color: #2563c6;
      margin-left: 5px;
      border: 0;
      background: transparent;
      font-size: 15px;
      user-select: none;
      cursor: pointer;

      &:hover {
        text-decoration: underline;
      }
    }
  }
}

.col-header {
  width: auto;
  height: 20px;
  position: absolute;
  top: 0;
  left: 30px;
  display: flex;
  border: 1px solid #ccc;
  border-bottom: 0;
  border-right: 0;
  background-color: $lightGray;
}
.col-header-item {
  width: 100px;
  position: relative;
  border-right: 1px solid #ccc;
}
.col-key {
  font-size: 13px;
  text-align: center;
  line-height: 20px;
}
.row-header {
  height: auto;
  width: 30px;
  position: absolute;
  top: 20px;
  left: 0;
  border: 1px solid #ccc;
  border-bottom: 0;
  border-right: 0;
  background-color: $lightGray;
}
.row-header-item {
  height: 32px;
  position: relative;
  border-bottom: 1px solid #ccc;
}
.row-key {
  height: 100%;
  font-size: 13px;
  display: flex;
  justify-content: center;
  align-items: center;
}

.all-header {
  width: 30px;
  height: 20px;
  position: absolute;
  top: 0;
  left: 0;
  border: 1px solid #ccc;
  border-bottom: 0;
  border-right: 0;
  background-color: $lightGray;

  .triangle {
    position: absolute;
    bottom: 4px;
    right: 4px;
  }
}
</style>
