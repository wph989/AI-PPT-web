const scripts = new Set(
  'async await break case catch class const continue default do else enum export extends false finally for from function if implements import in interface let new null of private public return static switch this throw true try type undefined var void while yield'.split(
    ' '
  )
)
const python = new Set(
  'and as assert async await break class continue def del elif else except False finally for from if import in is lambda None not or pass raise return True try while with yield'.split(
    ' '
  )
)
const json = new Set(['true', 'false', 'null'])

export interface CodeRun {
  text: string
  style?: 'comment' | 'string' | 'keyword' | 'number'
}

// 仅给常见词法单元上色。未知语言、大段输出或未闭合的字符串始终可原样复制。
export function codeRuns(text: string, language: string): CodeRun[] {
  const name = language.toLowerCase()
  const keywords = ['js', 'jsx', 'javascript', 'ts', 'tsx', 'typescript'].includes(name)
    ? scripts
    : ['py', 'python'].includes(name)
      ? python
      : name === 'json'
        ? json
        : undefined
  if (!keywords || text.length > 40000) return [{ text }]
  const tokens =
    keywords === python
      ? /#[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\b(?:\d+(?:\.\d+)?|\w+)\b/g
      : /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\u0060(?:\\.|[^\u0060\\])*\u0060|\b(?:\d+(?:\.\d+)?|\w+)\b/g
  const result: CodeRun[] = []
  let offset = 0
  for (const token of text.matchAll(tokens)) {
    if (result.length > 1500) return [{ text }]
    const value = token[0]
    const style = /^[#/]/.test(value)
      ? 'comment'
      : /^["'\u0060]/.test(value)
        ? 'string'
        : /^\d/.test(value)
          ? 'number'
          : keywords.has(value)
            ? 'keyword'
            : undefined
    if (!style) continue
    if (token.index > offset) result.push({ text: text.slice(offset, token.index) })
    result.push({ style, text: value })
    offset = token.index + value.length
  }
  if (offset < text.length) result.push({ text: text.slice(offset) })
  return result
}
