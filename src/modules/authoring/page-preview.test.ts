import { describe, expect, it } from 'vitest'
import { canonicalPageJson, previewSha256, validateDraftDigests } from './page-preview'
import { draftFixture } from '../../../tests/page-draft-fixture'

describe('页面交接摘要', () => {
  it('固定UTF-16键序、文本和数值，拒绝非JSON值', () => {
    expect(canonicalPageJson({ z: -0, a: [true, '中\n文'], '😀': 2, '\ue000': 3 })).toBe(
      '{"a":[true,"中\\n文"],"z":0,"😀":2,"":3}'
    )
    for (const value of [undefined, NaN, Infinity, new Date(), { a: undefined }])
      expect(() => canonicalPageJson(value)).toThrow()
  })
  it('使用UTF-8原字节SHA，固定草稿可核对且不修改输入', async () => {
    expect(await previewSha256(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    )
    const { draft } = draftFixture().envelope
    const original = JSON.stringify(draft)
    await validateDraftDigests(draft)
    expect(JSON.stringify(draft)).toBe(original)
  })
  it('SVG、字体、资产、环境和身份任一字节变化均使旧摘要失效', async () => {
    for (const mutate of [
      (draft: ReturnType<typeof draftFixture>['envelope']['draft']) => {
        draft.svgMarkup += ' '
      },
      (draft: ReturnType<typeof draftFixture>['envelope']['draft']) => {
        draft.environment.pageSize.width++
      },
      (draft: ReturnType<typeof draftFixture>['envelope']['draft']) => {
        draft.environment.fontManifestHash = '0'.repeat(64)
      },
      (draft: ReturnType<typeof draftFixture>['envelope']['draft']) => {
        draft.environment.resourceManifestHash = '0'.repeat(64)
      },
      (draft: ReturnType<typeof draftFixture>['envelope']['draft']) => {
        draft.identityMap[0].localKey = 'other'
      },
    ]) {
      const { draft } = draftFixture().envelope
      mutate(draft)
      await expect(validateDraftDigests(draft)).rejects.toMatchObject({
        issues: [{ code: 'SEMANTIC_MISMATCH' }],
      })
    }
  })
})
