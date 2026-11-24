import { protocolResponse } from './protocol-fixture'
import { createHash } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { navigate } from './navigation'

test('双标签上传冲突恢复原请求，旧结束按钮不删除未知登记，刷新仍用原键', async ({
  page,
  context,
  baseURL,
}, info) => {
  const ownerId = '70000000-0000-4000-8000-000000000001'
  const knowledgeId = '70000000-0000-4000-8000-000000000002'
  const assetId = '70000000-0000-4000-8000-000000000003'
  const now = '2026-10-19T00:00:00Z'
  const content = Buffer.from('原件甲')
  const list = { items: [], nextCursor: null, totalCount: 0, snapshotAt: now }
  let created = 0,
    completed = false,
    ready = false
  const registrations: { key: string; body: unknown }[] = []
  const accepted = {
    requestId: assetId,
    resourceId: assetId,
    taskId: assetId,
    statusUrl: `/api/v1/tasks/${assetId}`,
    resourceUrl: `/api/v1/source-documents/${assetId}`,
  }
  const upload = () => ({
    id: assetId,
    status: ready ? 'ready' : completed ? 'verifying' : 'uploading',
    expiresAt: '2099-01-01T00:00:00Z',
    parts: completed
      ? []
      : [{ partNumber: 1, offsetBytes: 0, lengthBytes: content.length, url: `${baseURL}/part` }],
    assetId: ready ? assetId : null,
    purpose: 'source',
    revision: 1,
    taskId: completed ? assetId : null,
    failure: null,
    configVersion: 1,
    actualSha256: ready ? createHash('sha256').update(content).digest('hex') : null,
    pagePreview: null,
  })
  // 两页共享契约夹具与真实浏览器存储，逐步推进后台验证以控制竞争时序。
  await context.route('**/part', (route) =>
    route.fulfill(
      protocolResponse({
        status: 200,
        headers: { etag: '"part"', 'access-control-expose-headers': 'etag' },
      })
    )
  )
  await context.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path === '/uploads') {
      created++
      return route.fulfill(protocolResponse({ status: 201, json: upload() }))
    }
    if (path === `/uploads/${assetId}/completion`) {
      completed = true
      return route.fulfill(protocolResponse({ status: 202, json: accepted }))
    }
    if (path === `/uploads/${assetId}`) return route.fulfill(protocolResponse({ json: upload() }))
    if (path === `/knowledge-bases/${knowledgeId}/documents` && request.method() === 'POST') {
      registrations.push({
        key: request.headers()['idempotency-key'],
        body: request.postDataJSON(),
      })
      return registrations.length === 1
        ? route.fulfill(protocolResponse({ status: 503, json: { message: '登记回执暂时不可用' } }))
        : route.fulfill(protocolResponse({ status: 202, json: accepted }))
    }
    if (path === '/ai/features/embedding')
      return route.fulfill(protocolResponse({ status: 403, json: { message: '没有模型读取权限' } }))
    return route.fulfill(
      protocolResponse({
        json:
          path === '/me'
            ? {
                user: { id: ownerId, displayName: '资料管理员' },
                csrfToken: 'csrf',
                personalActions: [
                  'knowledge.read',
                  'source.read',
                  'source.manage',
                  'asset.create',
                  'asset.owner',
                  'asset.read',
                ],
                platformActions: [],
                session: {
                  createdAt: now,
                  idleExpiresAt: now,
                  absoluteExpiresAt: now,
                  identityCheckedAt: now,
                  authorizationRevision: 1,
                },
              }
            : path === '/knowledge-bases'
              ? {
                  ...list,
                  items: [
                    {
                      id: knowledgeId,
                      name: '上传测试知识库',
                      description: '',
                      ownerId,
                      workspaceId: null,
                      visibility: 'private',
                      revision: 1,
                      documentCount: 0,
                      enabledDocumentCount: 0,
                    },
                  ],
                  totalCount: 1,
                }
              : path.endsWith('/indexes')
                ? { ...list, activeGeneration: null }
                : list,
      })
    )
  })
  const other = await context.newPage()
  const open = async (target: typeof page) => {
    await target.goto('/')
    await navigate(target, '我的知识库')
    await target.getByRole('button', { name: '查看资料', exact: true }).click()
    await target.getByRole('button', { name: '＋ 添加文档', exact: true }).click()
    await expect(target.getByLabel('原件文件')).toBeEnabled()
  }
  await Promise.all([open(page), open(other)])
  await page.getByLabel('原件文件').setInputFiles({
    name: '原件甲.txt',
    mimeType: 'text/plain',
    buffer: content,
  })
  await page.getByRole('button', { name: '上传资料', exact: true }).click()
  await expect(page.getByText('原件正在后台验证，请稍后核对。')).toBeVisible()
  await other.getByLabel('原件文件').setInputFiles({
    name: '原件乙.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('原件乙'),
  })
  await other.getByRole('button', { name: '上传资料', exact: true }).click()
  const conflict = other.getByText(
    '其他页面已有上传或更新了进度。已恢复该请求，请先核对，再重新选择本次原件。',
    { exact: true }
  )
  await expect(conflict).toBeVisible()
  await expect(other.getByLabel('资料标题')).toHaveValue('原件甲')
  const discard = other.getByRole('button', { name: '结束本次上传', exact: true })
  await expect(discard).toBeEnabled()
  expect(created).toBe(1)
  ready = true
  await page.getByRole('button', { name: '核对上次请求', exact: true }).click()
  await expect(page.getByText('登记回执暂时不可用', { exact: true })).toBeVisible()
  // 另一页仍有旧“结束”按钮，删除必须核对磁盘修订，不能相信组件内旧状态。
  await discard.click()
  await expect(discard).toHaveCount(0)
  await expect(conflict).toBeVisible()
  for (const width of [1440, 1920, 2560]) {
    await other.setViewportSize({ width, height: 1000 })
    const reconcile = other.getByRole('button', { name: '核对上次请求', exact: true })
    await reconcile.focus()
    await expect(reconcile).toBeFocused()
    expect(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    )
    await other.evaluate(() => window.scrollTo(0, 0))
    await other.screenshot({
      path: info.outputPath(`upload-conflict-${width}.png`),
      fullPage: true,
    })
  }
  await other.reload()
  await navigate(other, '我的知识库')
  await other.getByRole('button', { name: '查看资料', exact: true }).click()
  await expect(other.getByText('已恢复原件与原请求，请核对上次请求继续。')).toBeVisible()
  await other.getByRole('button', { name: '核对上次请求', exact: true }).click()
  await expect(other.getByText('资料解析已受理，刷新列表查看处理结果。')).toBeVisible()
  expect(registrations).toHaveLength(2)
  expect(registrations[1]).toEqual(registrations[0])
  expect(registrations[0].body).toEqual({ assetId, title: '原件甲' })
  await page.getByRole('button', { name: '核对上次请求', exact: true }).click()
  await expect(page.getByText('原上传记录已结束，请刷新资料核对结果。')).toBeVisible()
  await expect(page.getByLabel('原件文件')).toBeEnabled()
  expect(created).toBe(1)
  expect(registrations).toHaveLength(2)
})
