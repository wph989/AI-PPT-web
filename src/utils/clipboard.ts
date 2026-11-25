import type { PPTElement, Slide } from '@/types/slides'

type EditorClipboardData =
  { type: 'elements'; data: PPTElement[] } | { type: 'slides'; data: Slide[] }

const EDITOR_CLIPBOARD_FORMAT = 'aippt-editor-clipboard'

export const serializeEditorClipboard = (data: EditorClipboardData): string =>
  JSON.stringify({ format: EDITOR_CLIPBOARD_FORMAT, ...data })

// 等待浏览器确认写入，剪切才能删除原对象；权限拒绝必须回到调用方。
export const copyText = async (text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text)
  }
  catch {
    throw new Error('无法写入剪贴板，请允许剪贴板访问后重试。')
  }
}

export const readClipboard = async (): Promise<string> => {
  let text: string
  try {
    text = await navigator.clipboard.readText()
  }
  catch {
    throw new Error('无法读取剪贴板，请允许访问或使用快捷键 Ctrl + V。')
  }
  if (!text) throw new Error('剪贴板为空或者不包含文本')
  return text
}

// 明确标识编辑器数据，普通文本和外部JSON继续作为文本粘贴。
export const pasteCustomClipboardString = (text: string) => {
  try {
    const clipboardData = JSON.parse(text)
    if (
      clipboardData?.format === EDITOR_CLIPBOARD_FORMAT &&
      (clipboardData.type === 'elements' || clipboardData.type === 'slides') &&
      Array.isArray(clipboardData.data)
    )
      return clipboardData
  } catch {
    return text
  }
  return text
}

// 尝试解析剪贴板内容是否为Excel表格（或类似的）数据格式
export const pasteExcelClipboardString = (text: string): string[][] | null => {
  const lines: string[] = text.split('\r\n')

  if (lines[lines.length - 1] === '') lines.pop()

  let colCount = -1
  const data: string[][] = []
  for (const index in lines) {
    data[index] = lines[index].split('\t')

    if (data[index].length === 1) return null
    if (colCount === -1) colCount = data[index].length
    else if (colCount !== data[index].length) return null
  }
  return data
}

// 尝试解析剪贴板内容是否为HTML table代码
export const pasteHTMLTableClipboardString = (text: string): string[][] | null => {
  const parser = new DOMParser()
  const doc = parser.parseFromString(text, 'text/html')
  const table = doc.querySelector('table')
  const data: string[][] = []

  if (!table) return data

  const rows = table.querySelectorAll('tr')
  for (const row of rows) {
    const rowData = []
    const cells = row.querySelectorAll('td, th')
    for (const cell of cells) {
      const text = cell.textContent ? cell.textContent.trim() : ''
      const colspan = parseInt(cell.getAttribute('colspan') || '1', 10)
      for (let i = 0; i < colspan; i++) {
        rowData.push(text)
      }
    }
    data.push(rowData)
  }

  return data
}
