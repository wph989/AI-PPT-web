import { translate } from './messages'
import type { DownloadTicket } from '@aippt/protocol/types'

/** 下载票据里的地址只能是不带账号口令的 http(s) 地址；不符合时抛出 message。 */
export function ticketUrl(
  ticket: Pick<DownloadTicket, 'url'>,
  message = translate('下载链接无效，请重试。')
) {
  let url: URL
  try {
    url = new URL(ticket.url, location.origin)
  } catch {
    throw new Error(message)
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw new Error(message)
  return url
}

/** 用下载票据让浏览器保存文件：地址核对通过后，按票据给出的文件名发起下载。 */
export function saveTicketFile(ticket: DownloadTicket, message?: string) {
  const link = document.createElement('a')
  link.href = ticketUrl(ticket, message).href
  link.download = ticket.filename
  link.rel = 'noopener noreferrer'
  link.click()
}
