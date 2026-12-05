import { translate } from './messages'
import { toBlob } from 'html-to-image'
import { fontPreviewCss } from '../editor/font-resources'
import type { GeneratedPageDraft, PageRenderManifest } from '@aippt/protocol/types'
import {
  pageAdapterVersion,
  pageRendererVersion,
  PageConversionError,
  type ConvertedPage,
} from './page-conversion'

/** 与公开协议的JSON规范化规则保持一致；不依赖JSONB键序、本地语言排序或浮点取整。 */
export function canonicalPageJson(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return JSON.stringify(value)
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalPageJson).join(',')}]`
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalPageJson(record[key])}`)
      .join(',')}}`
  }
  throw new TypeError(translate('页面摘要只能包含有限JSON值'))
}
export async function previewSha256(bytes: BufferSource): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
    n.toString(16).padStart(2, '0')
  ).join('')
}
export async function validateDraftDigests(draft: GeneratedPageDraft): Promise<void> {
  const encoder = new TextEncoder()
  const { environmentHash, fontManifestHash, resourceManifestHash, ...environment } =
    draft.environment
  const hashes = await Promise.all([
    previewSha256(encoder.encode(draft.svgMarkup)),
    previewSha256(encoder.encode(canonicalPageJson(environment))),
    previewSha256(encoder.encode(canonicalPageJson(environment.fontManifest))),
    previewSha256(encoder.encode(canonicalPageJson(environment.resourceManifest))),
    previewSha256(
      encoder.encode(
        canonicalPageJson(
          Object.fromEntries(Object.entries(draft).filter(([key]) => key !== 'draftHash'))
        )
      )
    ),
  ])
  if (
    hashes.some(
      (hash, i) =>
        hash !==
        [draft.svgSha256, environmentHash, fontManifestHash, resourceManifestHash, draft.draftHash][
          i
        ]
    )
  )
    throw new PageConversionError([
      {
        code: 'SEMANTIC_MISMATCH',
        localKey: null,
        field: 'draftHash',
        get message() {
          return translate('草稿或固定环境摘要不一致，请重新读取草稿。')
        },
      },
    ])
}
export async function capturePagePreview(
  node: HTMLElement,
  draft: GeneratedPageDraft,
  converted: ConvertedPage
): Promise<{ blob: Blob; manifest: PageRenderManifest }> {
  // 截取固定尺寸的PPTist对象DOM，不截图缩略图缩放壳，也不渲染模型原始SVG。
  if (
    !node.isConnected ||
    Math.abs(node.offsetWidth - converted.width) > 1 ||
    Math.abs(node.offsetHeight - converted.height) > 1
  )
    throw new Error(translate('页面渲染尺寸尚未就绪'))
  await document.fonts.ready
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  )
  const blob = await toBlob(node, {
    width: converted.width,
    height: converted.height,
    pixelRatio: 2,
    skipAutoScale: true,
    backgroundColor: '#ffffff',
    skipFonts: true,
    fontEmbedCSS: fontPreviewCss(draft.environment),
    cacheBust: false,
    style: { transform: 'none', position: 'relative', top: '0', left: '0' },
  })
  if (!blob || blob.type !== 'image/png' || !blob.size)
    throw new Error(translate('页面PNG预览未生成'))
  const [pageSha256, pngSha] = await Promise.all([
    previewSha256(new TextEncoder().encode(canonicalPageJson(converted.page))),
    previewSha256(await blob.arrayBuffer()),
  ])
  return {
    blob,
    manifest: {
      adapterVersion: pageAdapterVersion,
      rendererVersion: pageRendererVersion,
      capabilityVersion: draft.capabilityVersion,
      pageSha256,
      environmentHash: draft.environment.environmentHash,
      fontManifestHash: draft.environment.fontManifestHash,
      resourceManifestHash: draft.environment.resourceManifestHash,
      previewSha256: pngSha,
    },
  }
}
