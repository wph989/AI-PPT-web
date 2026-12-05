import { translate } from './messages'
import type {
  DocumentModel,
  DocumentOperationReceipt,
  ImageSelection,
  ImageSelectionInput,
  ImageSelectionApplicationInput,
} from '@aippt/protocol/types'
import { canonicalJson } from '@aippt/protocol/json'
import { indexElements } from '@aippt/protocol/model'
import { api, ApiError } from '../shared/api'

/** 固定插入页和顶层锚点；等待网络期间不得把原操作悄悄移到用户后来选择的页面。 */
export function createImageInsertion(
  model: DocumentModel,
  slideId: string,
  altText: string
): ImageSelectionApplicationInput {
  const page = model.pages.find((item) => item.slideId === slideId)
  if (!page) throw new Error(translate('knowledge.detail.chooseExistingPage'))
  const afterElementId = page.elementOrder[page.elementOrder.length - 1] ?? null
  const anchor = page.elements.find((element) => element.elementId === afterElementId)
  if (afterElementId && !anchor)
    throw new Error(translate('knowledge.detail.incompleteObjectOrder'))
  return {
    slideId,
    elementId: crypto.randomUUID(),
    afterElementId,
    altText,
    basis: {
      contentRevision: model.contentRevision,
      structureRevision: model.structureRevision,
      environmentRevision: model.environmentRevision,
      elementRevisions: anchor
        ? [{ elementId: anchor.elementId, elementRevision: anchor.elementRevision }]
        : [],
    },
    // 插图是独立的一笔操作，不借用尚在其他窗口排队的编辑器因果序列。
    manualContext: {
      clientInstanceId: crypto.randomUUID(),
      clientSequence: 1,
      undoGroupId: crypto.randomUUID(),
    },
  }
}

/** 固定目标及父组修订，避免等待下载期间覆盖另一窗口对同一图片或组的修改。 */
export function createImageReplacement(
  model: DocumentModel,
  slideId: string,
  elementId: string,
  altText: string
): ImageSelectionApplicationInput {
  const indexed = indexElements(model)
  let entry = indexed.get(elementId)
  if (entry?.page.slideId !== slideId || entry.element.kind !== 'image')
    throw new Error(translate('knowledge.detail.chooseExistingImage'))
  const elementRevisions = []
  while (entry) {
    if (entry.element.protection.content) throw new Error(translate('knowledge.detail.imageLocked'))
    elementRevisions.push({
      elementId: entry.element.elementId,
      elementRevision: entry.element.elementRevision,
    })
    entry = entry.parent ? indexed.get(entry.parent.elementId) : undefined
  }
  return {
    slideId,
    altText,
    elementId,
    afterElementId: null,
    manualContext: {
      clientInstanceId: crypto.randomUUID(),
      clientSequence: 1,
      undoGroupId: crypto.randomUUID(),
    },
    basis: {
      contentRevision: model.contentRevision,
      structureRevision: model.structureRevision,
      environmentRevision: model.environmentRevision,
      elementRevisions,
    },
  }
}

export async function insertSelectedImage(
  selection: ImageSelection,
  input: ImageSelectionApplicationInput,
  valid: () => boolean,
  purpose: ImageSelectionInput['purpose'] = 'insert'
): Promise<DocumentOperationReceipt> {
  const check = () => {
    if (!valid()) throw new Error(translate('knowledge.detail.imageAccessChanged'))
  }
  check()
  let receipt: DocumentOperationReceipt
  try {
    receipt = (
      await api.request<DocumentOperationReceipt>(`/document-operations/${selection.operationId}`, {
        schema: 'DocumentOperationReceipt',
      })
    ).data
  } catch (failure) {
    if (!(failure instanceof ApiError) || failure.status !== 404) throw failure
    check()
    receipt = (
      await api.request<DocumentOperationReceipt>(`/image-selections/${selection.id}/application`, {
        method: 'POST',
        body: input,
        schema: 'DocumentOperationReceipt',
      })
    ).data
  }
  check()
  if (
    receipt.operationId !== selection.operationId ||
    receipt.deckId !== selection.deckId ||
    receipt.origin !== 'manual' ||
    receipt.inputRevision !== input.basis.contentRevision ||
    canonicalJson(receipt.manualContext) !== canonicalJson(input.manualContext)
  )
    throw new Error(translate('knowledge.detail.imageReceiptMismatch'))
  if (receipt.status === 'committed') {
    const change = receipt.normalizedChanges[0]
    if (purpose === 'replace') {
      if (
        receipt.normalizedChanges.length !== 1 ||
        change?.kind !== 'setImage' ||
        change.elementId !== input.elementId ||
        change.content.assetId !== selection.assetId ||
        change.content.altText !== input.altText
      )
        throw new Error(translate('knowledge.detail.replacementReceiptMismatch'))
      return receipt
    }
    const element = change?.kind === 'createElements' ? change.elements[0] : undefined
    if (
      receipt.normalizedChanges.length !== 1 ||
      change?.kind !== 'createElements' ||
      change.slideId !== input.slideId ||
      change.parentId !== null ||
      change.afterElementId !== input.afterElementId ||
      change.elements.length !== 1 ||
      element?.elementId !== input.elementId ||
      element.kind !== 'image' ||
      element.content.assetId !== selection.assetId ||
      element.content.altText !== input.altText
    )
      throw new Error(translate('knowledge.detail.imageTargetMismatch'))
  }
  return receipt
}
