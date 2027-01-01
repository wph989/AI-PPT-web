import type { AgentGeneratedFile } from '@aippt/protocol/types'

const types = { md: 'text/markdown', txt: 'text/plain', csv: 'text/csv' }

export interface WorkFileView {
  file: AgentGeneratedFile
  trigger: HTMLElement
  edit?: boolean
}

// 原件保留工具回执中的名字。多个修订稿同时附到草稿时，文件名也要能区分。
export function workCopyName(original: AgentGeneratedFile, names: string[], isEn: boolean) {
  const suffix = '.' + original.format
  const base = original.name.slice(0, -suffix.length) + (isEn ? ' - Copy' : ' - 副本')
  const taken = new Set(names.map((name) => name.toLowerCase()))
  for (let index = 1; ; index++) {
    const name = base + (index === 1 ? '' : ' ' + index) + suffix
    if (!taken.has(name.toLowerCase())) return name
  }
}

/** 文本按原样保存，表格附 UTF-8 BOM，确保桌面表格软件能正确识别中文列名。 */
export function downloadWorkFile({ name, content, format }: AgentGeneratedFile) {
  saveBlob(
    new Blob([format === 'csv' ? '\uFEFF' : '', content], {
      type: types[format] + ';charset=utf-8',
    }),
    name
  )
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.download = name
  link.href = url
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// 会话中的 CSV 由文件工具统一对每一格加双引号。单元格内的逗号、引号与换行必须完整保留。
export function csvRows(source: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  const field = /"((?:""|[^"])*)"(,|\r\n|\n|$)/y
  let cursor = 0
  while (cursor < source.length) {
    const match = field.exec(source)
    if (!match) return []
    cursor = field.lastIndex
    row.push(match[1]!.replaceAll('""', '"'))
    if (match[2] !== ',') {
      if (row.length > 40 || (rows[0] && rows[0].length !== row.length)) return []
      rows.push(row)
      row = []
    }
  }
  return row.length ? [] : rows
}

function safeTableText(text: string) {
  // 纯数值仍可求和，其他以公式符开头的文本一律作为字面值。
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)%?$/.test(text)) return text
  return /^[\s\p{Cf}]*[=+\-@＝＋－＠]/u.test(text) ? "'" + text : text
}

function quoted(text: string) {
  return '"' + safeTableText(text).replaceAll('"', '""') + '"'
}

// 文件编辑使用完整的单元格内容。复制网页表格时才折叠换行和制表符。
export function editedCsv(rows: string[][]) {
  return rows.map((row) => row.map(quoted).join(',')).join('\r\n') + '\r\n'
}

export function exportTable(columns: string[], rows: string[][], separator: ',' | '\t') {
  return [columns, ...rows]
    .map((row) =>
      row
        .map((value) => {
          const text = value.replace(/[\t\r\n]+/g, ' ')
          return separator === ',' ? quoted(text) : safeTableText(text)
        })
        .join(separator)
    )
    .join('\r\n')
}
