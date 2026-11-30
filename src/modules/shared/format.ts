/**
 * 界面统一的时间与大小写法。页面不要各写一份：口径一旦分叉，同一份文件在两处会显示成两种大小，
 * 同一个时刻会显示成两种格式。
 */
type TimeValue = string | number | Date | null | undefined

// 格式化器只建一次：toLocaleString 每次调用都会新建一个，长列表里逐行调用时开销明显。
const dateTimeFormat = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false,
  }),
  dateFormat = new Intl.DateTimeFormat('zh-CN'),
  clockFormat = new Intl.DateTimeFormat('zh-CN', {
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false,
  })

function parse(value: TimeValue) {
  if (value === null || value === undefined || value === '') return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.valueOf()) ? null : date
}
function format(formatter: Intl.DateTimeFormat, value: TimeValue, fallback: string) {
  const date = parse(value)
  return date ? formatter.format(date) : fallback
}

/** 日期加时间，24小时制并精确到秒：2026/11/28 14:05:09。没有值或值无法解析时返回 fallback。 */
export const formatDateTime = (value: TimeValue, fallback = '—') =>
  format(dateTimeFormat, value, fallback)

/** 只有日期：2026/11/28。 */
export const formatDate = (value: TimeValue, fallback = '—') => format(dateFormat, value, fallback)

/** 只有时刻：14:05:09。 */
export const formatClock = (value: TimeValue, fallback = '—') =>
  format(clockFormat, value, fallback)

/** 文件大小，按1024进位，统一写作 B、KB、MB、GB。 */
export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`
}
