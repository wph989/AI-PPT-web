import type { DocumentModel, DownloadTicket } from '@aippt/protocol/types'
import { createScopedReader } from '../shared/resource-scope'

// FontFace属于浏览器全局集合；同名字形不同文件不能同时混用，否则一个预览会改变另一个画面。
const activeFaces = new Map<
  string,
  { sha256: string; face: FontFace; users: number; bytes: Uint8Array }
>()

/** html-to-image在独立SVG图像中渲染，不能继承document.fonts；须内嵌同一份已核验字节。 */
export function fontPreviewCss(model: Pick<DocumentModel, 'fontManifest'>): string {
  return model.fontManifest
    .map((font) => {
      const weight = ['bold', 'boldItalic'].includes(font.faceStyle) ? 700 : 400
      const style = ['italic', 'boldItalic'].includes(font.faceStyle) ? 'italic' : 'normal'
      const loaded = activeFaces.get(`${font.fontFamily}\0${weight}\0${style}`)
      if (!loaded || loaded.sha256 !== font.fileSha256 || font.embeddingPermission !== 'allowed')
        throw new Error('固定字体尚未加载，不能生成正式预览。')
      const encoded: string[] = []
      // 分块长度为3的倍数，既避免展开大字体导致栈溢出，又保证base64中间不出现padding。
      for (let offset = 0; offset < loaded.bytes.length; offset += 24576)
        encoded.push(btoa(String.fromCharCode(...loaded.bytes.subarray(offset, offset + 24576))))
      return `@font-face{font-family:${JSON.stringify(font.fontFamily)};font-style:${style};font-weight:${weight};src:url(data:font/ttf;base64,${encoded.join('')})}`
    })
    .join('\n')
}

/** 只加载文稿固定且许可已核验的字节；不把系统已安装同名字体当作资源核验。 */
export async function loadDocumentFonts(
  model: DocumentModel,
  valid: () => boolean,
  register: (release: () => void) => void,
  workspaceId?: string
): Promise<void> {
  const releases: Array<() => void> = []
  const read = createScopedReader(valid, workspaceId)
  try {
    for (const font of model.fontManifest) {
      if (!valid()) throw new Error('字体读取资格已变化。')
      const resource = model.resourceManifest.find((entry) => entry.assetId === font.fontAssetId)
      if (
        font.status !== 'available' ||
        font.embeddingPermission !== 'allowed' ||
        !resource ||
        resource.role !== 'font' ||
        resource.licenseStatus !== 'confirmed' ||
        resource.sha256 !== font.fileSha256 ||
        resource.byteLength <= 0 ||
        font.faceIndex !== 0 ||
        !font.fontVersion ||
        !/^[\p{L}\p{N}\s,_-]+$/u.test(font.fontFamily)
      )
        throw new Error(`字体“${font.fontFamily}”缺少有效文件、许可或可用字形。`)
      const weight = ['bold', 'boldItalic'].includes(font.faceStyle) ? 700 : 400
      const style = ['italic', 'boldItalic'].includes(font.faceStyle) ? 'italic' : 'normal'
      if (
        font.axes.some(
          (axis) =>
            axis.tag !== 'wght' ||
            axis.default !== weight ||
            axis.minimum > weight ||
            axis.maximum < weight
        )
      )
        throw new Error('字体变量轴不能映射到已固定的原生字形。')
      const key = `${font.fontFamily}\0${weight}\0${style}`
      if (activeFaces.has(key) && activeFaces.get(key)!.sha256 !== resource.sha256)
        throw new Error(`字体“${font.fontFamily}”的其他文件版本正在使用，请先关闭该预览。`)
      const { data } = await read<DownloadTicket>(
        `/assets/${resource.assetId}/download`,
        'DownloadTicket',
        'asset.download'
      )
      if (
        !valid() ||
        data.assetId !== resource.assetId ||
        data.sha256 !== resource.sha256 ||
        Date.parse(data.expiresAt) <= Date.now()
      )
        throw new Error('字体下载回执与固定资源不一致。')
      const url = new URL(data.url, location.origin)
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
        throw new Error('字体下载地址无效。')
      const response = await fetch(url, { credentials: 'omit', redirect: 'error' })
      if (
        !response.ok ||
        (response.headers.has('content-length') &&
          Number(response.headers.get('content-length')) !== resource.byteLength)
      )
        throw new Error('字体实际文件读取失败或大小不一致。')
      const reader = response.body?.getReader()
      if (!reader) throw new Error('字体响应没有文件内容。')
      const chunks: Uint8Array[] = []
      let size = 0
      try {
        for (;;) {
          const part = await reader.read()
          if (part.done) break
          size += part.value.byteLength
          if (!valid() || size > resource.byteLength)
            throw new Error('字体读取资格变化或超出登记大小。')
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
      const hash = Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
        (byte) => byte.toString(16).padStart(2, '0')
      ).join('')
      if (!valid() || size !== resource.byteLength || hash !== resource.sha256)
        throw new Error('字体实际字节与不可变文件摘要不一致。')
      // 每个消费者都重新取得授权票据并校验字节；只共享已验证的浏览器实例，不跨账号缓存凭证。
      let loaded = activeFaces.get(key)
      if (loaded && loaded.sha256 !== hash) throw new Error('字体文件版本已被另一个预览占用。')
      if (!loaded) {
        const face = new FontFace(font.fontFamily, bytes, {
          weight: String(weight),
          style,
          ...(font.axes.length ? { variationSettings: `"wght" ${weight}` } : {}),
        })
        await face.load()
        if (!valid()) throw new Error('字体加载期间访问资格已变化。')
        // 异步解码期间可能已有另一个预览注册；第二次核对后才写全局集合。
        loaded = activeFaces.get(key)
        if (loaded && loaded.sha256 !== hash) throw new Error('字体文件版本已被另一个预览占用。')
        if (!loaded) {
          document.fonts.add(face)
          loaded = { sha256: hash, face, users: 0, bytes }
          activeFaces.set(key, loaded)
        }
      }
      loaded.users++
      const entry = loaded
      let released = false
      releases.push(() => {
        if (released) return
        released = true
        if (--entry.users === 0) {
          document.fonts.delete(entry.face)
          activeFaces.delete(key)
        }
      })
    }
    if (!valid()) throw new Error('字体读取资格已变化。')
    for (const release of releases) register(release)
  } catch (error) {
    for (const release of releases) release()
    throw error
  }
}
