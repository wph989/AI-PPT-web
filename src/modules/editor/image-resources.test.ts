import { fixtureProtocolHeaders } from '../../../tests/protocol-fixture'
import { clientRuntime } from '../shared/runtime-protocol'
clientRuntime.observe(new Headers(fixtureProtocolHeaders), true)
import { afterEach, describe, expect, it, vi } from 'vitest'
import { draftFixture } from '../../../tests/page-draft-fixture'
import { loadEditorImages } from './image-resources'

afterEach(() => vi.unstubAllGlobals())
describe('私有编辑图片读取', () => {
  it('逐字节核对摘要且只登记当前工作台对象URL', async () => {
    const { workspace } = draftFixture(),
      model = workspace.documentModel
    const base = draftFixture().envelope.draft.semanticPage
    model.pages = [base]
    model.slideOrder = [base.slideId]
    const assetId = crypto.randomUUID(),
      bytes = new Uint8Array([1, 2, 3])
    const sha256 = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      (byte) => byte.toString(16).padStart(2, '0')
    ).join('')
    model.resourceManifest = [
      {
        assetId,
        sha256,
        byteLength: 3,
        mediaType: 'image/png',
        role: 'image',
        licenseStatus: 'confirmed',
      },
    ]
    base.elements[0] = {
      ...base.elements[0],
      kind: 'image',
      content: {
        assetId,
        sourceWidth: 1,
        sourceHeight: 1,
        crop: { left: 0, right: 0, top: 0, bottom: 0 },
        fit: 'cover',
        altText: '',
        attribution: {
          sourceVersionId: null,
          sourceUrl: null,
          credit: '',
          license: '',
          licenseConfirmed: true,
        },
      },
    }
    vi.stubGlobal('location', { origin: 'http://localhost' })
    let corrupt = false
    const fetcher = vi.fn((input: string | URL) =>
      String(input).startsWith('/api/')
        ? Response.json(
            {
              assetId,
              sha256,
              filename: 'image.png',
              expiresAt: '2099-01-01T00:00:00Z',
              url: 'http://storage.test/image',
            },
            { headers: fixtureProtocolHeaders }
          )
        : new Response(corrupt ? new Uint8Array([1, 2, 4]) : bytes)
    )
    vi.stubGlobal('fetch', fetcher)
    const urls: string[] = []
    const sources = await loadEditorImages(
      model,
      () => true,
      (url) => urls.push(url)
    )
    expect(sources.get(assetId)).toBe(urls[0])
    expect(urls[0]).toMatch(/^blob:/)
    urls.forEach((url) => URL.revokeObjectURL(url))
    // 仅背景引用时仍需为回读和导出下载图片。
    base.elements = []
    base.background = { kind: 'image', assetId, fit: 'cover' }
    const exportSources = await loadEditorImages(
      model,
      () => true,
      () => {
        throw new Error('导出不能把Blob临时地址交给按后缀识别类型的PptxGenJS')
      },
      'data-url'
    )
    expect(exportSources.get(assetId)).toBe('data:image/png;base64,AQID')
    corrupt = true
    await expect(
      loadEditorImages(
        model,
        () => true,
        () => {
          throw new Error('不能发布损坏内容')
        }
      )
    ).rejects.toThrow('摘要不一致')
    const count = fetcher.mock.calls.length
    await expect(
      loadEditorImages(
        model,
        () => false,
        () => {}
      )
    ).rejects.toThrow('访问资格')
    expect(fetcher).toHaveBeenCalledTimes(count)
  })
})
