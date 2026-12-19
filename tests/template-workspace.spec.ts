import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import pptxgen from 'pptxgenjs'
import { createHash } from 'node:crypto'
import type { Template, TemplateVersion, UploadInput } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { navigate } from './navigation'
import { draftFixture, hash } from './page-draft-fixture'

const owner = '00000000-0000-4000-8000-000000000001',
  templateId = '00000000-0000-4000-8000-000000000002',
  versionId = '00000000-0000-4000-8000-000000000003',
  assetId = '00000000-0000-4000-8000-000000000004',
  uploadId = '00000000-0000-4000-8000-000000000005',
  newAssetId = '00000000-0000-4000-8000-000000000006',
  newVersionId = '00000000-0000-4000-8000-000000000007',
  now = '2026-11-08T00:00:00Z'
const list = (items: unknown[]) => ({
  items,
  nextCursor: null,
  totalCount: items.length,
  snapshotAt: now,
})

async function setup(
  page: Page,
  ratio = '16:9',
  readonly = false,
  loseSave = false,
  sampleOnly = false
) {
  page.on('dialog', (dialog) => dialog.accept())
  const pptx = new pptxgen()
  pptx.defineLayout({ name: 'TEMPLATE_TEST', width: ratio === '4:3' ? 10 : 13.333333, height: 7.5 })
  pptx.layout = 'TEMPLATE_TEST'
  const cover = pptx.addSlide()
  cover.background = { color: '172949' }
  cover.addText('年度经营与增长计划', {
    x: 0.8,
    y: 1.5,
    w: 8,
    h: 1,
    fontSize: 34,
    color: 'FFFFFF',
    bold: true,
    fontFace: 'Arial',
  })
  cover.addText('2026 / 品牌汇报模板', {
    x: 0.8,
    y: 3,
    w: 8,
    h: 0.5,
    fontSize: 18,
    color: 'BCD1F4',
    fontFace: 'Arial',
  })
  const body = pptx.addSlide()
  body.addText('业务进展与行动计划', {
    x: 0.8,
    y: 0.6,
    w: 8,
    h: 0.7,
    fontSize: 28,
    color: '172949',
    fontFace: 'Arial',
  })
  body.addText('统一配色与版式，让内容清晰呈现。', {
    x: 0.8,
    y: 2,
    w: 8,
    h: 1,
    fontSize: 20,
    color: '3157D5',
    fontFace: 'Arial',
  })
  const bytes = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const template: Template = {
    id: templateId,
    name: '年度经营品牌模板',
    ownerId: owner,
    workspaceId: null,
    visibility: 'private',
    revision: 1,
    status: 'draft',
    publishedVersionId: null,
  }
  const version: TemplateVersion = {
    id: versionId,
    templateId,
    revision: 1,
    sourceAssetId: assetId,
    status: 'draft',
    mapping: null,
    validationId: null,
    blockingIssueCount: 0,
    contentSha256: null,
    fontManifestHash: null,
    mappingHash: null,
    capabilityReport: null,
    parserSnapshot: null,
    generationReadiness: { state: 'preparing', packageHash: null, issues: [] },
  }
  expect(publicValidator.check('TemplateVersion', version)).toEqual([])
  if (sampleOnly) {
    template.publishedVersionId = version.id
    template.status = 'published'
    version.status = 'published'
  }
  const actions = [
    'template.read',
    ...(!sampleOnly ? ['asset.read'] : []),
    ...(!readonly ? ['template.manage', 'asset.create', 'asset.owner'] : []),
  ]
  const f = {
    writes: [] as { body: unknown; key: string; etag: string }[],
    uploaded: null as Buffer | null,
    input: null as UploadInput | null,
    lost: loseSave,
    uploadStatus: null as 'failed' | 'expired' | null,
    uploadKeys: [] as string[],
    versionQueries: [] as string[],
  }
  await page.route('**/template-original.pptx', (route) =>
    route.fulfill(
      protocolResponse({
        body: bytes,
        contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      })
    )
  )
  await page.route('**/template-part', (route) => {
    f.uploaded = route.request().postDataBuffer()
    // 签名上传跨来源，夹具必须像实际存储一样暴露 ETag，浏览器才能提交分片完成回执。
    return route.fulfill(
      protocolResponse({
        status: 200,
        headers: { etag: 'template-part', 'access-control-expose-headers': 'etag' },
      })
    )
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path === '/me')
      return route.fulfill(
        protocolResponse({
          json: {
            user: { id: owner, displayName: '模板创作者' },
            csrfToken: 'test',
            personalActions: actions,
            platformActions: [],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          },
        })
      )
    if (path === '/templates') return route.fulfill(protocolResponse({ json: list([template]) }))
    if (path === `/templates/${templateId}`)
      return route.fulfill(
        protocolResponse({ json: template, headers: { etag: `"${template.revision}"` } })
      )
    if (path === `/templates/${templateId}/versions` && request.method() === 'POST') {
      f.writes.push({
        body: request.postDataJSON(),
        key: request.headers()['idempotency-key'],
        etag: request.headers()['if-match'],
      })
      template.revision = 2
      if (f.lost) {
        f.lost = false
        return route.abort()
      }
      return route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: owner,
            resourceId: newVersionId,
            taskId: newVersionId,
            statusUrl: `/api/v1/tasks/${newVersionId}`,
            resourceUrl: `/api/v1/template-versions/${newVersionId}`,
          },
        })
      )
    }
    if (path === `/templates/${templateId}/versions`) {
      const query = new URL(request.url()).searchParams
      f.versionQueries.push(query.toString())
      // 普通列表首页可含旧版；封面与预览必须明确请求业务上的最新版本。
      return route.fulfill(
        protocolResponse({
          json: list(
            query.get('latest') === 'true' ? [version] : [{ ...version, id: owner }, version]
          ),
        })
      )
    }
    if (path === `/template-versions/${versionId}`)
      return route.fulfill(protocolResponse({ json: version }))
    if (path === `/template-versions/${versionId}/preview` && sampleOnly) {
      const { workspace, envelope } = draftFixture()
      const model = workspace.documentModel
      model.pages = [envelope.draft.semanticPage]
      model.slideOrder = [model.pages[0].slideId]
      return route.fulfill(
        protocolResponse({
          json: {
            templateVersionId: versionId,
            revision: 1,
            inputHash: hash('input'),
            packageHash: hash('package'),
            bundleHash: hash('bundle'),
            samples: [
              {
                sampleId: templateId,
                prototypeId: model.pages[0].slideId,
                kind: 'original',
                model,
              },
            ],
          },
        })
      )
    }
    if (path === `/assets/${assetId}`)
      return route.fulfill(
        protocolResponse({
          json: {
            id: assetId,
            purpose: 'template',
            status: 'available',
            filename: 'brand.pptx',
            mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            sizeBytes: bytes.length,
            sha256,
            revision: 1,
            validationTaskId: null,
            failure: null,
            licenseSnapshot: null,
            referenceCount: 1,
            ownerId: owner,
            workspaceId: null,
            visibility: 'private',
          },
        })
      )
    if (path === `/assets/${assetId}/download`)
      return route.fulfill(
        protocolResponse({
          json: {
            assetId,
            filename: 'brand.pptx',
            sha256,
            expiresAt: '2099-01-01T00:00:00Z',
            url: 'http://127.0.0.1:5173/template-original.pptx',
          },
        })
      )
    if (path === '/uploads' || path === `/uploads/${uploadId}`) {
      if (request.method() === 'POST') {
        f.input = request.postDataJSON()
        f.uploaded = null
        f.uploadKeys.push(request.headers()['idempotency-key'])
      }
      return route.fulfill(
        protocolResponse({
          json: {
            id: uploadId,
            status: f.uploaded ? (f.uploadStatus ?? 'ready') : 'uploading',
            expiresAt: '2099-01-01T00:00:00Z',
            parts: [
              {
                partNumber: 1,
                offsetBytes: 0,
                lengthBytes: f.input!.sizeBytes,
                url: 'http://127.0.0.1:5173/template-part',
              },
            ],
            assetId: f.uploaded ? newAssetId : null,
            purpose: 'template',
            revision: 1,
            taskId: null,
            failure: null,
            configVersion: 1,
            actualSha256: f.uploaded ? f.input!.sha256 : null,
            pagePreview: null,
          },
        })
      )
    }
    if (path === `/uploads/${uploadId}/completion`)
      return route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: owner,
            resourceId: uploadId,
            taskId: uploadId,
            statusUrl: `/api/v1/tasks/${uploadId}`,
            resourceUrl: `/api/v1/uploads/${uploadId}`,
          },
        })
      )
    return route.fulfill(protocolResponse({ json: list([]) }))
  })
  await page.goto('/')
  await navigate(page, '模板与布局')
  return f
}

