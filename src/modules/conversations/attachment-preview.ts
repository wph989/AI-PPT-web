import type { Asset, DownloadTicket } from '@aippt/protocol/types'
import { api } from '@/modules/shared/api'
import { readVerifiedBytes, type DownloadMessages } from '@/modules/shared/verified-download'
import { saveTicketFile } from '@/modules/shared/ticket-download'
import { saveBlob } from './work-files'
import type { ChatFile } from './options'

type Context = { workspaceId?: string; valid: () => boolean; isEn: boolean }

function check({ valid, isEn }: Context) {
  if (!valid()) throw new Error(isEn ? 'The conversation changed.' : '当前对话已变化。')
}

export async function getAttachment(file: ChatFile, context: Context) {
  check(context)
  const { data } = await api.request<Asset>('/assets/' + file.assetId, {
    schema: 'Asset',
    workspaceId: context.workspaceId,
  })
  check(context)
  if (
    data.id !== file.assetId ||
    data.filename !== file.filename ||
    data.status !== 'available' ||
    data.sizeBytes <= 0
  )
    throw new Error(context.isEn ? 'The file is unavailable.' : '附件已变更或暂不可用。')
  return data
}

async function ticket(asset: Asset, context: Context) {
  check(context)
  const { data } = await api.request<DownloadTicket>('/assets/' + asset.id + '/download', {
    schema: 'DownloadTicket',
    workspaceId: context.workspaceId,
  })
  check(context)
  if (
    data.assetId !== asset.id ||
    data.sha256 !== asset.sha256 ||
    data.filename !== asset.filename ||
    !(Date.parse(data.expiresAt) > Date.now())
  )
    throw new Error(context.isEn ? 'The download link is invalid.' : '附件下载凭证无效，请重试。')
  return data
}

export async function downloadAttachment(asset: Asset, context: Context) {
  // 下载时单独申请短时凭证，已打开的预览不能延长之前的读取权限。
  if (asset.sizeBytes > 16 * 1024 * 1024) {
    // 知识库可引用更大的资料，让浏览器流式保存，避免在页面中缓冲整份大文件。
    const data = await ticket(asset, context)
    check(context)
    saveTicketFile(data)
    return
  }
  const bytes = await verifiedContent(asset, context)
  check(context)
  saveBlob(new Blob([bytes], { type: asset.mimeType }), asset.filename)
}

async function verifiedContent(asset: Asset, context: Context) {
  const error = context.isEn
    ? 'Could not verify the file. Please try again.'
    : '附件校验失败，请重试。'
  const messages: DownloadMessages = {
    ticket: error,
    address: error,
    response: error,
    length: error,
    body: error,
    overflow: error,
    digest: error,
  }
  return readVerifiedBytes(
    await ticket(asset, context),
    { assetId: asset.id, byteLength: asset.sizeBytes, sha256: asset.sha256 },
    context.valid,
    messages
  )
}

export async function previewAttachment(asset: Asset, context: Context) {
  const image = asset.mimeType === 'image/png' && asset.purpose === 'material'
  const text = ['text/plain', 'text/markdown', 'text/csv'].includes(asset.mimeType)
  if ((!image && !text) || asset.sizeBytes > (image ? 4 : 16) * 1024 * 1024) return
  const bytes = await verifiedContent(asset, context)
  check(context)
  // 仅把平台解码过的 PNG 作为图片。文档按纯文本展示，不能执行附件内的 HTML 或脚本。
  if (image) return { image: new Blob([bytes], { type: 'image/png' }) }
  const max = 32_000
  const content = new TextDecoder().decode(bytes.subarray(0, max * 4))
  return { text: content.slice(0, max), clipped: content.length > max }
}
