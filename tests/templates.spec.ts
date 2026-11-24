import { protocolResponse } from './protocol-fixture'
import { expect, test } from '@playwright/test'
import { navigate } from './navigation'
import { checkDesktopDialog } from './desktop-dialog'
import { createHash } from 'node:crypto'
import { draftFixture } from './page-draft-fixture'

const owner = '00000000-0000-4000-8000-000000000001',
  a = '00000000-0000-4000-8000-000000000002',
  b = '00000000-0000-4000-8000-000000000003',
  now = '2026-10-11T00:00:00Z'
const template = (id: string, name: string) => ({
  id,
  name,
  revision: 1,
  status: 'draft',
  publishedVersionId: null,
  ownerId: owner,
  workspaceId: null,
  visibility: 'private',
})

test('切换团队范围后，迟到的旧团队模板列表不能覆盖个人列表', async ({ page }) => {
  const workspace = {
    id: crypto.randomUUID(),
    name: '模板团队',
    revision: 1,
    actions: ['template.read'],
  }
  let release: (() => void) | undefined
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path === '/templates' && request.headers()['x-workspace-id'] === workspace.id) {
      await delayed
      return route.fulfill(
        protocolResponse({
          json: list([
            { ...template(b, '迟到团队模板'), workspaceId: workspace.id, visibility: 'workspace' },
          ]),
        })
      )
    }
    const data =
      path === '/me'
        ? {
            user: { id: owner, displayName: '模板用户' },
            csrfToken: 'test',
            personalActions: ['template.read'],
            platformActions: [],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          }
        : path === '/workspaces'
          ? list([workspace])
          : path === `/workspaces/${workspace.id}`
            ? workspace
            : path === '/templates'
              ? list([template(a, '个人模板')])
              : list([])
    return route.fulfill(protocolResponse({ json: data }))
  })
  await page.goto('/')
  await navigate(page, '模板与布局')
  const scope = page.getByRole('combobox', { name: '模板范围', exact: true })
  const teamRequest = page.waitForRequest(
    (req) => req.url().includes('/templates?') && req.headers()['x-workspace-id'] === workspace.id
  )
  await scope.selectOption(workspace.id)
  await teamRequest
  await scope.selectOption('personal')
  await expect(page.getByRole('heading', { name: '个人模板', exact: true })).toBeVisible()
  const lateResponse = page.waitForResponse(
    (res) =>
      res.url().includes('/templates?') &&
      res.request().headers()['x-workspace-id'] === workspace.id
  )
  release!()
  await lateResponse
  await expect(page.getByRole('heading', { name: '个人模板', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '迟到团队模板', exact: true })).toHaveCount(0)
})