for (const ratio of ['16:9', '4:3']) {
  test(`模板草稿自动生成真实封面，点击逐页预览（${ratio}）`, async ({ page }, info) => {
    const f = await setup(page, ratio, true)
    const cover = page.getByLabel('年度经营品牌模板的封面')
    await expect(cover).toContainText('年度经营与增长计划', { timeout: 15000 })
    // 卡片并发解析原件不能改写PPTist活动正文。
    expect(
      await page.evaluate(async () => {
        const path = '/src/store/index.ts'
        const { useSlidesStore } = await import(path)
        return useSlidesStore().slides.length
      })
    ).toBe(0)
    const trigger = page.getByRole('button', { name: '在线预览: 年度经营品牌模板', exact: true })
    await page.screenshot({ path: info.outputPath('template-catalog-1440.png') })
    await trigger.focus()
    await trigger.press('Enter')
    const dialog = page.getByRole('region', { name: '年度经营品牌模板' })
    await expect(dialog.locator('.template-preview-canvas')).toContainText('年度经营与增长计划', {
      timeout: 30000,
    })
    expect(
      f.versionQueries.every((query) => new URLSearchParams(query).get('latest') === 'true')
    ).toBe(true)
    await expect(dialog.getByRole('button', { name: '编辑模板', exact: true })).toBeDisabled()
    await dialog.getByRole('button', { name: '下一页', exact: true }).click()
    await expect(dialog.locator('.template-preview-canvas')).toContainText('业务进展与行动计划')
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
      const canvas = (await dialog.locator('.template-preview-canvas').boundingBox())!
      const area = (await dialog.locator('.template-preview-area').boundingBox())!
      const controls = (await dialog.locator('.template-page-controls').boundingBox())!
      for (const thumbnail of await dialog.locator('.template-thumbnails > button').all()) {
        const button = (await thumbnail.boundingBox())!
        const pageBounds = (await thumbnail.locator('.proposal-canvas').boundingBox())!
        expect(pageBounds.width).toBeGreaterThan(100)
        expect(pageBounds.height).toBeGreaterThan(50)
        expect(pageBounds.y + pageBounds.height).toBeLessThan(button.y + button.height)
      }
      expect(canvas.y).toBeGreaterThanOrEqual(area.y)
      expect(controls.y + controls.height).toBeLessThanOrEqual(area.y + area.height - 16)
      expect(
        Math.abs(canvas.width / canvas.height - (ratio === '4:3' ? 4 / 3 : 16 / 9))
      ).toBeLessThan(0.03)
      await page.screenshot({ path: info.outputPath(`template-preview-${width}.png`) })
    }
    await dialog.getByRole('button', { name: '返回模板列表', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })
}

test('PPTist在线调整模板并保存新版本，丢失回执刷新后复用原请求与真实PPTX', async ({
  page,
}, info) => {
  const f = await setup(page, '16:9', false, true)
  const errors: string[] = []
  page.on('pageerror', (value) => errors.push(value.message))
  await page.getByRole('button', { name: '在线预览: 年度经营品牌模板', exact: true }).click()
  let dialog = page.getByRole('region', { name: '年度经营品牌模板' })
  await dialog.getByRole('button', { name: '编辑模板', exact: true }).click()
  const element = dialog
    .locator('.center-body .element-content')
    .filter({ hasText: '年度经营与增长计划' })
    .first()
  await expect(element).toBeVisible({ timeout: 15000 })
  await element.dblclick()
  await element.locator('.ProseMirror').fill('调整后的经营汇报模板')
  await dialog.getByRole('heading').click()
  await expect(dialog.getByRole('button', { name: '保存为新版本', exact: true })).toBeEnabled()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`template-edit-${width}.png`) })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await dialog.getByRole('button', { name: '保存为新版本', exact: true }).click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  expect(f.writes).toHaveLength(1)
  expect(f.uploaded?.subarray(0, 2).toString()).toBe('PK')
  expect(f.writes[0].body).toEqual({ sourceVersionId: versionId, replacementAssetId: newAssetId })
  expect(createHash('sha256').update(f.uploaded!).digest('hex')).toBe(f.input!.sha256)
  f.uploadStatus = 'expired'
  await page.reload()
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '在线预览: 年度经营品牌模板', exact: true }).click()
  dialog = page.getByRole('region', { name: '年度经营品牌模板' })
  await expect(dialog.getByRole('button', { name: '核对保存进度', exact: true })).toBeEnabled()
  await dialog.getByRole('button', { name: '核对保存进度', exact: true }).click()
  await expect(dialog).toContainText('新版本已保存，正在解析')
  expect(f.writes).toHaveLength(2)
  expect(f.writes[1]).toEqual(f.writes[0])
  expect(f.uploadKeys).toHaveLength(1)
  // 用同一个原生读取器检查实际上传文件，不能只以接口受理证明编辑内容已经写入。
  const result = await page.evaluate(async (bytes) => {
    const path = '/src/hooks/useImport.ts'
    const { readPPTXFile } = await import(path)
    const doc = await readPPTXFile(new File([new Uint8Array(bytes)], 'saved.pptx'))
    return { count: doc.slides.length, text: JSON.stringify(doc.slides) }
  }, Array.from(f.uploaded!))
  expect(result.count).toBe(2)
  expect(result.text).toContain('调整后的经营汇报模板')
  expect(errors).toEqual([])
  await page.screenshot({ path: info.outputPath('template-saved-1440.png') })
})

