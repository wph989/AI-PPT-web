import type { DocumentModel, DocumentPage, DocWriteElement } from '@aippt/protocol/types'

/** 组合内对象也可携带来源，页面和对象共用的引用只计一次。 */
export function sourceBindings(page: DocumentPage) {
  const collect = (element: DocWriteElement): DocumentPage['sourceBindings'] => [
    ...element.sourceBindings,
    ...(element.kind === 'group' ? element.content.children.flatMap(collect) : []),
  ]
  return [
    ...new Map(
      [...page.sourceBindings, ...page.elements.flatMap(collect)].map((binding) => [
        binding.bindingId,
        binding,
      ])
    ).values(),
  ]
}

export function pageSourceCoverage(model: DocumentModel) {
  const pages = new Map(model.pages.map((page) => [page.slideId, page]))
  return model.slideOrder.map((id, index) => {
    const bindings = sourceBindings(pages.get(id)!).filter((binding) => binding.kind === 'citation')
    return { id, number: index + 1, count: bindings.length }
  })
}