test('模板显示实际阻断报告，布局保存和验证未知请求保持原身份', async ({ page }, info) => {
  const layoutId = '00000000-0000-4000-8000-000000000004'
  let current = {
    ...version(a),
    mapping: { layouts: [{ layoutId, confirmed: false, slots: [] }] },
    mappingHash: 'a'.repeat(64),
    parserSnapshot: {
      parserId: 'pptx-package-graph',
      parserVersion: '1',
      adapterVersion: 'template-parse-v1',
      inputSha256: 'b'.repeat(64),
      configVersion: 1,
      configHash: 'c'.repeat(64),
      artifactAssetId: null,
      languageDataDigest: null,
      warnings: [],
    },
    generationReadiness: {
      state: 'blocked',
      packageHash: null,
      issues: [
        {
          code: 'UNSUPPORTED_OBJECT',
          localKey: null,
          field: 'generationPackage',
          message: '原生转换和实际渲染验证尚未完成',
        },
      ],
    },
    blockingIssueCount: 1,
  }
  let validationWrites = 0,
    key = '',
    body: unknown
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path === `/template-versions/${a}/preview`) {
      // 布局侧栏会独立读取预览包；返回真实契约形状，避免列表夹具制造协议错误。
      await route.fulfill(
        protocolResponse({
          json: {
            templateVersionId: a,
            revision: current.revision,
            inputHash: 'a'.repeat(64),
            packageHash: 'b'.repeat(64),
            bundleHash: 'c'.repeat(64),
            samples: [
              {
                sampleId: a,
                prototypeId: layoutId,
                kind: 'original',
                model: draftFixture().workspace.documentModel,
              },
            ],
          },
        })
      )
      return
    }
    if (path === `/template-versions/${a}/mapping`) {
      expect(request.method()).toBe('PATCH')
      current = {
        ...current,
        revision: 2,
        mapping: request.postDataJSON(),
        mappingHash: 'd'.repeat(64),
      }
      await route.fulfill(protocolResponse({ json: current }))
      return
    }
    if (path === `/template-versions/${a}/validations`) {
      validationWrites++
      if (validationWrites === 1) {
        key = request.headers()['idempotency-key']!
        body = request.postDataJSON()
        await route.abort('failed')
        return
      }
      expect(request.headers()['idempotency-key']).toBe(key)
      expect(request.postDataJSON()).toEqual(body)
      expect(request.headers()['if-match']).toBe('"2"')
      await route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: owner,
            taskId: b,
            resourceId: a,
            statusUrl: `/api/v1/tasks/${b}`,
            resourceUrl: `/api/v1/template-versions/${a}`,
          },
        })
      )
      return
    }
    const data =
      path === '/me'
        ? {
            user: { id: owner, displayName: '模板管理员' },
            csrfToken: 'test',
            personalActions: ['template.read', 'template.manage'],
            platformActions: [],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          }
        : path === '/templates'
          ? list([template(a, '经营模板')])
          : path === `/templates/${a}/versions`
            ? list([current])
            : path === `/template-versions/${a}`
              ? current
              : list([])
    await route.fulfill(protocolResponse({ json: data }))
  })
  await page.goto('/')
  await navigate(page, '模板与布局')
  await expect(page.getByRole('button', { name: '＋ 导入模板' })).toBeDisabled()
  await page.getByRole('button', { name: '查看版本' }).click()
  await page.getByRole('button', { name: '查看报告与布局' }).click()
  await expect(page.getByText('原生转换和实际渲染验证尚未完成')).toBeVisible()
  await expect(page.getByRole('button', { name: '发布版本', exact: true })).toBeDisabled()
  await page.getByLabel('确认布局 1 的槽位语义').check()
  await page.getByRole('button', { name: '保存布局确认' }).click()
  await expect(page.getByRole('status').filter({ hasText: '布局确认已保存' })).toBeVisible()
  await page.getByRole('button', { name: '验证当前版本' }).click()
  await expect(page.getByRole('alert')).toContainText('尚未确认')
  await expect(
    page
      .getByRole('region', { name: '经营模板 · 版本' })
      .getByRole('button', { name: '返回模板列表', exact: true })
  ).toBeDisabled()
  await page.getByRole('button', { name: '核对上次操作' }).click()
  await expect(page.getByRole('status').filter({ hasText: '验证已受理' })).toBeVisible()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`template-report-${width}.png`), fullPage: true })
  }
})
const version = (id: string) => ({
  id,
  templateId: id,
  revision: 1,
  sourceAssetId: owner,
  status: 'draft',
  mapping: null,
  validationId: null,
  blockingIssueCount: 0,
  parserSnapshot: null,
  capabilityReport: null,
  contentSha256: null,
  fontManifestHash: null,
  mappingHash: null,
  generationReadiness: { state: 'preparing', packageHash: null, issues: [] },
})

