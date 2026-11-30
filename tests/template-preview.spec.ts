import { protocolResponse } from './protocol-fixture'
import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import type {
  DocumentModel,
  TemplatePreviewBundle,
  TemplateVersion,
  UploadInput,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { draftFixture, draftIds, draftNow, hash } from './page-draft-fixture'
import { navigate } from './navigation'

for (const scenario of [
  'personal',
  'overflow',
  'team',
  'team-readonly',
  'team-no-upload',
  'team-revoked',
] as const) {
  const excessive = scenario === 'overflow',
    team = scenario.startsWith('team'),
    readonly = scenario === 'team-readonly',
    noUpload = scenario === 'team-no-upload'
  test(`模板PPTist真实字体与核验：${scenario}`, async ({ page }, info) => {
    const bytes = await readFile(
      new URL('../src/assets/fonts/WenDingPLSongTi.woff2', import.meta.url)
    )
    const fontSha = createHash('sha256').update(bytes).digest('hex'),
      fontId = crypto.randomUUID(),
      versionId = crypto.randomUUID(),
      templateId = crypto.randomUUID(),
      textId = crypto.randomUUID()
    const workspaceId = crypto.randomUUID()
    const actions = [
      'template.read',
      ...(!readonly ? ['template.manage'] : []),
      ...(!noUpload ? ['asset.create', 'asset.owner'] : []),
      'asset.read',
    ]
    const workspace = { id: workspaceId, name: '经营分析团队', revision: 1, actions }
    const model: DocumentModel = draftFixture().workspace.documentModel
    model.pages = [draftFixture().envelope.draft.semanticPage]
    model.slideOrder = [model.pages[0].slideId]
    const fontFamily = 'AIPPT Template Verification'
    model.theme.fonts.forEach((entry) => {
      entry.font = { kind: 'explicit', fontFamily, fontAssetRef: fontId }
    })
    model.resourceManifest = [
      {
        assetId: fontId,
        sha256: fontSha,
        byteLength: bytes.length,
        mediaType: 'font/woff2',
        role: 'font',
        licenseStatus: 'confirmed',
      },
    ]
    model.fontManifest = [
      {
        fontRefId: crypto.randomUUID(),
        fontFamily,
        fontAssetId: fontId,
        fileSha256: fontSha,
        fontVersion: 'fixture',
        faceStyle: 'regular',
        axes: [],
        status: 'available',
        embeddingPermission: 'allowed',
        sourceFamily: fontFamily,
        resolvedFamily: fontFamily,
        faceIndex: 0,
        postScriptName: 'AIPPTTemplateVerification-Regular',
        licenseRef: 'fixture-only',
        substitutionFontRefId: null,
        substitutionConfirmedBy: null,
        substitutionConfirmedAt: null,
      },
    ]
    const base = model.pages[0].elements[0]
    base.geometry = { ...base.geometry, x: 30, y: 60, width: 10, height: 100 }
    model.pages[0].elements.push({
      ...structuredClone(base),
      kind: 'text',
      elementId: textId,
      geometry: { ...base.geometry, x: 60, y: 60, width: 600, height: 140 },
      style: {},
      content: {
        textFrame: {
          direction: 'horizontal',
          verticalAlign: 'top',
          overflow: 'error',
          margins: { left: 0, top: 0, right: 0, bottom: 0 },
        },
        paragraphs: [
          {
            paragraphId: crypto.randomUUID(),
            paragraphStyle: { lineSpacing: { kind: 'multiple', value: 1.4 } },
            runs: [
              {
                kind: 'text',
                runId: crypto.randomUUID(),
                text: '年度经营汇报与数据口径',
                runStyle: { fontSize: 28, color: { kind: 'srgb', value: '#172846', alpha: 1 } },
              },
            ],
          },
        ],
      },
    })
    model.pages[0].elementOrder.push(textId)
    const stressed = structuredClone(model),
      text = stressed.pages[0].elements[1]
    if (text.kind !== 'text' || text.content.paragraphs[0].runs[0].kind !== 'text')
      throw new Error('夹具错误')
    text.content.paragraphs[0].runs[0].text = '中文容量核验与数据口径'.repeat(excessive ? 100 : 4)
    const bundle: TemplatePreviewBundle = {
      templateVersionId: versionId,
      revision: 1,
      inputHash: hash('template input'),
      packageHash: hash('package'),
      bundleHash: hash('bundle'),
      samples: [
        { sampleId: crypto.randomUUID(), prototypeId: draftIds.slide, kind: 'original', model },
        {
          sampleId: crypto.randomUUID(),
          prototypeId: draftIds.slide,
          kind: 'capacity',
          model: stressed,
        },
      ],
    }
    let current: TemplateVersion = {
      id: versionId,
      templateId,
      revision: 1,
      sourceAssetId: draftIds.deck,
      status: 'draft',
      mapping: { layouts: [{ layoutId: crypto.randomUUID(), confirmed: true, slots: [] }] },
      validationId: crypto.randomUUID(),
      blockingIssueCount: 1,
      contentSha256: hash('source'),
      fontManifestHash: hash(model.fontManifest),
      mappingHash: hash('mapping'),
      parserSnapshot: {
        parserId: 'pptx-package-graph',
        parserVersion: 'fixture',
        adapterVersion: 'template-parse-v1',
        inputSha256: hash('source'),
        configVersion: 1,
        configHash: hash('config'),
        artifactAssetId: null,
        languageDataDigest: null,
        warnings: [],
      },
      capabilityReport: null,
      generationReadiness: {
        state: 'blocked',
        packageHash: bundle.packageHash,
        issues: [
          {
            code: 'UNSUPPORTED_OBJECT',
            localKey: null,
            field: 'preview',
            message: '需要实际预览及容量核验',
          },
        ],
      },
    }
    expect(publicValidator.check('TemplatePreviewBundle', bundle)).toEqual([])
    expect(publicValidator.check('TemplateVersion', current)).toEqual([])
    const uploads = new Map<
      string,
      { id: string; input: UploadInput; ready: boolean; actual?: Buffer }
    >()
    let revoked = false
    let posts = 0,
      postKey = '',
      postBody: unknown,
      failUpload = true,
      createKey = '',
      createBody: unknown
    const list = (items: unknown[]) => ({
      items,
      nextCursor: null,
      totalCount: null,
      snapshotAt: draftNow,
    })
    await page.route('**/preview-font', (route) =>
      route.fulfill(protocolResponse({ contentType: 'font/woff2', body: bytes }))
    )
    await page.route('**/preview-object/*', async (route) => {
      const id = new URL(route.request().url()).pathname.split('/').at(-1)!,
        upload = [...uploads.values()].find((u) => u.id === id)!
      upload.actual = route.request().postDataBuffer()!
      expect(upload.actual.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      expect(createHash('sha256').update(upload.actual).digest('hex')).toBe(upload.input.sha256)
      await info.attach(`template-${upload.input.templatePreview!.sampleId}.png`, {
        body: upload.actual,
        contentType: 'image/png',
      })
      return route.fulfill(
        protocolResponse({
          status: 200,
          headers: { etag: 'preview-part', 'access-control-expose-headers': 'etag' },
        })
      )
    })
    await page.route('**/api/v1/**', async (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname.replace('/api/v1', '')
      if (
        path.startsWith('/template-') ||
        path.startsWith('/uploads') ||
        path.startsWith('/assets/') ||
        path.startsWith('/templates/')
      )
        expect(req.headers()['x-workspace-id']).toBe(team ? workspaceId : undefined)
      if (path === `/workspaces/${workspaceId}`) {
        expect(req.headers()['x-workspace-id']).toBe(workspaceId)
        return route.fulfill(protocolResponse({ json: workspace }))
      }
      if (revoked && path.endsWith('/preview'))
        return route.fulfill(
          protocolResponse({
            status: 403,
            json: { code: 'FORBIDDEN', message: '团队授权已撤销' },
          })
        )
      if (path === `/assets/${fontId}/download`)
        return route.fulfill(
          protocolResponse({
            json: {
              assetId: fontId,
              filename: '固定字形.woff2',
              sha256: fontSha,
              url: new URL('/preview-font', page.url()).href,
              expiresAt: new Date(Date.now() + 60000).toISOString(),
            },
          })
        )
      if (path === '/uploads' || path.startsWith('/uploads/')) {
        const key = req.headers()['idempotency-key'] ?? ''
        if (path === '/uploads') {
          expect(req.postDataJSON().workspaceId).toBe(team ? workspaceId : null)
          expect(req.postDataJSON().visibility).toBe(team ? 'workspace' : 'private')
          if (failUpload) {
            failUpload = false
            createKey = key
            createBody = req.postDataJSON()
            return route.abort()
          }
          if (!uploads.size) {
            expect(key).toBe(createKey)
            expect(req.postDataJSON()).toEqual(createBody)
          }
          if (!uploads.has(key))
            uploads.set(key, { id: crypto.randomUUID(), input: req.postDataJSON(), ready: false })
        }
        const upload =
          path === '/uploads'
            ? uploads.get(key)!
            : [...uploads.values()].find((u) => path.includes(u.id))!
        if (path.endsWith('/completion')) {
          expect(upload.actual).toBeDefined()
          upload.ready = true
          return route.fulfill(
            protocolResponse({
              status: 202,
              json: {
                requestId: upload.id,
                resourceId: upload.id,
                taskId: crypto.randomUUID(),
                resourceUrl: `/api/v1/uploads/${upload.id}`,
                statusUrl: '/api/v1/tasks/fixture',
              },
            })
          )
        }
        return route.fulfill(
          protocolResponse({
            json: {
              id: upload.id,
              purpose: 'template_preview',
              status: upload.ready ? 'ready' : 'uploading',
              revision: 1,
              taskId: null,
              expiresAt: '2030-01-01T00:00:00Z',
              assetId: upload.ready ? upload.id : null,
              failure: null,
              configVersion: 1,
              actualSha256: upload.ready ? upload.input.sha256 : null,
              pagePreview: null,
              parts: upload.ready
                ? []
                : [
                    {
                      partNumber: 1,
                      offsetBytes: 0,
                      lengthBytes: upload.input.sizeBytes,
                      url: new URL(`/preview-object/${upload.id}`, page.url()).href,
                    },
                  ],
            },
          })
        )
      }
      if (path.endsWith('/preview') && req.method() === 'POST') {
        posts++
        if (posts === 1) {
          postKey = req.headers()['idempotency-key']
          postBody = req.postDataJSON()
          return route.abort()
        }
        expect(req.headers()['idempotency-key']).toBe(postKey)
        expect(req.postDataJSON()).toEqual(postBody)
        expect(req.headers()['if-match']).toBe('"1"')
        expect(publicValidator.check('TemplatePreviewInput', req.postDataJSON())).toEqual([])
        current = {
          ...current,
          revision: 2,
          status: 'validated',
          blockingIssueCount: 0,
          generationReadiness: { state: 'ready', packageHash: bundle.packageHash, issues: [] },
        }
        return route.fulfill(protocolResponse({ json: current }))
      }
      const data =
        path === '/me'
          ? {
              user: { id: draftIds.deck, displayName: '模板核验用户' },
              csrfToken: 'test',
              personalActions:
                scenario === 'team'
                  ? []
                  : [
                      'template.read',
                      'template.manage',
                      'asset.create',
                      'asset.owner',
                      'asset.read',
                    ],
              platformActions: [],
              session: {
                createdAt: draftNow,
                idleExpiresAt: draftNow,
                absoluteExpiresAt: draftNow,
                authorizationRevision: 1,
                identityCheckedAt: draftNow,
              },
            }
          : path === '/workspaces'
            ? list(team ? [workspace] : [])
            : path === '/templates' && (!team || req.headers()['x-workspace-id'] === workspaceId)
              ? list([
                  {
                    id: templateId,
                    name: '中文经营模板',
                    status: 'draft',
                    publishedVersionId: null,
                    revision: 1,
                    ownerId: draftIds.deck,
                    workspaceId: team ? workspaceId : null,
                    visibility: team ? 'workspace' : 'private',
                  },
                ])
              : path.endsWith('/versions')
                ? list([current])
                : path === `/template-versions/${versionId}`
                  ? current
                  : path.endsWith('/preview')
                    ? bundle
                    : list([])
      return route.fulfill(protocolResponse({ json: data }))
    })
    async function open() {
      await page.goto('/')
      await navigate(page, '模板与布局')
      if (team)
        await page
          .getByRole('combobox', { name: '模板范围', exact: true })
          .selectOption(workspaceId)
      await page.getByRole('button', { name: '查看版本', exact: true }).click()
      await page.getByRole('button', { name: '查看报告与布局', exact: true }).click()
      await page.getByRole('button', { name: '实际预览与容量核验', exact: true }).click()
    }
    await open()
    if (scenario === 'team-revoked') {
      await expect(page.locator('.template-preview .proposal-slide')).toBeVisible()
      revoked = true
      await page.getByRole('button', { name: '重新读取样本' }).click()
      await expect(page.getByRole('alert')).toContainText('访问资格已变化')
      await expect(page.locator('.template-preview .proposal-slide')).toHaveCount(0)
      await expect(page.getByRole('combobox', { name: '模板范围', exact: true })).toBeEnabled()
      expect(uploads.size).toBe(0)
      return
    }
    if (readonly || noUpload) {
      await expect(page.locator('.template-preview .proposal-slide')).toBeVisible()
      await expect(page.getByRole('button', { name: '确认当前样本画面并核验容量' })).toBeDisabled()
      await expect(page.getByRole('button', { name: '提交全部样本核验' })).toBeDisabled()
      expect(uploads.size).toBe(0)
      return
    }
    // 未聚焦的快捷入口不能盖住长页面；仍须保留键盘聚焦后的可见入口。
    const skipLink = page.getByRole('link', { name: '跳到主要内容' })
    await skipLink.focus()
    await expect(skipLink).toHaveCSS('clip-path', 'none')
    await skipLink.blur()
    await expect(skipLink).toHaveCSS('clip-path', 'inset(50%)')
    await expect(page.getByRole('button', { name: '确认当前样本画面并核验容量' })).toBeEnabled()
    await page.getByRole('button', { name: '确认当前样本画面并核验容量' }).click()
    await expect(page.getByText('已核验 1 / 2 个样本。')).toBeVisible()
    await page
      .locator('.template-preview')
      .screenshot({ path: info.outputPath('template-preview-original.png') })
    await page.getByRole('button', { name: '下一个', exact: true }).click()
    await expect(page.getByRole('button', { name: '确认当前样本画面并核验容量' })).toBeEnabled()
    await page.getByRole('button', { name: '确认当前样本画面并核验容量' }).click()
    if (excessive) {
      await expect(page.getByRole('alert')).toContainText('溢出')
      await expect(page.getByRole('button', { name: '提交全部样本核验' })).toBeDisabled()
      expect(uploads.size).toBe(0)
      return
    }
    await expect(page.getByText('已核验 2 / 2 个样本。')).toBeVisible()
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      // 全页截图记录整体布局，区域截图补齐宽屏超出首屏的完整画布与下方操作。
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await page.screenshot({
        path: info.outputPath(`template-preview-${width}.png`),
        fullPage: true,
      })
      await page
        .locator('.template-preview')
        .screenshot({ path: info.outputPath(`template-preview-panel-${width}.png`) })
    }
    await page.getByRole('button', { name: '提交全部样本核验' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    // 版本区替换列表后范围选择隐藏，未知请求期间仍须锁住返回后的范围切换。
    await expect(
      page.getByRole('combobox', { name: '模板范围', exact: true, includeHidden: true })
    ).toBeDisabled()
    await expect(page.getByRole('button', { name: '收起实际预览', exact: true })).toBeDisabled()
    await expect(page.getByRole('button', { name: '刷新状态', exact: true })).toBeDisabled()
    await expect(
      page.getByRole('button', { name: '停用模板', exact: true, includeHidden: true })
    ).toBeDisabled()
    await page.getByRole('button', { name: '上一个', exact: true }).click()
    await expect(page.getByRole('button', { name: '重新核验当前样本' })).toBeDisabled()
    await page.getByRole('button', { name: '下一个', exact: true }).click()
    await page.getByRole('button', { name: '提交全部样本核验' }).click()
    await expect.poll(() => posts).toBe(1)
    await page.reload()
    await open()
    await expect(page.getByRole('button', { name: '发布版本', exact: true })).toBeEnabled()
    expect(posts).toBe(2)
    expect(uploads.size).toBe(2)
  })
}
