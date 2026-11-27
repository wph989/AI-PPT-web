import type {
  Asset,
  DownloadTicket,
  Template,
  TemplateVersion,
  TemplateVersionList,
} from '@aippt/protocol/types'
import { api } from '../shared/api'
import { fileSha256 } from '../shared/asset-upload'
import { templateMime } from './template-import'

/** 发布模板保持已发布版本；未发布模板读取最新草稿，封面不再以发布作为前置条件。 */
export async function readTemplateVersion(template: Template, workspaceId?: string) {
  if (template.publishedVersionId) {
    const { data } = await api.request<TemplateVersion>(
      `/template-versions/${template.publishedVersionId}`,
      {
        schema: 'TemplateVersion',
        workspaceId,
      }
    )
    if (data.id !== template.publishedVersionId || data.templateId !== template.id)
      throw new Error('模板版本与当前模板不一致，请刷新列表。')
    return data
  }
  const { data } = await api.request<TemplateVersionList>(
    `/templates/${template.id}/versions?limit=1&latest=true`,
    {
      schema: 'TemplateVersionList',
      workspaceId,
    }
  )
  const version = data.items[0]
  if (!version) throw new Error('模板尚无可预览版本，请等待原件上传完成后重试。')
  if (version.templateId !== template.id) throw new Error('模板版本归属不一致，请刷新列表。')
  return version
}

/** 原件必须经过当前授权及摘要核对；不使用核验压力样本反向生成模板，避免保存时丢失原始页面。 */
export async function readTemplateFile(
  version: TemplateVersion,
  workspaceId: string | undefined,
  valid: () => boolean
) {
  const check = () => {
    if (!valid()) throw new Error('模板访问资格已变化。')
  }
  check()
  const { data: asset } = await api.request<Asset>(`/assets/${version.sourceAssetId}`, {
    schema: 'Asset',
    workspaceId,
  })
  check()
  if (
    asset.id !== version.sourceAssetId ||
    asset.purpose !== 'template' ||
    asset.status !== 'available' ||
    asset.sizeBytes <= 0
  )
    throw new Error('模板原件尚未就绪，请稍后重试。')
  const { data: ticket } = await api.request<DownloadTicket>(`/assets/${asset.id}/download`, {
    schema: 'DownloadTicket',
    workspaceId,
  })
  check()
  if (
    ticket.assetId !== asset.id ||
    ticket.sha256 !== asset.sha256 ||
    Date.parse(ticket.expiresAt) <= Date.now()
  )
    throw new Error('模板下载回执已失效，请重新预览。')
  const url = new URL(ticket.url, location.origin)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw new Error('模板下载地址无效。')
  const response = await fetch(url, { credentials: 'omit', redirect: 'error' })
  check()
  if (!response.ok) throw new Error('模板原件读取失败，请重试。')
  const reader = response.body?.getReader()
  if (!reader) throw new Error('模板原件没有文件内容。')
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      check()
      size += part.value.byteLength
      if (size > asset.sizeBytes) throw new Error('模板原件超出登记大小。')
      // Blob不接受共享缓冲区，复制流块以得到独立的ArrayBuffer。
      chunks.push(part.value.slice())
    }
  } finally {
    await reader.cancel()
  }
  const file = new File(chunks, ticket.filename, { type: templateMime })
  if (file.size !== asset.sizeBytes || (await fileSha256(file)) !== asset.sha256)
    throw new Error('模板原件摘要不一致，请重新读取。')
  check()
  return file
}