for (const team of [false, true]) {
  test(`固定${team ? '团队' : '个人'}模板起稿：未决请求跨页面和刷新保持原版本、正文、范围和幂等键`, async ({
    page,
  }, info) => {
    const workspace = {
      id: crypto.randomUUID(),
      name: '品牌团队',
      revision: 1,
      actions: ['template.read'],
    }
    const writes: Array<{ key: string; body: unknown; workspace?: string }> = []
    await page.route('**/api/v1/**', async (route) => {
      const request = route.request(),
        path = new URL(request.url()).pathname.replace('/api/v1', '')
      if (path === '/decks' && request.method() === 'POST') {
        writes.push({
          key: request.headers()['idempotency-key']!,
          body: request.postDataJSON(),
          workspace: request.headers()['x-workspace-id'],
        })
        expect(request.headers()['x-workspace-id']).toBe(team ? workspace.id : undefined)
        expect(request.headers()['x-csrf-token']).toBe('test')
        if (writes.length === 1) return route.abort('failed')
        return route.fulfill(
          protocolResponse({
            status: 201,
            json: {
              deck: {
                id: b,
                ownerId: owner,
                workspaceId: null,
                title: '固定版本新稿',
                revision: 1,
                status: 'draft',
                currentVersionId: null,
                templateVersionId: a,
                favorite: false,
                updatedAt: now,
                trashedAt: null,
                purgeAfter: null,
              },
              initializationTaskId: null,
            },
          })
        )
      }
      if (path === `/workspaces/${workspace.id}`)
        return route.fulfill(protocolResponse({ json: workspace }))
      const data =
        path === '/me'
          ? {
              user: { id: owner, displayName: '模板创作者' },
              csrfToken: 'test',
              personalActions: ['template.read', 'deck.create', 'deck.read'],
              platformActions: [],
              session: {
                createdAt: now,
                idleExpiresAt: now,
                absoluteExpiresAt: now,
                authorizationRevision: 1,
                identityCheckedAt: now,
              },
            }
          : path === '/workspaces'
            ? list(team ? [workspace] : [])
            : path === '/templates'
              ? list([
                  {
                    ...template(a, '已验证品牌模板'),
                    status: 'published',
                    publishedVersionId: a,
                    ...(team ? { workspaceId: workspace.id, visibility: 'workspace' } : {}),
                  },
                ])
              : path === `/templates/${a}/versions`
                ? list(
                    [a, b].map((id) => ({
                      ...version(id),
                      templateId: a,
                      status: 'published',
                      generationReadiness: {
                        state: 'ready',
                        packageHash: 'a'.repeat(64),
                        issues: [],
                      },
                    }))
                  )
                : list([])
      await route.fulfill(protocolResponse({ json: data }))
    })
    await page.goto('/')
    await navigate(page, '模板与布局')
    if (team)
      await page.getByRole('combobox', { name: '模板范围', exact: true }).selectOption(workspace.id)
    await page.getByRole('button', { name: '查看版本', exact: true }).click()
    await page.getByRole('button', { name: '使用此版本创作' }).first().click()
    const dialog = page.getByRole('dialog', { name: '新建演示文稿' })
    await expect(dialog).toContainText(a)
    await page.getByLabel('文稿名称', { exact: true }).fill('固定版本新稿')
    await page.getByRole('button', { name: '从模板创建文稿', exact: true }).click()
    await expect(dialog.getByRole('alert')).toBeVisible()
    await dialog.getByRole('button', { name: '关闭', exact: true }).click()
    await page.reload()
    await navigate(page, '模板与布局')
    if (team)
      await page.getByRole('combobox', { name: '模板范围', exact: true }).selectOption(workspace.id)
    await page.getByRole('button', { name: '查看版本', exact: true }).click()
    await page.getByRole('button', { name: '使用此版本创作' }).last().click()
    await expect(dialog).toContainText(a)
    await expect(page.getByLabel('文稿名称', { exact: true })).toHaveValue('固定版本新稿')
    await expect(page.getByLabel('文稿名称', { exact: true })).toBeDisabled()
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await page.screenshot({
        path: info.outputPath(`template-start-${width}.png`),
        fullPage: true,
      })
    }
    await page.getByRole('button', { name: '核对上次创建', exact: true }).click()
    await expect(dialog).not.toBeVisible()
    expect(writes).toHaveLength(2)
    expect(writes[1]).toEqual(writes[0])
    expect(writes[0]!.body).toEqual({
      title: '固定版本新稿',
      origin: 'template',
      templateVersionId: a,
    })
    expect(
      await page.evaluate(
        (id) =>
          sessionStorage.getItem(
            `aippt:0.5.0:document-rules.v1:00000000-0000-4000-8000-000000000099:aippt:deck-create:${id}`
          ),
        owner
      )
    ).toBeNull()
  })
}

