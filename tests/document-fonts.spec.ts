import { protocolResponse, unloadFixturePage } from './protocol-fixture'
import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { draftFixture } from './page-draft-fixture'

test.afterEach(unloadFixturePage)

for (const workspaceId of [undefined, '00000000-0000-4000-8000-000000000099'])
  test(`${workspaceId ? '团队' : '个人'}固定字体实际字节由Chrome FontFace解码，重新授权共享及释放，损坏字体不注册`, async ({
    page,
  }) => {
    // 复用前端既有字体文件作为解码夹具；不将测试清单或别名字族当作平台已发布字体。
    const bytes = await readFile(new URL('../src/assets/fonts/Lato.woff2', import.meta.url))
    const model = draftFixture().workspace.documentModel
    const assetId = '00000000-0000-4000-8000-000000000991'
    const family = 'AIPPT Font Verification'
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    model.fontManifest = [
      {
        fontRefId: 'verification-regular',
        fontFamily: family,
        faceStyle: 'regular',
        axes: [],
        status: 'available',
        fontAssetId: assetId,
        fileSha256: sha256,
        fontVersion: 'fixture',
        embeddingPermission: 'allowed',
        sourceFamily: family,
        resolvedFamily: family,
        faceIndex: 0,
        postScriptName: null,
        licenseRef: 'fixture-only',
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
        mediaType: 'font/woff2',
        role: 'font',
        licenseStatus: 'confirmed',
      },
    ]
    let tickets = 0
    await page.route('**/api/v1/**', (route) => {
      if (new URL(route.request().url()).pathname === '/api/v1/workspaces')
        return route.fulfill(
          protocolResponse({
            json: {
              items: workspaceId
                ? [{ id: workspaceId, name: '字体团队', revision: 1, actions: ['asset.download'] }]
                : [],
              nextCursor: null,
              totalCount: null,
              snapshotAt: new Date().toISOString(),
            },
          })
        )
      if (route.request().url().includes(`/assets/${assetId}/download`)) {
        tickets++
        if (route.request().headers()['x-workspace-id'] !== workspaceId)
          return route.fulfill(
            protocolResponse({
              status: 404,
              json: { code: 'NOT_FOUND', message: '字体范围不匹配' },
            })
          )
        return route.fulfill(
          protocolResponse({
            json: {
              assetId,
              filename: 'Lato.woff2',
              sha256: model.resourceManifest[0].sha256,
              url: new URL('/verification-font', page.url()).href,
              expiresAt: new Date(Date.now() + 60000).toISOString(),
            },
          })
        )
      }
      return route.fulfill(
        protocolResponse({
          status: 401,
          json: { code: 'UNAUTHORIZED', message: '仅验证字体组件' },
        })
      )
    })
    let actualBytes = bytes
    await page.route('**/verification-font', (route) => {
      expect(route.request().headers()['cookie']).toBeUndefined()
      return route.fulfill(protocolResponse({ body: actualBytes, contentType: 'font/woff2' }))
    })
    await page.goto('/')
    const loaded = await page.evaluate(
      async ({ model, family }) => {
        const path = '/src/modules/editor/font-resources.ts'
        const { loadDocumentFonts } = await import(path)
        const faces = () =>
          [...document.fonts].filter((face) => face.family.replace(/^"|"$/g, '') === family)
        const releases: Array<() => void> = []
        try {
          await loadDocumentFonts(
            model,
            () => true,
            (release: () => void) => releases.push(release)
          )
          const first = faces().map((face) => face.status)
          await loadDocumentFonts(
            model,
            () => true,
            (release: () => void) => releases.push(release)
          )
          const shared = faces().length
          releases[0]()
          const retained = faces().length
          releases[1]()
          return { first, shared, retained, released: faces().length }
        } finally {
          releases.forEach((release) => release())
        }
      },
      { model, family }
    )
    expect(loaded).toEqual({ first: ['loaded'], shared: 1, retained: 1, released: 0 })
    expect(tickets).toBe(workspaceId ? 4 : 2)

    actualBytes = Buffer.from('not a font file')
    const badHash = createHash('sha256').update(actualBytes).digest('hex')
    model.fontManifest[0].fileSha256 = badHash
    model.resourceManifest[0].sha256 = badHash
    model.resourceManifest[0].byteLength = actualBytes.length
    const failure = await page.evaluate(
      async ({ model, family }) => {
        const path = '/src/modules/editor/font-resources.ts'
        const { loadDocumentFonts } = await import(path)
        let registered = false
        try {
          await loadDocumentFonts(
            model,
            () => true,
            () => {
              registered = true
            }
          )
        } catch {
          return {
            registered,
            remaining: [...document.fonts].filter(
              (face) => face.family.replace(/^"|"$/g, '') === family
            ).length,
          }
        }
        throw new Error('损坏字体不应解码成功')
      },
      { model, family }
    )
    expect(failure).toEqual({ registered: false, remaining: 0 })
  })
