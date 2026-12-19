import { protocolResponse } from './protocol-fixture'
import { createHash } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { navigate } from './navigation'

const owner = '00000000-0000-4000-8000-000000000001',
  kb = '00000000-0000-4000-8000-000000000002',
  sourceId = '00000000-0000-4000-8000-000000000003',
  assetId = '00000000-0000-4000-8000-000000000004',
  taskId = '00000000-0000-4000-8000-000000000005',
  versionId = '00000000-0000-4000-8000-000000000006',
  now = '2026-10-11T00:00:00Z'
test('资料上传丢响应原键核对、版本与启停、撤权清屏和桌面布局', async ({ page, baseURL }, info) => {
  let createKey = '',
    sourceKey = '',
    creates = 0,
    sourceCreates = 0,
    completes = 0,
    completeKey = '',
    complete = false,
    registered = false,
    revoked = false
  let source = {
    id: sourceId,
    knowledgeBaseId: kb,
    title: '经营资料',
    revision: 1,
    status: 'available',
    currentVersionId: versionId,
    indexGeneration: 0,
    activeTaskId: null,
    enabled: true,
    assetName: '经营.md',
    pendingVersionId: null,
    permissionVersion: 1,
    deletionRevision: 0,
    excerptPolicy: null,
    cleanupTaskId: null,
  }
  const session = () => ({
    id: assetId,
    status: complete ? 'ready' : 'uploading',
    expiresAt: now,
    parts: complete
      ? []
      : [
          {
            partNumber: 1,
            offsetBytes: 0,
            lengthBytes: Buffer.byteLength('# 经营\n收入100万元。'),
            url: `${baseURL}/storage-part`,
          },
        ],
    assetId: complete ? assetId : null,
    purpose: 'source',
    revision: complete ? 2 : 1,
    taskId: complete ? taskId : null,
    failure: null,
    configVersion: 1,
    actualSha256: complete
      ? createHash('sha256').update('# 经营\n收入100万元。').digest('hex')
      : null,
    pagePreview: null,
  })
  await page.route('**/storage-part', async (route) =>
    route.fulfill(
      protocolResponse({
        status: 200,
        headers: { etag: '"part"', 'access-control-expose-headers': 'etag' },
      })
    )
  )
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path === '/uploads' && request.method() === 'POST') {
      creates++
      if (!createKey) createKey = request.headers()['idempotency-key']!
      expect(request.headers()['idempotency-key']).toBe(createKey)
      expect(request.headers()['x-csrf-token']).toBe('sources-csrf')
      await route.fulfill(protocolResponse({ status: 201, json: session() }))
      return
    }
    if (path === `/uploads/${assetId}/completion`) {
      completes++
      if (!completeKey) completeKey = request.headers()['idempotency-key']!
      expect(request.headers()['idempotency-key']).toBe(completeKey)
      complete = true
      if (completes === 1) {
        await route.fulfill(
          protocolResponse({ status: 503, json: { message: '受理回执暂时不可用' } })
        )
        return
      }
      await route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: taskId,
            resourceId: assetId,
            taskId,
            statusUrl: `/api/v1/tasks/${taskId}`,
            resourceUrl: `/api/v1/assets/${assetId}`,
          },
        })
      )
      return
    }
    if (path === `/knowledge-bases/${kb}/documents` && request.method() === 'POST') {
      sourceCreates++
      if (!sourceKey) sourceKey = request.headers()['idempotency-key']!
      expect(request.headers()['idempotency-key']).toBe(sourceKey)
      expect(request.postDataJSON()).toEqual({ assetId, title: '经营资料' })
      registered = true
      if (sourceCreates === 1) {
        await route.fulfill(
          protocolResponse({ status: 503, json: { message: '受理回执暂时不可用' } })
        )
        return
      }
      if (sourceCreates === 2) {
        await route.abort('failed')
        return
      }
      if (sourceCreates === 3) {
        await route.fulfill(protocolResponse({ status: 202, json: {} }))
        return
      }
      await route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: taskId,
            resourceId: sourceId,
            taskId,
            statusUrl: `/api/v1/tasks/${taskId}`,
            resourceUrl: `/api/v1/source-documents/${sourceId}`,
          },
        })
      )
      return
    }
    if (path === `/source-documents/${sourceId}` && request.method() === 'PATCH') {
      expect(request.headers()['if-match']).toBe('"1"')
      source = { ...source, status: 'disabled', enabled: false, revision: 2, permissionVersion: 2 }
      await route.fulfill(protocolResponse({ json: source, headers: { etag: '"2"' } }))
      return
    }
    if (revoked && path.includes('documents')) {
      await route.fulfill(
        protocolResponse({
          status: 403,
          json: { code: 'PERMISSION_DENIED', message: '当前已无资料权限' },
        })
      )
      return
    }
    if (path.endsWith('/indexes'))
      return route.fulfill(
        protocolResponse({
          json: {
            items: [],
            nextCursor: null,
            totalCount: 0,
            snapshotAt: now,
            activeGeneration: null,
          },
        })
      )
    if (path === '/ai/features/embedding')
      return route.fulfill(
        protocolResponse({
          status: 403,
          json: { code: 'PERMISSION_DENIED', message: '没有模型权限' },
        })
      )
    const data =
      path === '/me'
        ? {
            user: { id: owner, displayName: '资料管理员' },
            csrfToken: 'sources-csrf',
            personalActions: [
              'knowledge.read',
              'source.read',
              'source.manage',
              'asset.create',
              'asset.owner',
              'asset.read',
              'asset.download',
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
        : path === '/knowledge-bases'
          ? {
              items: [
                {
                  id: kb,
                  name: '年度经营知识库',
                  description: '资料与版本',
                  ownerId: owner,
                  workspaceId: null,
                  visibility: 'private',
                  revision: 1,
                  documentCount: registered ? 1 : 0,
                },
              ],
              nextCursor: null,
              totalCount: null,
              snapshotAt: now,
            }
          : path === `/uploads/${assetId}`
            ? session()
            : path === `/knowledge-bases/${kb}/documents`
              ? {
                  items: registered ? [source] : [],
                  nextCursor: null,
                  totalCount: null,
                  snapshotAt: now,
                }
              : path === `/source-documents/${sourceId}`
                ? source
                : path === `/source-documents/${sourceId}/versions`
                  ? {
                      items: [
                        {
                          id: versionId,
                          sourceId,
                          version: 1,
                          assetId,
                          assetName: '经营.md',
                          state: 'ready',
                          active: true,
                          taskId,
                          createdAt: now,
                          parserSnapshot: null,
                          parseArtifactAssetId: assetId,
                          chunkerVersion: 'unindexed',
                          chunkConfigVersion: 1,
                          manifestHash: 'a'.repeat(64),
                          failure: null,
                        },
                      ],
                      nextCursor: null,
                      totalCount: null,
                      snapshotAt: now,
                    }
                  : { items: [], nextCursor: null, totalCount: null, snapshotAt: now }
    await route.fulfill(
      protocolResponse({
        json: data,
        headers: path === `/source-documents/${sourceId}` ? { etag: `"${source.revision}"` } : {},
      })
    )
  })
  await page.goto('/')
  await navigate(page, '我的知识库')
  const open = page
    .getByRole('complementary', { name: '知识库', exact: true })
    .getByRole('button', { name: /年度经营知识库/ })
    .first()
  await open.click()
  await page.getByRole('button', { name: '＋ 添加文档', exact: true }).click()
  await page.getByLabel('原件文件').setInputFiles({
    name: '经营.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# 经营\n收入100万元。'),
  })
  await page.getByLabel('资料标题').fill('经营资料')
  await page.getByRole('button', { name: '上传资料', exact: true }).click()
  const discard = page.getByRole('button', { name: '结束本次上传', exact: true })
  await expect(discard).toBeEnabled()
  await expect(page.getByText('资料读取失败。', { exact: true })).toHaveCount(0)
  await expect(page.getByText('暂无资料，上传原件后开始整理。', { exact: true })).toBeVisible()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await discard.focus()
    await expect(discard).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({
      path: info.outputPath(`source-upload-recovery-${width}.png`),
      fullPage: true,
    })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByRole('button', { name: '关闭上传', exact: true }).click()
  await expect(page.getByRole('button', { name: /知识库设置$/ })).toBeDisabled()
  await page.getByRole('button', { name: '核对上次请求', exact: true }).click()
  await expect.poll(() => sourceCreates).toBe(1)
  await expect(page.getByRole('button', { name: '核对上次请求', exact: true })).toBeEnabled()
  await expect(page.getByText('受理回执暂时不可用', { exact: true })).toBeVisible()
  await expect(discard).toHaveCount(0)
  await page.reload()
  await navigate(page, '我的知识库')
  await expect(page.getByText('已恢复原件与原请求，请核对上次请求继续。')).toBeVisible()
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect(page.getByLabel('原件文件')).toBeDisabled()
    await page.getByRole('button', { name: '核对上次请求', exact: true }).click()
    await expect.poll(() => sourceCreates).toBe(attempt + 2)
    if (attempt < 2)
      await expect(page.getByRole('button', { name: '核对上次请求', exact: true })).toBeEnabled()
  }
  expect(creates).toBe(1)
  expect(completes).toBe(1)
  expect(sourceCreates).toBe(4)
  await expect(page.getByRole('cell', { name: /经营资料 经营\.md$/ })).toBeVisible()
  await page.getByRole('button', { name: '停用', exact: true }).click()
  await expect(page.getByRole('cell', { name: '已停用', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  await expect(page.getByRole('heading', { name: '经营资料 · 原件版本' })).toBeVisible()
  await expect(page.getByRole('cell', { name: '已就绪 · 当前有效版', exact: true })).toBeVisible()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: info.outputPath(`formal-sources-${width}.png`), fullPage: true })
  }
  revoked = true
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: '经营资料 · 原件版本' })).toHaveCount(0)
  await page.getByRole('button', { name: '刷新资料', exact: true }).click()
  await expect(page.getByRole('cell', { name: /经营资料 经营\.md$/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '下载原件', exact: true })).toHaveCount(0)
  await page.getByRole('heading', { name: '年度经营知识库', exact: true }).press('Escape')
  await expect(open).toBeFocused()
})