test('模板起稿区分未就绪、未发布与缺创建权限，不发送创建请求', async ({ page }) => {
  let canCreate = true
  let writes = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (route.request().method() === 'POST') writes++
    const data =
      path === '/me'
        ? {
            user: { id: owner, displayName: '模板只读账号' },
            csrfToken: 'test',
            personalActions: ['template.read', ...(canCreate ? ['deck.create'] : [])],
            platformActions: [],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          }
        : path === '/templates'
          ? list([{ ...template(a, '未完成模板'), status: 'published', publishedVersionId: a }])
          : path === `/templates/${a}/versions`
            ? list([
                {
                  ...version(a),
                  status: 'published',
                  ...(!canCreate
                    ? {
                        generationReadiness: {
                          state: 'ready',
                          packageHash: 'a'.repeat(64),
                          issues: [],
                        },
                      }
                    : {}),
                },
                {
                  ...version(b),
                  ...(!canCreate ? { status: 'published' } : {}),
                  generationReadiness: { state: 'ready', packageHash: 'b'.repeat(64), issues: [] },
                },
              ])
            : list([])
    await route.fulfill(protocolResponse({ json: data }))
  })
  await page.goto('/')
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  for (const button of await page.getByRole('button', { name: '使用此版本创作' }).all())
    await expect(button).toBeDisabled()
  canCreate = false
  await page.reload()
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  for (const button of await page.getByRole('button', { name: '使用此版本创作' }).all())
    await expect(button).toBeDisabled()
  expect(writes).toBe(0)
})
const list = (items: unknown[]) => ({ items, nextCursor: null, totalCount: null, snapshotAt: now })

