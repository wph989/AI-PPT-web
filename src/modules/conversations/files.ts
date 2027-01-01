import type { SourceDocument, SourceVersionList } from '@aippt/protocol/types'
import { advanceUpload, fileSha256, type AssetUpload } from '@/modules/shared/asset-upload'
import { api } from '@/modules/shared/api'
import { pollWhile } from '@/modules/shared/wait-until'
import type { ChatFile } from './options'

export async function attachDocument(doc: SourceDocument, workspaceId?: string): Promise<ChatFile> {
  let cursor: string | null = null
  do {
    const query = new URLSearchParams({ limit: '100' })
    if (cursor) query.set('cursor', cursor)
    const page: SourceVersionList = (
      await api.request<SourceVersionList>(`/source-documents/${doc.id}/versions?${query}`, {
        schema: 'SourceVersionList',
        workspaceId,
      })
    ).data
    const version = page.items.find(
      (v) =>
        v.sourceId === doc.id && v.id === doc.currentVersionId && v.active && v.state === 'ready'
    )
    if (version) return { assetId: version.assetId, filename: version.assetName }
    cursor = page.nextCursor
  } while (cursor)
  throw new Error('当前资料版本不可用，请刷新后重选。')
}

export const fileTypes: Record<string, string> = {
  csv: 'text/csv',
  png: 'image/png',
  txt: 'text/plain',
  md: 'text/markdown',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

export const isImageName = (name: string) => /\.(png|jpe?g|webp)$/i.test(name)

// 用弱引用保存本地预览，草稿、历史和重发载荷仅包含服务端的文件身份。
export const localPreviews = new WeakMap<ChatFile, File>()
async function normalizeImage(source: File, check: () => void) {
  const bitmap = await createImageBitmap(source).catch(() => {
    throw new Error('无法打开图片，请检查文件内容。')
  })
  try {
    if (bitmap.width * bitmap.height > 48000000) throw new Error('图片像素过多，请先裁剪。')
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('无法处理图片，请重新加载。')
    // 仅上传重绘的画面，去除 EXIF 位置信息并限制高分辨率截图占用的模型上下文。
    for (let scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height)); ; scale *= 0.8) {
      check()
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw new Error('无法处理图片，请尝试其他文件。')
      if (blob.size <= 4 * 1024 * 1024)
        return new File([blob], source.name.replace(/\.[^.]+$/, '.png'), { type: 'image/png' })
    }
  } finally {
    bitmap.close()
  }
}

export async function uploadAttachment(source: File, check: () => void): Promise<ChatFile> {
  const picture = isImageName(source.name)
  if (!source.size || source.size > 16 * 1024 * 1024)
    throw new Error('请选择不超过 16 MB 的非空文件。')
  const file = picture ? await normalizeImage(source, check) : source
  check()
  const ext = file.name.split('.').at(-1)?.toLowerCase() ?? ''
  const mimeType = Object.hasOwn(fileTypes, ext) ? fileTypes[ext] : undefined
  if (!mimeType)
    throw new Error('请选择 TXT、Markdown、CSV、PDF、DOCX、PPTX、PNG、JPEG 或 WebP 文件。')
  const purpose = picture ? 'material' : 'source'
  const sha256 = await fileSha256(file)
  check()
  // 通用附件默认属于本人。团队上下文只从已共享的资料中选择，避免把私有文件意外公开。
  const record: AssetUpload = {
    input: {
      purpose,
      filename: file.name,
      mimeType,
      sizeBytes: file.size,
      sha256,
      visibility: 'private',
      workspaceId: null,
    },
    createKey: crypto.randomUUID(),
    completeKey: crypto.randomUUID(),
  }
  const advance = () =>
    advanceUpload(record, file, {
      check,
      persist: check,
      purpose,
      changedText: '文件已变化，请重新选择。',
    })
  const result = await pollWhile(
    await advance(),
    advance,
    (value) => value.status === 'verifying',
    45000
  )
  check()
  if (result.status !== 'ready' || !result.assetId)
    throw new Error(result.failure?.message ?? '文件尚未就绪，请重试。')
  const attachment = { assetId: result.assetId, filename: file.name }
  if (picture) localPreviews.set(attachment, file)
  return attachment
}
