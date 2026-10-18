import { afterEach, expect, it, vi } from 'vitest'
import type { DocWriteImageElement, ImageSelection } from '@aippt/protocol/types'
import { draftFixture } from '../../../tests/page-draft-fixture'
import { api } from '../shared/api'
import { createImageReplacement, insertSelectedImage } from './image-insertion'

afterEach(() => vi.restoreAllMocks())

function fixture() {
  const f = draftFixture(),
    model = f.workspace.documentModel
  const page = structuredClone(f.envelope.draft.semanticPage)
  model.pages = [page]
  model.slideOrder = [page.slideId]
  const image: DocWriteImageElement = {
    ...page.elements[0]!,
    kind: 'image',
    content: {
      assetId: crypto.randomUUID(),
      sourceWidth: 100,
      sourceHeight: 50,
      fit: 'cover',
      crop: { left: 0, right: 0, top: 0, bottom: 0 },
      altText: '原图',
      attribution: {
        sourceVersionId: null,
        sourceUrl: null,
        credit: '',
        license: '',
        licenseConfirmed: false,
      },
    },
  }
  page.elements = [image]
  page.elementOrder = [image.elementId]
  return { model, page, image }
}

it('组内图片固定自身与父组基准，父组锁定或跨页目标不能发包', () => {
  const { model, page, image } = fixture(),
    groupId = crypto.randomUUID()
  image.parentId = groupId
  const parent = {
    ...image,
    kind: 'group' as const,
    elementId: groupId,
    parentId: null,
    content: {
      coordinateSpace: { x: 0, y: 0, width: 720, height: 405 },
      children: [image],
      childOrder: [image.elementId],
    },
  }
  page.elements = [parent]
  page.elementOrder = [groupId]
  const input = createImageReplacement(model, page.slideId, image.elementId, '新图')
  expect(input.elementId).toBe(image.elementId)
  expect(input.afterElementId).toBeNull()
  expect(input.basis.elementRevisions).toEqual([
    { elementId: image.elementId, elementRevision: image.elementRevision },
    { elementId: groupId, elementRevision: parent.elementRevision },
  ])
  expect(() => createImageReplacement(model, crypto.randomUUID(), image.elementId, '')).toThrow(
    '请选择'
  )
  parent.protection = { ...parent.protection, content: true }
  expect(() => createImageReplacement(model, page.slideId, image.elementId, '')).toThrow(
    '父组已锁定'
  )
})

it('替换核对只接受同目标/素材的setImage原回执，错误结果不转为第二次写入', async () => {
  const { model, page, image } = fixture()
  const input = createImageReplacement(model, page.slideId, image.elementId, '新图')
  const selection = {
    operationId: crypto.randomUUID(),
    deckId: model.deckId,
    assetId: crypto.randomUUID(),
  } as ImageSelection
  const request = vi.spyOn(api, 'request')
  const receipt = {
    operationId: selection.operationId,
    deckId: model.deckId,
    origin: 'manual',
    inputRevision: input.basis.contentRevision,
    manualContext: input.manualContext,
    status: 'committed',
    normalizedChanges: [
      {
        kind: 'setImage',
        elementId: image.elementId,
        content: { ...image.content, assetId: selection.assetId, altText: input.altText },
      },
    ],
  }
  request.mockResolvedValue({ data: receipt, etag: null })
  expect(await insertSelectedImage(selection, input, () => true, 'replace')).toEqual(receipt)
  receipt.normalizedChanges[0]!.elementId = crypto.randomUUID()
  await expect(insertSelectedImage(selection, input, () => true, 'replace')).rejects.toThrow(
    '原目标'
  )
  expect(request.mock.calls.every((call) => !call[1]?.method)).toBe(true)
  request.mockClear()
  await expect(insertSelectedImage(selection, input, () => false, 'replace')).rejects.toThrow(
    '资格已变化'
  )
  expect(request).not.toHaveBeenCalled()
})
