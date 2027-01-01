import { translate } from './messages'
import type { DocumentModel, DownloadTicket } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { mapLimit } from '../shared/concurrency'
import {
  bytesToBase64,
  readVerifiedBytes,
  resourceConcurrency,
  type DownloadMessages,
} from '../shared/verified-download'

const messages: DownloadMessages = {
  ticket: translate('图片下载回执与文稿资源不一致。'),
  address: translate('图片下载地址无效。'),
  response: translate('图片读取失败，请重新打开编辑器。'),
  length: translate('图片文件大小不一致。'),
  body: translate('图片响应没有文件内容。'),
  overflow: translate('图片读取资格变化或超出登记大小。'),
  digest: translate('图片实际文件与不可变资产摘要不一致。'),
}

/** 私有图片只在当前授权工作台驻留；签名URL和实际字节均不进入永久文稿或离线草稿。 */
export async function loadEditorImages(
  model: DocumentModel,
  valid: () => boolean,
  register: (url: string) => void,
  output: 'object-url' | 'data-url' = 'object-url',
  workspaceId?: string
): Promise<Map<string, string>> {
  const manifest = new Map(model.resourceManifest.map((entry) => [entry.assetId, entry]))
  const ids = new Set(
    model.pages.flatMap((page) => [
      ...(page.background?.kind === 'image' ? [page.background.assetId] : []),
      ...page.elements.flatMap((element) =>
        element.kind === 'image'
          ? [element.content.assetId]
          : element.kind === 'shape' && element.style.fill?.kind === 'image'
            ? [element.style.fill.assetId]
            : []
      ),
    ])
  )
  // 先把用到的图片整体核对一遍登记，再开始读取：有一张不合格，就不必白读其余的。
  const resources = [...ids].map((id) => {
    const resource = manifest.get(id)
    if (!resource || !['image/png', 'image/jpeg'].includes(resource.mediaType))
      throw new Error(translate('图片尚未登记或格式尚未完成验证。'))
    return resource
  })
  const sources = new Map<string, string>()
  await mapLimit(resources, resourceConcurrency, async (resource) => {
    if (!valid()) throw new Error(translate('文稿访问资格已变化。'))
    const { data } = await api.request<DownloadTicket>(`/assets/${resource.assetId}/download`, {
      schema: 'DownloadTicket',
      ...(workspaceId ? { workspaceId } : {}),
    })
    if (!valid()) throw new Error(translate('文稿访问资格已变化。'))
    const bytes = await readVerifiedBytes(data, resource, valid, messages)
    let source: string
    if (output === 'data-url') {
      // PptxGenJS按路径后缀推断MIME，Blob UUID会变成非法图片类型；只编码已核验的原字节。
      source = `data:${resource.mediaType};base64,${bytesToBase64(bytes)}`
    } else {
      source = URL.createObjectURL(new Blob([bytes], { type: resource.mediaType }))
      register(source)
    }
    sources.set(resource.assetId, source)
  })
  return sources
}
