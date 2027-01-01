import type { AgentChat } from '@aippt/protocol/types'
type Row = Pick<AgentChat, 'pinned' | 'updatedAt'>
type TimeGroup = 'pinned' | 'today' | 'yesterday' | 'week' | 'month' | 'older'
const titles: Record<TimeGroup, [string, string]> = {
  pinned: ['置顶', 'Pinned'],
  today: ['今天', 'Today'],
  yesterday: ['昨天', 'Yesterday'],
  week: ['过去 7 天', 'Previous 7 days'],
  month: ['过去 30 天', 'Previous 30 days'],
  older: ['更早', 'Earlier'],
}
function calendarDay(date: Date) {
  // 用本地日历确定分组，避免夏令时或午夜前后的对话跨错天。
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
}

// 文件任务常以相同的下载要求开头。仅提取明确命名的单一交付物，避免把参考附件当作标题。
function requestedFilename(text: string) {
  const marker =
    /(?:文件名(?:为|是|叫|[：:])|命名为|保存为|\b(?:named|save(?:d)? as|file ?name\s*(?:is|:))\s+)\s*/iu
  const start = marker.exec(text)
  if (!start) return
  const rest = text.slice(start.index + start[0].length)
  const name = rest.match(
    /^[「“‘"'\x60]?([^/\\:*?<>|「」“”‘’"'\x60，。；,\n]{1,80}?\.(?:csv|txt|md|pptx?))(?=[」”’"'\x60，。；,;!！\s]|\.(?:\s|$)|$)/iu
  )
  if (!name || /\.(?:csv|txt|md|pptx?)\b/iu.test(rest.slice(name[0].length))) return
  const title = name[1]!.trim()
  if (Array.from(title).length <= 48) return title
}

/** 仅在新建时从用户原文取标题。略过引用和开场白，保留明确指定的题目，避免多一次模型请求。 */
export function chatTitle(prompt: string, filename?: string) {
  const lines = prompt.split(/\r?\n/).map((line) => line.trim())
  const first = lines.find((line) => line && !line.startsWith('>')) ?? prompt
  if (
    filename &&
    /^(请概括附件内容，并提炼重点。|Summarize the attached content and highlight the key points\.)$/.test(
      first
    )
  )
    return Array.from(filename).slice(0, 48).join('')
  const topic = first.match(
    /《([^《》\n]{2,36})》|(?:主题|题目|标题)(?:是|为|[：:])\s*[「“"]?([^」”"，。；\n]{2,36})(?:[」”"，。；]|$)/
  )
  const plain = first
    .replace(/\s+/g, ' ')
    .replace(/^#{1,6}\s+/, '')
    .trim()
  const subject = topic?.[1] ?? topic?.[2]
  if (subject?.trim()) return Array.from(plain).length > 24 ? subject.trim() : plain
  const file = requestedFilename(plain)
  if (file) return file
  if (Array.from(plain).length <= 24) return plain
  const clean = plain.replace(
    /^(?:(?:你好|您好)[，,！!]\s*)?(?:请(?:你)?|麻烦你|能否)?(?:帮我)?\s*/,
    ''
  )
  const clause = clean
    .split(/[。；！？]|[，,]\s*(?=请|要求|不要|需要|并且|每[条项页]|用[中英]文)|[.!?](?=\s)/)
    .find((part) => part.length >= 7)
  const chars = Array.from(clause?.trim() || clean || plain)
  if (chars.length <= 48) return chars.join('')
  const head = chars.slice(0, 47).join('')
  return head.replace(/\s+[a-zA-Z0-9_-]{1,18}$/, '').trimEnd() + '…'
}

// 相似开头在窄侧栏会被截成同一行，附加当地更新时间便于区分，不改动用户命名。
export function historyTimes(
  chats: Pick<AgentChat, 'id' | 'title' | 'updatedAt'>[],
  now = new Date()
) {
  const grouped = new Map<string, typeof chats>()
  for (const item of chats) {
    const key = Array.from(item.title.trim().toLowerCase()).slice(0, 10).join('')
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key)!.push(item)
  }
  const times = new Map<string, string>()
  const pad = (value: number) => String(value).padStart(2, '0')
  for (const items of grouped.values()) {
    if (items.length < 2) continue
    for (const item of items) {
      const updated = new Date(item.updatedAt)
      times.set(
        item.id,
        calendarDay(now) === calendarDay(updated)
          ? pad(updated.getHours()) + ':' + pad(updated.getMinutes())
          : pad(updated.getMonth() + 1) + '/' + pad(updated.getDate())
      )
    }
  }
  return times
}

export function historyGroups<T extends Row>(chats: T[], english: boolean, now = new Date()) {
  const today = calendarDay(now)
  const groups = new Map<TimeGroup, T[]>()
  for (const chat of chats) {
    const days = today - calendarDay(new Date(chat.updatedAt))
    const category: TimeGroup = chat.pinned
      ? 'pinned'
      : days <= 0
        ? 'today'
        : days === 1
          ? 'yesterday'
          : days <= 7
            ? 'week'
            : days <= 30
              ? 'month'
              : 'older'
    const items = groups.get(category) ?? []
    items.push(chat)
    groups.set(category, items)
  }
  return (Object.keys(titles) as TimeGroup[]).flatMap((key) => {
    const items = groups.get(key)
    return items?.length ? [{ key, title: titles[key][english ? 1 : 0], items }] : []
  })
}