async function setupTeam(page: Page) {
  await setup(page)
  const team = { id: newVersionId, name: '设计团队', revision: 1, actions: ['template.read'] }
  await page.route('**/api/v1/workspaces', (route) =>
    route.fulfill(protocolResponse({ json: list([team]) }))
  )
  await page.route(`**/api/v1/workspaces/${team.id}`, (route) =>
    route.fulfill(protocolResponse({ json: team }))
  )
  await page.reload()
}

test('模板预览模块仍在加载时可以通过命令切换空间，迟到的模块不再打开预览', async ({ page }) => {
  await setupTeam(page)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const preview = /\/src\/modules\/templates\/TemplateWorkspace\.vue(?:\?.*)?$/
  await page.route(preview, async (route) => {
    await gate
    await route.continue()
  })
  let loaded: ReturnType<Page['waitForResponse']>
  try {
    await page.getByRole('button', { name: '在线预览: 年度经营品牌模板', exact: true }).click()
    await expect(page.getByText('正在加载模板预览…')).toBeVisible()
    await page.keyboard.press('Control+k')
    await page.getByRole('button', { name: /切换到团队空间/ }).click()
    await expect(page.getByRole('button', { name: '切换工作空间范围' })).toContainText('设计团队')
    loaded = page.waitForResponse(preview)
  } finally {
    release()
  }
  await (await loaded).finished()
  await expect(page.locator('#template-workspace-title')).toHaveCount(0)
  expect(await page.pageErrors()).toEqual([])
})

