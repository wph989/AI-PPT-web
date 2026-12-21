// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { blankLocalPptistDocument } from '@/modules/exports/local-document'
import { normalizePptistImportForCloud } from '@/modules/editor/pptist-adapter'
import { api } from '@/modules/shared/api'
import { promoteLocalDeckToCloud } from './cloud-deck-promotion'

afterEach(() => vi.restoreAllMocks())

function localOptions() {
  return {
    capturedView: blankLocalPptistDocument(),
    title: '本地画布',
    workspaceId: null,
    isEn: false,
    onStatus: vi.fn(),
  }
}

it('图片无法上传时保留本地内容，不创建残缺云端稿', async () => {
  const options = localOptions()
  options.capturedView.slides[0]!.background = {
    type: 'image',
    image: { src: 'https://example.test/bg.png', size: 'cover' },
  }
  const request = vi.spyOn(api, 'request')
  await expect(promoteLocalDeckToCloud(options)).rejects.toThrow('外链图片')
  expect(request).not.toHaveBeenCalled()
  expect(options.capturedView.slides[0]!.background?.type).toBe('image')
})

it('只有画布时按空白稿原页序提交整稿，拒绝回执不能报成功', async () => {
  const options = localOptions()
  const deckId = crypto.randomUUID()
  const blank = blankLocalPptistDocument()
  blank.slides[0]!.elements = []
  const { model } = normalizePptistImportForCloud(blank, deckId)
  const request = vi
    .spyOn(api, 'request')
    .mockResolvedValueOnce({ data: { deck: { id: deckId } }, etag: null })
    .mockResolvedValueOnce({ data: { documentModel: model }, etag: null })
    .mockResolvedValueOnce({ data: { status: 'rejected' }, etag: null })
  await expect(promoteLocalDeckToCloud(options)).rejects.toThrow('云端未确认保存')
  expect(request).toHaveBeenLastCalledWith(
    '/decks/' + deckId + '/operations',
    expect.objectContaining({
      body: expect.objectContaining({
        changes: expect.arrayContaining([expect.objectContaining({ kind: 'insertSlides' })]),
      }),
    })
  )
  expect(options.capturedView.slides[0]!.elements).toHaveLength(2)
})
