import { translate } from './messages'
import type { DocumentModel, DownloadTicket } from '@aippt/protocol/types'
import { mapLimit } from '../shared/concurrency'
import { createScopedReader } from '../shared/resource-scope'
import {
  bytesToBase64,
  readVerifiedBytes,
  resourceConcurrency,
  type DownloadMessages,
} from '../shared/verified-download'

type FontEntry = DocumentModel['fontManifest'][number]

const messages: DownloadMessages = {
  ticket: translate('字体下载回执与固定资源不一致。'),
  address: translate('字体下载地址无效。'),
  response: translate('字体实际文件读取失败或大小不一致。'),
  length: translate('字体实际文件读取失败或大小不一致。'),
  body: translate('字体响应没有文件内容。'),
  overflow: translate('字体读取资格变化或超出登记大小。'),
  digest: translate('字体实际字节与不可变文件摘要不一致。'),
}

// FontFace属于浏览器全局集合；同名字形不同文件不能同时混用，否则一个预览会改变另一个画面。
const activeFaces = new Map<
  string,
  { sha256: string; face: FontFace; users: number; bytes: Uint8Array }
>()

/** 清单里的一项字体对应的浏览器字形：字重、样式，以及它在全局集合里的键。 */
function faceOf(font: FontEntry) {
  const weight = ['bold', 'boldItalic'].includes(font.faceStyle) ? 700 : 400
  const style = ['italic', 'boldItalic'].includes(font.faceStyle) ? 'italic' : 'normal'
  return { weight, style, key: `${font.fontFamily}\0${weight}\0${style}` }
}

/** html-to-image在独立SVG图像中渲染，不能继承document.fonts；须内嵌同一份已核验字节。 */
export function fontPreviewCss(model: Pick<DocumentModel, 'fontManifest'>): string {
  return model.fontManifest
    .map((font) => {
      const { weight, style, key } = faceOf(font)
      const loaded = activeFaces.get(key)
      if (!loaded || loaded.sha256 !== font.fileSha256 || font.embeddingPermission !== 'allowed')
        throw new Error(translate('固定字体尚未加载，不能生成正式预览。'))
      return `@font-face{font-family:${JSON.stringify(font.fontFamily)};font-style:${style};font-weight:${weight};src:url(data:font/ttf;base64,${bytesToBase64(loaded.bytes)})}`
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
  const manifest = new Map(model.resourceManifest.map((entry) => [entry.assetId, entry]))
  try {
    // 先把整份字体清单核对一遍，再开始读取：有一项不合格，就不必白读其余的。
    const pinned = new Map<string, string>()
    const fonts = model.fontManifest.map((font) => {
      const resource = font.fontAssetId ? manifest.get(font.fontAssetId) : undefined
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
        throw new Error(
          translate('字体“{value1}”缺少有效文件、许可或可用字形。', { value1: font.fontFamily })
        )
      const face = faceOf(font)
      if (
        font.axes.some(
          (axis) =>
            axis.tag !== 'wght' ||
            axis.default !== face.weight ||
            axis.minimum > face.weight ||
            axis.maximum < face.weight
        )
      )
        throw new Error(translate('字体变量轴不能映射到已固定的原生字形。'))
      // 同一字形只能对应一份文件：别的预览正在用另一份，或这份清单自己就给了两份，都不能加载。
      const occupied = activeFaces.get(face.key)?.sha256 ?? pinned.get(face.key)
      if (occupied && occupied !== resource.sha256)
        throw new Error(
          translate('字体“{value1}”的其他文件版本正在使用，请先关闭该预览。', {
            value1: font.fontFamily,
          })
        )
      pinned.set(face.key, resource.sha256)
      return { font, resource, ...face }
    })
    if (!valid()) throw new Error(translate('字体读取资格已变化。'))
    // 每个消费者都重新取得授权票据并校验字节；只共享已验证的浏览器实例，不跨账号缓存凭证。
    const files = await mapLimit(fonts, resourceConcurrency, async ({ resource }) => {
      const { data } = await read<DownloadTicket>(
        `/assets/${resource.assetId}/download`,
        'DownloadTicket',
        'asset.download'
      )
      return readVerifiedBytes(data, resource, valid, messages)
    })
    // 字节可以一起读，写进浏览器全局集合必须逐个来：每一步都按当时的占用情况重新判断。
    for (const [index, { font, resource, weight, style, key }] of fonts.entries()) {
      const hash = resource.sha256
      let loaded = activeFaces.get(key)
      if (loaded && loaded.sha256 !== hash)
        throw new Error(translate('字体文件版本已被另一个预览占用。'))
      if (!loaded) {
        const face = new FontFace(font.fontFamily, files[index], {
          weight: String(weight),
          style,
          ...(font.axes.length ? { variationSettings: `"wght" ${weight}` } : {}),
        })
        await face.load()
        if (!valid()) throw new Error(translate('字体加载期间访问资格已变化。'))
        // 异步解码期间可能已有另一个预览注册；第二次核对后才写全局集合。
        loaded = activeFaces.get(key)
        if (loaded && loaded.sha256 !== hash)
          throw new Error(translate('字体文件版本已被另一个预览占用。'))
        if (!loaded) {
          document.fonts.add(face)
          loaded = { sha256: hash, face, users: 0, bytes: files[index] }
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
    if (!valid()) throw new Error(translate('字体读取资格已变化。'))
    for (const release of releases) register(release)
  } catch (error) {
    for (const release of releases) release()
    throw error
  }
}
