import type { DocumentModel, DocWriteElement } from '@aippt/protocol/types'

const elementText = (element: DocWriteElement): string =>
  element.kind === 'text'
    ? element.content.paragraphs
        .map((p) => p.runs.map((r) => (r.kind === 'text' ? r.text : '\n')).join(''))
        .join('\n')
    : element.kind === 'group'
      ? element.content.children.map(elementText).join('\n')
      : ''

/** 每页的纯文本，按页面标识索引。 */
export function pageTexts(model: DocumentModel) {
  return new Map(
    model.pages.map(
      (page) => [page.slideId, page.elements.map(elementText).filter(Boolean).join('\n')] as const
    )
  )
}