test('未保存模板切换空间必须确认，取消保留原稿，放弃后进入目标团队', async ({ page }) => {
  await setupTeam(page)
  await page.getByRole('button', { name: '在线预览: 年度经营品牌模板', exact: true }).click()
  await page.getByRole('button', { name: '编辑模板', exact: true }).click()
  const text = page
    .locator('.center-body .element-content')
    .filter({ hasText: '年度经营与增长计划' })
    .first()
  await text.dblclick()
  await text.locator('.ProseMirror').fill('切换前的模板草稿')
  const switcher = page.getByRole('button', { name: '切换工作空间范围' })
  await switcher.click()
  await page.getByRole('menuitem', { name: /设计团队/ }).click()
  await page.getByRole('button', { name: '继续编辑' }).click()
  await expect(switcher).toContainText('个人工作空间')
  await expect(page.locator('.center-body')).toContainText('切换前的模板草稿')
  await page.keyboard.press('Control+k')
  const commands = page.getByRole('dialog', { name: '全局命令面板' })
  await expect(commands).toBeVisible()
  await expect(commands.getByRole('button', { name: /导入本地/ })).toHaveCount(0)
  await commands.getByRole('button', { name: /切换到团队空间/ }).click()
  await page.getByRole('button', { name: '放弃调整并关闭' }).click()
  await expect(switcher).toContainText('设计团队')
  await expect(page.locator('.pptist-editor')).toHaveCount(0)
})

