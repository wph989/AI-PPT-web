import { protocolResponse } from './protocol-fixture'
import { expect, test } from '@playwright/test'
import { publicValidator } from '@aippt/protocol/validate'
import { navigate } from './navigation'

test('索引读取失败不冒充空结果，撤权后清空旧代次与分页', async ({ page }, info) => {
  const id = '70000000-0000-4000-8000-000000000001'
  const now = '2026-10-19T00:00:00Z'
  let status = 503
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: now,
  })
  const index = {
    id,
    knowledgeBaseId: id,
    generation: 1,
    state: 'active',
    modelId: id,
    modelRevision: 1,
    vectorSpaceId: 'space',
    dimensions: 2,
    embeddingInputType: 'text',
    adapterVersion: 'v1',
    preprocessVersion: 'v1',
    taskId: null,
    activatedAt: now,
    sourceSetHash: 'a'.repeat(64),
    manifestHash: 'a'.repeat(64),
    chunkCount: 2,
    completedChunkCount: 2,
    configVersion: 1,
    configHash: 'a'.repeat(64),
    permissionVersion: 1,
    failure: null,
    algorithmVersion: 'v1',
    lexicalTokenizerVersion: 'v1',
    lexicalDictionaryHash: 'a'.repeat(64),
  }
  expect(publicValidator.check('KnowledgeIndex', index)).toEqual([])
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path.endsWith('/indexes'))
      return status === 200
        ? route.fulfill(protocolResponse({ json: { ...list([index]), activeGeneration: 1 } }))
        : route.fulfill(
            protocolResponse({
              status,
              json: {
                code: 'UNAVAILABLE',
                message: status === 403 ? '索引权限已撤销' : '索引暂时不可读',
              },
            })
          )
    const data =
      path === '/me'
        ? {
            user: { id, displayName: '索引观察员' },
            csrfToken: 'csrf',
            personalActions: ['knowledge.read', 'source.read'],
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
          ? list([
              {
                id,
                name: '资料库',
                description: '验证索引',
                ownerId: id,
                workspaceId: null,
                visibility: 'private',
                revision: 1,
                documentCount: 0,
                enabledDocumentCount: 0,
              },
            ])
          : list([])
    return route.fulfill(protocolResponse({ json: data }))
  })
  await page.goto('/')
  await navigate(page, '我的知识库')
  await page.getByRole('button', { name: '查看资料', exact: true }).click()
  await page.getByRole('tab', { name: '索引与模型', exact: true }).click()
  const panel = page.getByRole('region', { name: '向量索引' })
  await expect(panel.getByRole('alert')).toHaveText('索引暂时不可读')
  await expect(panel.getByText(/暂无索引/)).toHaveCount(0)
  status = 200
  await panel.getByRole('button', { name: '刷新索引' }).click()
  await expect(panel.getByRole('cell', { name: '1（当前有效）' })).toBeVisible()
  status = 503
  await panel.getByRole('button', { name: '刷新索引' }).click()
  await expect(panel.locator('.el-table')).toBeVisible()
  status = 403
  await panel.getByRole('button', { name: '刷新索引' }).click()
  await expect(panel.getByRole('alert')).toHaveText('索引权限已撤销')
  await expect(panel.getByRole('table')).toHaveCount(0)
  await expect(panel.getByText(/暂无索引/)).toHaveCount(0)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await panel.getByRole('button', { name: '刷新索引' }).focus()
    await expect(panel.getByRole('button', { name: '刷新索引' })).toBeFocused()
    // 全页截图前归零滚动，避免固定侧栏在长页证据中被截到中段。
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: info.outputPath(`indexes-denied-${width}.png`), fullPage: true })
  }
})
