import { translate } from './messages'
import type {
  Asset,
  DownloadTicket,
  Template,
  TemplatePreviewBundle,
  TemplateVersion,
  TemplateVersionList,
} from '@aippt/protocol/types'
import { api } from '../shared/api'
import { fileSha256 } from '../shared/asset-upload'
import { ticketUrl } from '../shared/ticket-download'
import { templateMime } from './template-import'

/** 读取某个版本的预览包（原件样本与容量样本），并核对它确实属于这个版本。 */
export async function readTemplatePreviewBundle(
  versionId: string,
  workspaceId?: string,
  isPublic = false
) {
  const { data } = await api.request<TemplatePreviewBundle>(
    isPublic ? `/public/templates/${versionId}/preview` : `/template-versions/${versionId}/preview`,
    { schema: 'TemplatePreviewBundle', ...(isPublic ? {} : { workspaceId }) }
  )
  if (data.templateVersionId !== versionId)
    throw new Error(translate('templates.detail.previewMismatch'))
  return data
}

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
      throw new Error(translate('templates.detail.versionMismatch'))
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
  if (!version) throw new Error(translate('templates.detail.noPreviewVersion'))
  if (version.templateId !== template.id)
    throw new Error(translate('templates.detail.versionOwnerMismatch'))
  return version
}

/** 原件必须经过当前授权及摘要核对；不使用核验压力样本反向生成模板，避免保存时丢失原始页面。 */
export async function readTemplateFile(
  version: TemplateVersion,
  workspaceId: string | undefined,
  valid: () => boolean
) {
  const check = () => {
    if (!valid()) throw new Error(translate('templates.detail.accessChanged'))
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
    throw new Error(translate('templates.detail.fileNotReady'))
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
    throw new Error(translate('templates.detail.downloadExpired'))
  const response = await fetch(
    ticketUrl(ticket, translate('templates.detail.invalidDownloadUrl')),
    {
      credentials: 'omit',
      redirect: 'error',
    }
  )
  check()
  if (!response.ok) throw new Error(translate('templates.detail.fileReadFailed'))
  const reader = response.body?.getReader()
  if (!reader) throw new Error(translate('templates.detail.emptyFile'))
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      check()
      size += part.value.byteLength
      if (size > asset.sizeBytes) throw new Error(translate('templates.detail.fileTooLarge'))
      // Blob不接受共享缓冲区，复制流块以得到独立的ArrayBuffer。
      chunks.push(part.value.slice())
    }
  } finally {
    await reader.cancel()
  }
  const file = new File(chunks, ticket.filename, { type: templateMime })
  if (file.size !== asset.sizeBytes || (await fileSha256(file)) !== asset.sha256)
    throw new Error(translate('templates.detail.fileDigestMismatch'))
  check()
  return file
}