test('未保存调整关闭前提示，撤权后清空编辑工作区', async ({ page }) => {
  await setup(page)
  await page.getByRole('button', { name: '在线预览: 年度经营品牌模板', exact: true }).click()
  const dialog = page.getByRole('region', { name: '年度经营品牌模板' })
  await dialog.getByRole('button', { name: '编辑模板', exact: true }).click()
  const element = dialog
    .locator('.center-body .element-content')
    .filter({ hasText: '年度经营与增长计划' })
    .first()
  await expect(element).toBeVisible({ timeout: 15000 })
  await element.dblclick()
  await element.locator('.ProseMirror').fill('保留我的模板修改')
  await dialog.getByRole('button', { name: '返回模板列表', exact: true }).click()
  await expect(dialog.getByText('模板有未保存的调整，是否放弃并关闭？')).toBeVisible()
  await dialog.getByRole('button', { name: '继续编辑', exact: true }).click()
  // 主区预览取消了模态背景隔离，顶栏离开也必须经过相同的草稿保护。
  await navigate(page, '工作台')
  await expect(dialog.getByText('模板有未保存的调整，是否放弃并关闭？')).toBeVisible()
  await expect(page).toHaveURL(/#\/templates/)
  await dialog.getByRole('button', { name: '继续编辑', exact: true }).click()
  await page.goBack()
  await expect(dialog.getByText('模板有未保存的调整，是否放弃并关闭？')).toBeVisible()
  await expect(page).toHaveURL(/#\/templates/)
  await dialog.getByRole('button', { name: '继续编辑', exact: true }).click()
  await expect(
    dialog.locator('.center-body .element-content').filter({ hasText: '保留我的模板修改' }).first()
  ).toBeVisible()
  await page.evaluate(async () => {
    const path = '/src/modules/identity/session.ts'
    const { useSession } = await import(path)
    useSession().me.personalActions = []
  })
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('保留我的模板修改', { exact: true })).toHaveCount(0)
})

test('只有模板读取权限时仍可直接预览实际样本，无须下载原件', async ({ page }) => {
  await setup(page, '16:9', true, false, true)
  const assets: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('/assets/')) assets.push(request.url())
  })
  await page.getByRole('button', { name: '在线预览: 年度经营品牌模板', exact: true }).click()
  const dialog = page.getByRole('region', { name: '年度经营品牌模板' })
  await expect(
    dialog
      .locator('.template-preview-canvas')
      .getByRole('img', { name: 'PPTist 原生候选页面', exact: true })
  ).toBeVisible()
  await expect(dialog.getByRole('button', { name: '编辑模板', exact: true })).toBeDisabled()
  expect(assets).toEqual([])
})

for (const status of ['failed', 'expired'] as const) {
  for (const refresh of [false, true]) {
    test(`上传${status}后${refresh ? '刷新恢复' : '当前页面'}可继续调整并保存，保留实际编辑内容`, async ({
      page,
    }, info) => {
      const f = await setup(page)
      f.uploadStatus = status
      await page.getByRole('button', { name: '在线预览: 年度经营品牌模板', exact: true }).click()
      let dialog = page.getByRole('region', { name: '年度经营品牌模板' })
      await dialog.getByRole('button', { name: '编辑模板', exact: true }).click()
      const text = '失败恢复后保留的品牌模板'
      const element = dialog
        .locator('.center-body .element-content')
        .filter({ hasText: '年度经营与增长计划' })
        .first()
      await expect(element).toBeVisible({ timeout: 15000 })
      await element.dblclick()
      await element.locator('.ProseMirror').fill(text)
      await dialog.getByRole('heading').click()
      await dialog.getByRole('button', { name: '保存为新版本', exact: true }).click()
      const reset = () =>
        dialog.getByRole('button', { name: '结束本次保存并继续调整', exact: true })
      await expect(reset()).toBeEnabled()
      expect(f.writes).toHaveLength(0)
      if (refresh) {
        await page.reload()
        await navigate(page, '模板与布局')
        await page.getByRole('button', { name: '在线预览: 年度经营品牌模板', exact: true }).click()
        dialog = page.getByRole('region', { name: '年度经营品牌模板' })
        await expect(reset()).toBeEnabled()
        await expect(dialog).toContainText('保存未完成，已保留本次调整')
      }
      await page.screenshot({ path: info.outputPath('upload-terminated-1440.png') })
      await reset().focus()
      await reset().press('Enter')
      await expect(dialog.locator('.center-body')).toContainText(text)
      const save = dialog.getByRole('button', { name: '保存为新版本', exact: true })
      await expect(save).toBeEnabled()
      for (const width of [1440, 1920]) {
        await page.setViewportSize({ width, height: 1000 })
        expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
        await page.screenshot({ path: info.outputPath(`upload-resumed-${width}.png`) })
      }
      f.uploadStatus = null
      await save.click()
      await expect(dialog).toContainText('新版本已保存，正在解析')
      expect(f.writes).toHaveLength(1)
      expect(f.uploadKeys).toHaveLength(2)
      expect(f.uploadKeys[0]).not.toBe(f.uploadKeys[1])
      const savedText = await page.evaluate(async (bytes) => {
        const path = '/src/hooks/useImport.ts'
        const { readPPTXFile } = await import(path)
        const doc = await readPPTXFile(new File([new Uint8Array(bytes)], 'saved.pptx'))
        return JSON.stringify(doc.slides)
      }, Array.from(f.uploaded!))
      expect(savedText).toContain(text)
    })
  }
}
