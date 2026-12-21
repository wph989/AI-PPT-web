import type { DocumentModel } from '@aippt/protocol/types'
import { loadDocumentFonts } from './font-resources'
import { loadEditorImages } from './image-resources'

export interface DocumentResources {
  /** 图片资产到可显示地址的对应。 */
  images: Map<string, string>
  /** 把字体和图片地址交还给浏览器；重复调用没有效果。 */
  release(): void
}

interface ResourceOptions {
  /** 图片以什么形式交给画面：默认是当前页面内有效的对象地址；生成文件时须内嵌为 data 地址。 */
  images?: 'object-url' | 'data-url'
  /** 字体属于团队范围时带上团队。 */
  workspaceId?: string
}

/**
 * 读取一份正文显示所需的字体和图片。两组互不依赖，一起读；都收束之后才处理失败，
 * 迟到的那一组也能完整释放，不会留下没人持有的字体或图片地址。
 * 读到之后归调用方持有：不再显示时调用 release；读完发现 valid 已不成立，这批资源不能再用，同样先 release。
 */
export async function loadDocumentResources(
  model: DocumentModel,
  valid: () => boolean,
  options: ResourceOptions = {}
): Promise<DocumentResources> {
  const fonts: (() => void)[] = [],
    urls: string[] = []
  const release = () => {
    fonts.splice(0).forEach((drop) => drop())
    urls.splice(0).forEach((url) => URL.revokeObjectURL(url))
  }
  const [fontResult, imageResult] = await Promise.allSettled([
    loadDocumentFonts(model, valid, (drop) => fonts.push(drop), options.workspaceId),
    loadEditorImages(model, valid, (url) => urls.push(url), options.images, options.workspaceId),
  ])
  if (fontResult.status === 'rejected' || imageResult.status === 'rejected') {
    release()
    throw fontResult.status === 'rejected'
      ? fontResult.reason
      : (imageResult as PromiseRejectedResult).reason
  }
  return { images: imageResult.value, release }
}
