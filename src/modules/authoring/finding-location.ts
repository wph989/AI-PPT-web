import { translate } from './messages'
import type { DocumentModel, Finding } from '@aippt/protocol/types'
import { indexElements } from '@aippt/protocol/model'

export function firstFindingTarget(finding: Finding, model: DocumentModel) {
  const pageId = finding.target.pageIds![0]
  const elements = indexElements(model)
  // 多页检查先打开首个位置，仅选该页对象，避免跨页选择污染编辑器状态。
  const objectIds = (finding.target.objectIds ?? []).filter(
    (id) => elements.get(id)?.page.slideId === pageId
  )
  return { pageId, objectIds }
}

export function findingLocation(
  finding: Finding,
  model?: DocumentModel,
  versionId?: string,
  stale = false
) {
  if (
    stale ||
    finding.inputVersionId !== versionId ||
    (model && finding.basis.contentRevision !== model.contentRevision)
  )
    return {
      get label() {
        return translate('旧版本结果，请重新检查')
      },
      available: false,
    }
  if (finding.target.scope === 'deck')
    return {
      get label() {
        return translate('整份文稿')
      },
      available: false,
    }
  if (!model)
    return {
      get label() {
        return translate('等待当前正文')
      },
      available: false,
    }
  const pages = finding.target.pageIds ?? []
  const objects = finding.target.objectIds ?? []
  const elements = indexElements(model)
  const valid =
    pages.length > 0 &&
    pages.every((id) => model.slideOrder.includes(id)) &&
    objects.every((id) => elements.has(id) && pages.includes(elements.get(id)!.page.slideId))
  if (!valid)
    return {
      get label() {
        return translate('目标已变化，请重新检查')
      },
      available: false,
    }
  return {
    label: `${pages.map((id) => translate('第 {value1} 页', { value1: model.slideOrder.indexOf(id) + 1 })).join('、')}${objects.length ? translate(' · {value1} 个对象', { value1: objects.length }) : ''}`,
    available: true,
  }
}
