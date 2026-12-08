import { currentLocale } from '../i18n'

/**
 * 界面统一的时间与大小写法。页面不要各写一份：口径一旦分叉，同一份文件在两处会显示成两种大小，
 * 同一个时刻会显示成两种格式。
 */
type TimeValue = string | number | Date | null | undefined

const formatters = new Map<
  string,
  {
    dateTime: Intl.DateTimeFormat
    date: Intl.DateTimeFormat
    clock: Intl.DateTimeFormat
    minuteClock: Intl.DateTimeFormat
    size: Intl.NumberFormat
  }
>()

function formatterSet() {
  const locale = currentLocale()
  const cached = formatters.get(locale)
  if (cached) return cached

  const created = {
    dateTime: new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hour12: false,
    }),
    date: new Intl.DateTimeFormat(locale),
    clock: new Intl.DateTimeFormat(locale, {
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hour12: false,
    }),
    minuteClock: new Intl.DateTimeFormat(locale, {
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
    }),
    size: new Intl.NumberFormat(locale, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }),
  }
  formatters.set(locale, created)
  return created
}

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
  format(formatterSet().dateTime, value, fallback)

/** 只有日期：2026/11/28。 */
export const formatDate = (value: TimeValue, fallback = '—') =>
  format(formatterSet().date, value, fallback)

/** 只有时刻：14:05:09。 */
export const formatClock = (value: TimeValue, fallback = '—') =>
  format(formatterSet().clock, value, fallback)

/** 消息流省略秒，完整时间仍由原时间提示提供。 */
export const formatMinuteClock = (value: TimeValue, fallback = '—') =>
  format(formatterSet().minuteClock, value, fallback)

/** 文件大小，按1024进位，统一写作 B、KB、MB、GB。 */
export function formatSize(bytes: number) {
  const { size } = formatterSet()
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${size.format(bytes / 1024)} KB`
  if (bytes < 1024 ** 3) return `${size.format(bytes / 1024 ** 2)} MB`
  return `${size.format(bytes / 1024 ** 3)} GB`
}
