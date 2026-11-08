import type { DocumentModel, DownloadTicket } from '@aippt/protocol/types'
import { api } from '../shared/api'

/** 私有图片只在当前授权工作台驻留；签名URL和实际字节均不进入永久文稿或离线草稿。 */
export async function loadEditorImages(
  model: DocumentModel,
  valid: () => boolean,
  register: (url: string) => void,
  output: 'object-url' | 'data-url' = 'object-url'
): Promise<Map<string, string>> {
  const sources = new Map<string, string>()
  const ids = [
    ...new Set(
      model.pages.flatMap((page) =>
        page.elements.flatMap((element) =>
          element.kind === 'image' ? [element.content.assetId] : []
        )
      )
    ),
  ]
  for (const id of ids) {
    if (!valid()) throw new Error('文稿访问资格已变化。')
    const resource = model.resourceManifest.find((entry) => entry.assetId === id)
    if (!resource || !['image/png', 'image/jpeg'].includes(resource.mediaType))
      throw new Error('图片尚未登记或格式尚未完成验证。')
    const { data } = await api.request<DownloadTicket>(`/assets/${id}/download`, {
      schema: 'DownloadTicket',
    })
    if (!valid()) throw new Error('文稿访问资格已变化。')
    if (
      data.assetId !== id ||
      data.sha256 !== resource.sha256 ||
      Date.parse(data.expiresAt) <= Date.now()
    )
      throw new Error('图片下载回执与文稿资源不一致。')
    const url = new URL(data.url, location.origin)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
      throw new Error('图片下载地址无效。')
    const response = await fetch(url, { credentials: 'omit', redirect: 'error' })
    if (!response.ok) throw new Error('图片读取失败，请重新打开编辑器。')
    if (
      response.headers.has('content-length') &&
      Number(response.headers.get('content-length')) !== resource.byteLength
    )
      throw new Error('图片文件大小不一致。')
    // 流式限定到登记字节数，不能在核对前读取不受限的远端响应。
    const reader = response.body?.getReader()
    if (!reader) throw new Error('图片响应没有文件内容。')
    const chunks: Uint8Array[] = []
    let size = 0
    try {
      let reading = true
      while (reading) {
        const part = await reader.read()
        if (part.done) {
          reading = false
          continue
        }
        size += part.value.byteLength
        if (!valid() || size > resource.byteLength)
          throw new Error('图片读取资格变化或超出登记大小。')
        chunks.push(part.value)
      }
    } finally {
      await reader.cancel()
    }
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.length
    }
    const sha256 = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      (byte) => byte.toString(16).padStart(2, '0')
    ).join('')
    if (!valid() || size !== resource.byteLength || sha256 !== resource.sha256)
      throw new Error('图片实际文件与不可变资产摘要不一致。')
    let source: string
    if (output === 'data-url') {
      // PptxGenJS按路径后缀推断MIME，Blob UUID会变成非法图片类型；只编码已核验的原字节。
      const chunks: string[] = []
      for (let start = 0; start < bytes.length; start += 32768)
        chunks.push(String.fromCharCode(...bytes.subarray(start, start + 32768)))
      source = `data:${resource.mediaType};base64,${btoa(chunks.join(''))}`
    } else {
      source = URL.createObjectURL(new Blob([bytes], { type: resource.mediaType }))
      register(source)
    }
    sources.set(id, source)
  }
  return sources
}
