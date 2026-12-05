import { translate } from './messages'
import type { DownloadTicket } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { saveTicketFile } from '../shared/ticket-download'

/** 一份已发布的导出文件：下载时凭这几项确认拿到的就是用户选中的那一份。 */
export interface PublishedExport {
  exportId: string
  assetId: string | undefined
  sha256: string | undefined
  deckVersionId: string
  /** 文件属于团队范围时带上团队。 */
  workspaceId?: string | null
}

/**
 * 下载一份已发布的导出文件：取得票据，核对它对应的确实是这份文件，再交给浏览器保存。
 * current 在取到票据后重新确认：期间列表已经重读或页面已经离开，就不再发起下载，返回 false。
 */
export async function downloadExport(
  file: PublishedExport,
  current: () => boolean
): Promise<boolean> {
  const { data } = await api.request<DownloadTicket>(`/exports/${file.exportId}/download`, {
    schema: 'DownloadTicket',
    ...(file.workspaceId ? { workspaceId: file.workspaceId } : {}),
  })
  if (!current()) return false
  // 票据须绑定用户选中的文件：不能把重读后的另一份导出或别的团队范围交给下载动作。
  if (
    data.assetId !== file.assetId ||
    data.sha256 !== file.sha256 ||
    data.deckVersionId !== file.deckVersionId
  )
    throw new Error(translate('exports.downloadMismatch'))
  saveTicketFile(data)
  return true
}
