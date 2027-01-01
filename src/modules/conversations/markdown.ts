import { h, type VNodeChild } from 'vue'
import { mathContent, readableOperators } from './math'

export type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'code'; language: string; text: string }
  | { kind: 'quote' | 'text'; text: string }
  | { kind: 'list'; start?: number; items: Block[][] }
  | { kind: 'table'; columns: string[]; align: ('left' | 'right' | 'center')[]; rows: string[][] }
  | { kind: 'rule' }

const listMarker = /^( {0,3})(?:[-*+]|(\d{1,9})[.)])[ \t]+/
const openingFence = /^ {0,3}(`{3,}|~{3,})\s*([a-zA-Z0-9_#+.-]*)/
function cells(line: string) {
  const text = line.trim().replace(/^\||(?<!\\)\|$/g, '')
  const values: string[] = []
  let offset = 0
  // 行内代码中的管道和联合类型是单元格内容，不参与列切分。
  for (const symbol of text.matchAll(/\u0060[^\u0060]+\u0060|\\\||\|/g)) {
    if (symbol[0] !== '|') continue
    values.push(text.slice(offset, symbol.index))
    offset = symbol.index + 1
  }
  values.push(text.slice(offset))
  return values.map((item) => item.trim().replace(/\\\|/g, '|'))
}

function tableHeader(line: string, divider?: string) {
  if (!line.includes('|') || !divider?.includes('|')) return
  const columns = cells(line)
  const alignment = cells(divider)
  if (
    columns.length <= 32 &&
    columns.length === alignment.length &&
    alignment.every((value) => /^:?-{3,}:?$/.test(value))
  )
    return {
      columns,
      align: alignment.map((item): 'left' | 'right' | 'center' =>
        !item.endsWith(':') ? 'left' : item.startsWith(':') ? 'center' : 'right'
      ),
    }
}

/** 未闭合的围栏也作为代码。每次收到增量只需解析正在变动的那条消息。 */
export function markdownBlocks(source: string): Block[] {
  return parseBlocks(source.replace(/\r\n?/g, '\n').split('\n'), 0, { left: 2000 })
}

function parseBlocks(lines: string[], depth: number, quota: { left: number }): Block[] {
  if (depth >= 8 || quota.left <= 0) return [{ kind: 'text', text: lines.join('\n') }]
  const blocks: Block[] = []
  let i = 0
  let paragraph: string[] = []
  const flush = () => {
    if (!paragraph.length) return
    blocks.push({ kind: 'text', text: paragraph.join('\n') })
    paragraph = []
  }
  while (i < lines.length) {
    const line = lines[i++]!
    const fence = line.match(openingFence)
    const heading = line.match(/^ {0,3}(#{1,6})\s+(.+)$/)
    const header = tableHeader(line, lines[i])
    const marker = line.match(listMarker)
    if (quota.left-- <= 0) {
      // 保留所有正文，避免极端输入制造大量交互控件。
      paragraph.push(line, lines.slice(i).join('\n'))
      break
    }
    if (!line.trim()) flush()
    else if (fence) {
      flush()
      const body: string[] = []
      while (i < lines.length) {
        const next = lines[i++]!
        const close = next.trim()
        if (close.startsWith(fence[1]!) && [...close].every((char) => char === fence[1]![0])) break
        body.push(next)
      }
      blocks.push({ kind: 'code', language: fence[2] ?? '', text: body.join('\n') })
    } else if (heading) {
      flush()
      blocks.push({
        kind: 'heading',
        level: Math.min(heading[1]!.length + 1, 6),
        text: heading[2]!,
      })
    } else if (/^ {0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flush()
      blocks.push({ kind: 'rule' })
    } else if (header) {
      flush()
      i++
      const { columns, align } = header
      const rows: string[][] = []
      while (lines[i]?.includes('|') && !openingFence.test(lines[i]!)) {
        const values = cells(lines[i++]!)
        rows.push(
          columns.map((_, index) =>
            index === columns.length - 1 ? values.slice(index).join(' | ') : (values[index] ?? '')
          )
        )
      }
      blocks.push({ kind: 'table', columns, align, rows })
    } else if (/^ {0,3}>/.test(line)) {
      flush()
      const body = [line.replace(/^ {0,3}> ?/, '')]
      while (lines[i] && /^ {0,3}>/.test(lines[i]!))
        body.push(lines[i++]!.replace(/^ {0,3}> ?/, ''))
      blocks.push({ kind: 'quote', text: body.join('\n') })
    } else if (marker) {
      flush()
      const ordered = !!marker[2]
      const items: Block[][] = []
      const indent = marker[1]!.length
      let prefix: RegExpMatchArray | null = marker
      i--
      // 以每一项自己的标记宽度为基准。编号从 9 变成 10、列表中穿插代码时仍能还原层级。
      while (prefix && prefix[1]!.length === indent && !!prefix[2] === ordered && quota.left > 0) {
        const width = prefix[0].length
        const body = [lines[i++]!.slice(width)]
        while (i < lines.length) {
          const next = lines[i]!
          if (next.trim()) {
            const spaces = next.length - next.trimStart().length
            if (spaces <= indent) break
            body.push(next.slice(Math.min(spaces, width)))
          } else if (body.at(-1) !== '') body.push('')
          i++
        }
        if (body.at(-1) === '') body.pop()
        items.push(parseBlocks(body, depth + 1, quota))
        prefix = lines[i]?.match(listMarker) ?? null
      }
      if (items.length)
        blocks.push({ kind: 'list', items, ...(ordered ? { start: Number(marker[2]) } : {}) })
    } else paragraph.push(line)
  }
  flush()
  return blocks
}

// 模型文本只能进入 Vue 文本节点或明确允许的链接，永远不执行 HTML、脚本或自动加载远程图片。
export function inlineContent(text: string, depth = 0): VNodeChild[] {
  if (depth >= 3 || text.length > 50000) return [text]
  const result: VNodeChild[] = []
  let offset = 0
  const pattern =
    /\\\[[\s\S]{1,2000}?\\\]|\\\([^\n]{1,2000}?\\\)|\$\$[^$]{1,2000}?\$\$|(?<![\\$])\$(?![\s$])[^$\n]{1,2000}?(?<!\s)\$(?![\d$])|\\[\\*_\u0060[\]~$]|\u0060[^\u0060\n]+\u0060|!?\[[^\]\n]{1,512}\]\(https?:\/\/[^\s()<>]{1,2048}\)|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\*[^*\n]+\*/gi
  for (const match of text.matchAll(pattern)) {
    if (result.length > 1500) break
    const raw = match[0]
    if (offset < match.index) result.push(readableOperators(text.slice(offset, match.index)))
    offset = match.index + raw.length
    if (raw.startsWith('$') || raw.startsWith('\\(') || (raw.startsWith('\\[') && raw.length > 2))
      result.push(mathContent(raw))
    else if (raw.startsWith('\\')) result.push(raw.slice(1))
    else if (raw.startsWith('`')) result.push(h('code', raw.slice(1, -1)))
    else if (raw.startsWith('[') || raw.startsWith('!')) {
      const end = raw.indexOf('](')
      const href = raw.slice(end + 2, -1)
      const url = URL.canParse(href) ? new URL(href) : null
      if (url && !url.username && !url.password && ['https:', 'http:'].includes(url.protocol))
        result.push(
          h(
            'a',
            {
              href: url.href,
              target: '_blank',
              rel: 'noopener noreferrer nofollow',
              title: url.host,
            },
            raw.slice(raw.indexOf('[') + 1, end)
          )
        )
      else result.push(raw)
    } else {
      const tag = raw.startsWith('~~')
        ? 'del'
        : raw.startsWith('**') || raw.startsWith('__')
          ? 'strong'
          : 'em'
      const width = tag === 'em' ? 1 : 2
      result.push(h(tag, inlineContent(raw.slice(width, -width), depth + 1)))
    }
  }
  if (offset < text.length) result.push(readableOperators(text.slice(offset)))
  return result
}