test('模板未知写入跨分区保留原键与正文，版本乱序及失败不展示旧结果', async ({ page }, info) => {
  let writes = 0,
    key = '',
    body: unknown,
    releaseA: (() => void) | undefined
  let aReads = 0
  const file = Buffer.from('template upload contract fixture')
  const sha256 = createHash('sha256').update(file).digest('hex')
  let uploaded = false
  const upload = () => ({
    id: owner,
    status: uploaded ? 'ready' : 'uploading',
    expiresAt: '2030-01-01T00:00:00Z',
    parts: uploaded
      ? []
      : [
          {
            partNumber: 1,
            offsetBytes: 0,
            lengthBytes: file.length,
            url: 'https://storage.test/template',
          },
        ],
    assetId: uploaded ? owner : null,
    purpose: 'template',
    revision: 1,
    taskId: null,
    failure: null,
    configVersion: 1,
    actualSha256: uploaded ? sha256 : null,
    pagePreview: null,
  })
  await page.route('https://storage.test/template', async (route) => {
    expect(route.request().postDataBuffer()).toEqual(file)
    await route.fulfill(
      protocolResponse({
        status: 200,
        headers: { etag: 'original-part', 'access-control-expose-headers': 'etag' },
      })
    )
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path === '/uploads' || path === `/uploads/${owner}`) {
      await route.fulfill(protocolResponse({ json: upload() }))
      return
    }
    if (path === `/uploads/${owner}/completion`) {
      uploaded = true
      await route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: owner,
            resourceId: owner,
            taskId: b,
            statusUrl: `/api/v1/tasks/${b}`,
            resourceUrl: `/api/v1/uploads/${owner}`,
          },
        })
      )
      return
    }
    if (path === '/templates' && request.method() === 'POST') {
      writes++
      if (writes === 1 || writes === 5) {
        key = request.headers()['idempotency-key']!
        body = request.postDataJSON()
      }
      expect(request.headers()['idempotency-key']).toBe(key)
      expect(request.postDataJSON()).toEqual(body)
      if (writes === 1) await route.abort('failed')
      else if (writes === 2)
        await route.fulfill(protocolResponse({ status: 503, json: { message: '回执不可用' } }))
      else if (writes === 3) await route.fulfill(protocolResponse({ status: 202, json: {} }))
      else if (writes === 5)
        await route.fulfill(
          protocolResponse({ status: 422, json: { message: '模板参数被明确拒绝' } })
        )
      else
        await route.fulfill(
          protocolResponse({
            status: 202,
            json: {
              requestId: owner,
              resourceId: a,
              taskId: b,
              statusUrl: `/api/v1/tasks/${b}`,
              resourceUrl: `/api/v1/templates/${a}`,
            },
          })
        )
      return
    }
    if (path === `/templates/${a}/versions`) {
      // 封面预读最新草稿；乱序用例只延迟用户主动打开的完整版本列表。
      if (new URL(request.url()).searchParams.get('limit') === '1')
        return route.fulfill(protocolResponse({ json: list([]) }))
      aReads++
      if (aReads === 1)
        await new Promise<void>((resolve) => {
          releaseA = resolve
        })
      else {
        await route.fulfill(protocolResponse({ status: 503, json: { message: '版本读取失败' } }))
        return
      }
      await route.fulfill(protocolResponse({ json: list([version(a)]) }))
      return
    }
    const data =
      path === '/me'
        ? {
            user: { id: owner, displayName: '模板管理员' },
            csrfToken: 'test',
            personalActions: ['template.read', 'template.create', 'asset.create', 'asset.owner'],
            platformActions: [],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          }
        : path === '/templates'
          ? list([template(a, '模板甲'), template(b, '模板乙')])
          : path === `/templates/${b}/versions`
            ? list([version(b)])
            : list([])
    await route.fulfill(protocolResponse({ json: data }))
  })
  await page.goto('/')
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '＋ 导入模板' }).click()
  await page.getByLabel('模板名称').fill('新模板')
  await page.getByLabel('模板原件（PPTX）').setInputFiles({
    name: 'brand.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: file,
  })
  await page.getByRole('button', { name: '提交验证', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('原请求已保留')
  await page
    .getByRole('dialog', { name: '导入模板' })
    .getByRole('button', { name: '关闭', exact: true })
    .click()
  await navigate(page, '我的知识库')
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '＋ 导入模板' }).click()
  await expect(page.getByLabel('模板名称')).toBeDisabled()
  await page.reload()
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '＋ 导入模板' }).click()
  await expect(page.getByText(`brand.pptx · ${file.length} B · 原文件已保留`)).toBeVisible()
  expect(writes).toBe(1)
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect(page.getByRole('button', { name: '提交验证', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: '核对上次请求' }).click()
  }
  await expect(page.getByRole('dialog', { name: '导入模板' }).getByRole('status')).toContainText(
    '模板已受理'
  )
  expect(writes).toBe(4)
  await page.getByRole('button', { name: '结束本次导入' }).click()
  await page
    .getByLabel('模板原件（PPTX）')
    .setInputFiles({ name: 'brand.pptx', mimeType: 'application/zip', buffer: file })
  await page.getByRole('button', { name: '提交验证', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '导入模板' }).getByRole('alert')).toContainText(
    '模板参数被明确拒绝'
  )
  await expect(page.getByRole('button', { name: '核对上次请求' })).toHaveCount(0)
  await page.getByRole('button', { name: '结束本次导入' }).click()
  await page
    .getByRole('dialog', { name: '导入模板' })
    .getByRole('button', { name: '关闭', exact: true })
    .click()
  await expect(page.getByRole('button', { name: '＋ 导入模板' })).toBeFocused()
  await page.getByRole('button', { name: '列表', exact: true }).click()
  const openA = page.getByRole('row', { name: /模板甲/ }).getByRole('button', { name: '查看版本' })
  await openA.click()
  await expect(page.getByText('正在读取模板版本…')).toBeVisible()
  await expect.poll(() => Boolean(releaseA)).toBe(true)
  await page.getByRole('button', { name: '返回模板列表', exact: true }).click()
  await page
    .getByRole('row', { name: /模板乙/ })
    .getByRole('button', { name: '查看版本' })
    .click()
  const panel = page.getByRole('region', { name: '模板乙 · 版本' })
  await expect(panel.locator(`.template-version-number[data-version-id="${b}"]`)).toBeVisible()
  const oldResponse = page.waitForResponse((response) =>
    response.url().includes(`/templates/${a}/versions`)
  )
  releaseA!()
  await oldResponse
  await expect(panel.locator(`.template-version-number[data-version-id="${a}"]`)).toHaveCount(0)
  await page.getByRole('button', { name: '返回模板列表', exact: true }).click()
  await openA.click()
  const failed = page.getByRole('region', { name: '模板甲 · 版本' })
  await expect(failed.getByRole('alert')).toContainText('版本读取失败')
  await expect(failed.getByRole('table')).toHaveCount(0)
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`template-recovery-${width}.png`),
      fullPage: true,
    })
  }
})

