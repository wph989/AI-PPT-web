import { createApp, h } from 'vue'
import NativePagePreview from '../src/modules/authoring/NativePagePreview.vue'
import { convertPageDraft, draftDocument } from '../src/modules/authoring/page-conversion'
import { loadDocumentFonts } from '../src/modules/editor/font-resources'
import type { GeneratedPageDraft } from '@aippt/protocol/types'

/** 只消费公开生成产物，隔离比较后端反向SVG与固定PPTist；测试不跨仓导入服务端实现。 */
export async function mountPageSvgProof(draft: GeneratedPageDraft) {
  const releases: Array<() => void> = []
  await loadDocumentFonts(
    draftDocument(draft),
    () => true,
    (release) => releases.push(release)
  )
  const root = document.createElement('div')
  root.style.cssText = 'position:fixed;inset:0;z-index:99999;background:white;overflow:auto'
  const source = document.createElement('div')
  source.id = 'svg-proof-source'
  source.style.cssText = `width:${draft.environment.pageSize.width}px;height:${draft.environment.pageSize.height}px`
  // 这是本地固定的公共验收夹具，不属于产品路径；先经过同一安全转换器核验。
  const converted = convertPageDraft(draft)
  source.innerHTML = draft.svgMarkup
  const native = document.createElement('div')
  native.id = 'svg-proof-native'
  native.style.width = `${converted.width}px`
  root.append(source, native)
  document.body.append(root)
  const app = createApp({
    render: () => h(NativePagePreview, { page: converted, label: '真实字体原生预览' }),
  })
  app.mount(native)
  return () => {
    app.unmount()
    releases.forEach((release) => release())
    root.remove()
  }
}
