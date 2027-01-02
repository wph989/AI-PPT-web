import type { DocumentModel, ProposalPreview } from '@aippt/protocol/types'

// 以服务端的页序和试算画面为准。删除页只有原图，换模板时候选页使用新的母版和字体。
export function proposalSlides(source: DocumentModel, preview: ProposalPreview, en: boolean) {
  const { structure, environment } = preview
  const before = structure?.beforeSlideOrder ?? source.slideOrder
  const after = structure?.afterSlideOrder ?? source.slideOrder
  const removed = structure?.removedPages ?? []
  const {
    pageSize,
    theme,
    templateRef,
    resourceManifest,
    fontManifest,
    masterBindings,
    layoutBindings,
  } = environment
  const candidate: DocumentModel = {
    ...source,
    pageSize,
    theme,
    templateRef,
    resourceManifest,
    fontManifest,
    masterBindings,
    layoutBindings,
    pages: preview.pages.map((entry) => entry.page),
    slideOrder: preview.pages.map((entry) => entry.page.slideId),
  }
  const label = (n: number) => (en ? 'Slide ' + n : '第 ' + n + ' 页')
  const pages = preview.pages.map(({ page }) => {
    const id = page.slideId
    const original = before.indexOf(id) + 1
    const position = after.indexOf(id) + 1
    const name = label(position)
    return {
      id,
      original,
      removed: false,
      label: !original
        ? (en ? 'New · ' : '新增 · ') + name
        : original === position
          ? name
          : label(original) + ' → ' + name,
    }
  })
  for (const { page } of removed) {
    const id = page.slideId
    const original = before.indexOf(id) + 1
    pages.push({
      id,
      original,
      removed: true,
      label: (en ? 'Will delete · ' : '将删除 · ') + label(original),
    })
  }
  if (!pages.length || pages.some((p) => (p.removed ? !p.original : !after.includes(p.id))))
    throw new Error(
      en ? 'The slide order changed. Reload the preview.' : '页面已变化，请重新读取预览。'
    )
  const deleted = new Map(removed.map(({ page }) => [page.slideId, page]))
  return {
    source: removed.length
      ? { ...source, pages: source.pages.map((page) => deleted.get(page.slideId) ?? page) }
      : source,
    candidate,
    pages,
    total: after.length,
  }
}