test('模板分片失败后刷新复用原件，后台验证只核对，撤权清理本地文件', async ({ page }, info) => {
  const file = Buffer.from('multipart template contract fixture')
  const sha256 = createHash('sha256').update(file).digest('hex')
  let status = 'uploading',
    failPart = true,
    completions = 0,
    templateWrites = 0,
    denied = false
  let uploadCreates = 0
  const puts: number[] = []
  const accepted = {
    requestId: owner,
    resourceId: a,
    taskId: b,
    statusUrl: `/api/v1/tasks/${b}`,
    resourceUrl: `/api/v1/templates/${a}`,
  }
  await page.route('https://storage.test/template-part/*', async (route) => {
    const part = Number(new URL(route.request().url()).pathname.split('/').at(-1))
    puts.push(part)
    expect(route.request().postDataBuffer()).toEqual(
      part === 1 ? file.subarray(0, 10) : file.subarray(10)
    )
    await route.fulfill(
      protocolResponse({
        status: part === 2 && failPart ? 503 : 200,
        headers: { etag: `part-${part}`, 'access-control-expose-headers': 'etag' },
      })
    )
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path === '/auth/logout') {
      await route.fulfill(
        protocolResponse({ json: { localSessionRevoked: true, endSessionUrl: null } })
      )
      return
    }
    if (path === '/uploads' || path === `/uploads/${owner}`) {
      if (path === '/uploads') {
        uploadCreates++
        expect(request.postDataJSON()).toMatchObject({
          purpose: 'template',
          sha256,
          sizeBytes: file.length,
        })
      }
      if (denied) {
        await route.fulfill(protocolResponse({ status: 403, json: { message: '上传权限已撤销' } }))
        return
      }
      await route.fulfill(
        protocolResponse({
          json: {
            id: owner,
            status,
            expiresAt: '2030-01-01T00:00:00Z',
            parts:
              status === 'uploading'
                ? [
                    {
                      partNumber: 1,
                      offsetBytes: 0,
                      lengthBytes: 10,
                      url: 'https://storage.test/template-part/1',
                    },
                    {
                      partNumber: 2,
                      offsetBytes: 10,
                      lengthBytes: file.length - 10,
                      url: 'https://storage.test/template-part/2',
                    },
                  ]
                : [],
            purpose: 'template',
            revision: 1,
            assetId: null,
            taskId: null,
            failure: null,
            configVersion: 1,
            actualSha256: null,
            pagePreview: null,
          },
        })
      )
      return
    }
    if (path === `/uploads/${owner}/completion`) {
      completions++
      expect(request.postDataJSON()).toEqual({
        sha256,
        parts: [
          { partNumber: 1, etag: 'part-1' },
          { partNumber: 2, etag: 'part-2' },
        ],
      })
      status = 'verifying'
      await route.fulfill(protocolResponse({ status: 503, json: { message: '完成回执暂不可用' } }))
      return
    }
    if (path === '/templates' && request.method() === 'POST') {
      templateWrites++
      await route.fulfill(protocolResponse({ status: 202, json: accepted }))
      return
    }
    await route.fulfill(
      protocolResponse({
        json:
          path === '/me'
            ? {
                user: { id: owner, displayName: '模板管理员' },
                csrfToken: 'test',
                personalActions: [
                  'template.read',
                  'template.create',
                  'asset.create',
                  'asset.owner',
                ],
                platformActions: [],
                session: {
                  createdAt: now,
                  idleExpiresAt: now,
                  absoluteExpiresAt: now,
                  authorizationRevision: 1,
                  identityCheckedAt: now,
                },
              }
            : list([]),
      })
    )
  })
  await page.goto('/')
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '＋ 导入模板' }).click()
  await expect(page.getByRole('heading', { name: '导入模板', exact: true })).toBeFocused()
  await checkDesktopDialog(
    page,
    page.getByRole('dialog', { name: '导入模板' }),
    info,
    'template-import'
  )
  await page
    .getByLabel('模板原件（PPTX）')
    .setInputFiles({ name: 'brand.pptx', mimeType: 'application/zip', buffer: file })
  await page.getByRole('button', { name: '提交验证', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('分片上传失败')
  expect(puts).toEqual([1, 2])
  failPart = false
  await page.reload()
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '＋ 导入模板' }).click()
  await expect(page.getByText(`brand.pptx · ${file.length} B · 原文件已保留`)).toBeVisible()
  expect(puts).toEqual([1, 2])
  await page.getByRole('button', { name: '核对上次请求' }).click()
  await expect(page.getByRole('alert')).toContainText('完成回执暂不可用')
  expect(completions).toBe(1)
  await page.getByRole('button', { name: '核对上次请求' }).click()
  const panel = page.getByRole('dialog', { name: '导入模板' })
  await expect(panel.getByRole('status')).toContainText('后台隔离验证')
  expect(puts).toEqual([1, 2, 1, 2])
  expect(uploadCreates).toBe(1)
  expect(completions).toBe(1)
  expect(templateWrites).toBe(0)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`template-upload-${width}.png`), fullPage: true })
  }
  denied = true
  await page.getByRole('button', { name: '核对上次请求' }).click()
  await expect(panel.getByRole('alert')).toContainText('上传权限已撤销')
  await expect(panel.getByText(/原文件已保留/)).toHaveCount(0)
  denied = false
  await page.reload()
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '＋ 导入模板' }).click()
  await expect(page.getByLabel('模板原件（PPTX）')).toBeVisible()
  await expect(page.getByRole('button', { name: '核对上次请求' })).toHaveCount(0)
  expect(templateWrites).toBe(0)
  await page
    .getByLabel('模板原件（PPTX）')
    .setInputFiles({ name: 'logout.pptx', mimeType: 'application/zip', buffer: file })
  await page.getByRole('button', { name: '提交验证', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '导入模板' }).getByRole('status')).toContainText(
    '后台隔离验证'
  )
  await page
    .getByRole('dialog', { name: '导入模板' })
    .getByRole('button', { name: '关闭', exact: true })
    .click()
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
  await expect(page.getByRole('button', { name: '使用组织账号登录', exact: true })).toBeVisible()
  await page.reload()
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '＋ 导入模板' }).click()
  await expect(page.getByLabel('模板原件（PPTX）')).toBeVisible()
  await expect(page.getByRole('button', { name: '核对上次请求' })).toHaveCount(0)
})
