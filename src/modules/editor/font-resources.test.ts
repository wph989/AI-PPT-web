import { afterEach, describe, expect, it, vi } from 'vitest'
import { draftFixture } from '../../../tests/page-draft-fixture'
import { api, ApiError } from '../shared/api'
import { loadDocumentFonts, fontPreviewCss } from './font-resources'

const releases: Array<() => void> = []
afterEach(() => {
  releases.splice(0).forEach((release) => release())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function fixture() {
  const model = draftFixture().workspace.documentModel
  const bytes = new TextEncoder().encode('font file bytes')
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('')
  const assetId = crypto.randomUUID()
  model.fontManifest = [
    {
      fontRefId: 'test-regular',
      fontFamily: 'Test Family',
      faceStyle: 'regular',
      axes: [],
      status: 'available',
      fontAssetId: assetId,
      fileSha256: sha256,
      fontVersion: 'Version 1',
      embeddingPermission: 'allowed',
      sourceFamily: 'Test Family',
      resolvedFamily: 'Test Family',
      faceIndex: 0,
      postScriptName: 'TestFamily-Regular',
      licenseRef: 'OFL-1.1:notice',
      substitutionFontRefId: null,
      substitutionConfirmedAt: null,
      substitutionConfirmedBy: null,
    },
  ]
  model.resourceManifest = [
    {
      assetId,
      sha256,
      byteLength: bytes.length,
      mediaType: 'font/ttf',
      role: 'font',
      licenseStatus: 'confirmed',
    },
  ]
  const request = vi.spyOn(api, 'request').mockResolvedValue({
    data: {
      assetId,
      filename: 'test.ttf',
      sha256,
      url: 'https://storage.example/font',
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    },
    etag: null,
  })
  const fetcher = vi.fn(() => Promise.resolve(new Response(bytes)))
  vi.stubGlobal('fetch', fetcher)
  const added = vi.fn(),
    removed = vi.fn()
  vi.stubGlobal('document', { fonts: { add: added, delete: removed } })
  vi.stubGlobal('location', new URL('https://app.example'))
  const loads = vi.fn()
  vi.stubGlobal(
    'FontFace',
    class {
      constructor(
        readonly family: string,
        readonly source: Uint8Array,
        readonly descriptors: FontFaceDescriptors
      ) {}
      load() {
        loads()
        return Promise.resolve(this)
      }
    }
  )
  return { model, bytes, request, fetcher, added, removed, loads }
}

describe('固定字体文件加载', () => {
  it('同一文稿的个人字体和团队字体分别以自身范围下载', async () => {
    const f = await fixture()
    const sharedId = crypto.randomUUID(),
      workspaceId = crypto.randomUUID()
    f.model.fontManifest.push({
      ...f.model.fontManifest[0],
      fontRefId: 'shared-regular',
      fontFamily: 'Team Family',
      fontAssetId: sharedId,
    })
    f.model.resourceManifest.push({ ...f.model.resourceManifest[0], assetId: sharedId })
    const ticket = f.request.getMockImplementation()!
    f.request.mockImplementation(async (path, options) => {
      if (path.startsWith('/workspaces'))
        return {
          data: {
            items: [{ id: workspaceId, actions: ['asset.download'] }],
            nextCursor: null,
          },
          etag: null,
        }
      if (path.includes(sharedId) && options?.workspaceId !== workspaceId)
        throw new ApiError(404, 'NOT_FOUND', '需要团队范围', null)
      const result = await ticket(path, options)
      return {
        ...result,
        data: {
          ...result.data,
          assetId: path.includes(sharedId) ? sharedId : f.model.fontManifest[0].fontAssetId,
        },
      }
    })
    await loadDocumentFonts(
      f.model,
      () => true,
      (release) => releases.push(release)
    )
    expect(f.added).toHaveBeenCalledTimes(2)
    expect(f.request).toHaveBeenCalledWith(`/assets/${sharedId}/download`, {
      schema: 'DownloadTicket',
      workspaceId,
    })
    expect(f.request).toHaveBeenCalledWith(
      `/assets/${f.model.fontManifest[0].fontAssetId}/download`,
      {
        schema: 'DownloadTicket',
        workspaceId: undefined,
      }
    )
  })
  it('每次重新授权和核验文件，只共享同字形浏览器实例，最后一个消费者关闭才释放', async () => {
    const f = await fixture()
    await loadDocumentFonts(
      f.model,
      () => true,
      (release) => releases.push(release)
    )
    await loadDocumentFonts(
      f.model,
      () => true,
      (release) => releases.push(release)
    )
    expect(f.request).toHaveBeenCalledTimes(2)
    expect(f.fetcher).toHaveBeenCalledTimes(2)
    expect(f.loads).toHaveBeenCalledTimes(1)
    expect(f.added).toHaveBeenCalledTimes(1)
    const css = fontPreviewCss(f.model)
    expect(css).toContain('font-family:"Test Family"')
    expect(css).toContain(btoa(String.fromCharCode(...f.bytes)))
    expect(css).not.toContain('storage.example')
    releases[0]()
    expect(f.removed).not.toHaveBeenCalled()
    releases[1]()
    expect(f.removed).toHaveBeenCalledTimes(1)
    expect(() => fontPreviewCss(f.model)).toThrow('尚未加载')
  })
  it('文件摘要不符、许可撤销和超预算响应不能注册浏览器字体', async () => {
    const f = await fixture()
    f.fetcher.mockImplementation(() =>
      Promise.resolve(new Response(new TextEncoder().encode('bad file bytes!')))
    )
    await expect(
      loadDocumentFonts(
        f.model,
        () => true,
        () => {}
      )
    ).rejects.toThrow('摘要')
    f.model.fontManifest[0].embeddingPermission = 'unknown'
    await expect(
      loadDocumentFonts(
        f.model,
        () => true,
        () => {}
      )
    ).rejects.toThrow('许可')
    f.model.fontManifest[0].embeddingPermission = 'allowed'
    f.model.resourceManifest[0].byteLength = 1
    await expect(
      loadDocumentFonts(
        f.model,
        () => true,
        () => {}
      )
    ).rejects.toThrow('大小')
    expect(f.added).not.toHaveBeenCalled()
  })
  it('资格在异步解码期间失效不得注册字体；其他变量轴明确拒绝', async () => {
    const f = await fixture()
    let valid = true
    f.loads.mockImplementation(() => {
      valid = false
    })
    await expect(
      loadDocumentFonts(
        f.model,
        () => valid,
        () => {}
      )
    ).rejects.toThrow('资格')
    expect(f.added).not.toHaveBeenCalled()
    f.model.fontManifest[0].axes = [{ tag: 'wdth', minimum: 80, default: 100, maximum: 120 }]
    await expect(
      loadDocumentFonts(
        f.model,
        () => true,
        () => {}
      )
    ).rejects.toThrow('变量轴')
  })
  it('同名字形的另一个文件版本不能污染已打开的预览', async () => {
    const f = await fixture()
    await loadDocumentFonts(
      f.model,
      () => true,
      (release) => releases.push(release)
    )
    f.model.resourceManifest[0].sha256 = 'a'.repeat(64)
    f.model.fontManifest[0].fileSha256 = 'a'.repeat(64)
    await expect(
      loadDocumentFonts(
        f.model,
        () => true,
        () => {}
      )
    ).rejects.toThrow('其他文件版本')
    expect(f.added).toHaveBeenCalledTimes(1)
  })
})
