import type { ImportedImage } from '@/modules/editor/pptist-cloud-import'
import type { PptistDocument } from '@/modules/editor/pptist-adapter'
import { advanceUpload, fileSha256, type AssetUpload } from '@/modules/shared/asset-upload'
import { pollWhile } from '@/modules/shared/wait-until'
import { mapLimit } from '@/modules/shared/concurrency'

// 云端素材统一通过 PNG 完整解码校验，保留透明区域。外链不能作为持久图片来源。
async function decodeImage(src: string) {
  if (!/^(data:image\/|blob:)/i.test(src)) throw new Error('请先将外链图片嵌入文稿。')
  const image = new Image()
  // 部分 PPTX 的 SVG 装饰图被解析器标成 PNG。按文件头修正解码类型，再由画布输出静态像素。
  const png = /^data:image\/png;base64,iVBORw0KGgo/i.test(src)
  image.src = /^data:image\/png;base64,PHN2Zy/i.test(src)
    ? src.replace('image/png', 'image/svg+xml')
    : src
  await image.decode()
  const width = image.naturalWidth,
    height = image.naturalHeight
  if (!width || !height || width * height > 64000000)
    throw new Error('图片尺寸无效或超出画布预算。')
  if (png) return { width, height, blob: await (await fetch(src)).blob() }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法读取图片画布。')
  ctx.drawImage(image, 0, 0)
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error('图片转换失败。'))),
      'image/png'
    )
  )
  return { width, height, blob }
}

export async function uploadCanvasImages(view: PptistDocument, workspaceId: string | null) {
  const sources = new Set<string>()
  for (const slide of view.slides) {
    if (slide.background?.type === 'image' && slide.background.image)
      sources.add(slide.background.image.src)
    for (const el of slide.elements) {
      if (el.type === 'image') sources.add(el.src)
      if (el.type === 'shape' && el.pattern) sources.add(el.pattern)
    }
  }
  const images = new Map<string, ImportedImage>()
  await mapLimit([...sources], 3, async (src) => {
    const { width, height, blob } = await decodeImage(src)
    const sha256 = await fileSha256(blob)
    const input: AssetUpload['input'] = {
      purpose: 'material',
      filename: 'slide-image.png',
      mimeType: 'image/png',
      sizeBytes: blob.size,
      sha256,
      workspaceId,
      visibility: workspaceId ? 'workspace' : 'private',
    }
    const record: AssetUpload = {
      input,
      createKey: crypto.randomUUID(),
      completeKey: crypto.randomUUID(),
    }
    const advance = () =>
      advanceUpload(record, blob, {
        persist: () => undefined,
        check: () => undefined,
        changedText: '图片内容已变化。',
        ...(workspaceId ? { workspaceId } : {}),
      })
    const result = await pollWhile(await advance(), advance, (s) => s.status === 'verifying', 60000)
    if (result.status !== 'ready' || !result.assetId)
      throw new Error('图片验证未完成，已保留本地画布。')
    images.set(src, {
      width,
      height,
      entry: {
        assetId: result.assetId,
        sha256,
        byteLength: blob.size,
        mediaType: 'image/png',
        role: 'image',
        licenseStatus: 'unconfirmed',
      },
    })
  })
  return images
}
