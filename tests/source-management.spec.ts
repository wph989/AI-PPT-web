import { protocolResponse } from './protocol-fixture'
import { expect, test } from '@playwright/test'
import { navigate } from './navigation'
import { publicValidator } from '@aippt/protocol/validate'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = '2026-10-20T00:00:00Z'
const list = (items: unknown[], nextCursor: string | null = null) => ({
  items,
  nextCursor,
  totalCount: null,
  snapshotAt: now,
})

test('资料管理无需上传权限，支持行内重命名、启停、删除确认和服务端分页搜索', async ({
  page,
}, info) => {
  let source = {
    id: id(3),
    knowledgeBaseId: id(2),
    title: '年度资料',
    revision: 1,
    status: 'available',
    currentVersionId: id(4),
    indexGeneration: 0,
    activeTaskId: null,
    permissionVersion: 1,
    deletionRevision: 0,
    excerptPolicy: null,
    cleanupTaskId: null,
    enabled: true,
    assetName: '年度.md',
    fileType: 'md',
  }
  expect(publicValidator.check('SourceDocument', source)).toEqual([])
  let writes = 0,
    deleted = false,
    loseRenameResponse = true
  const queries: URLSearchParams[] = []
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname.replace('/api/v1', '')
    if (path === `/source-documents/${id(3)}` && request.method() === 'PATCH') {
      expect(request.headers()['if-match']).toBe(`"${source.revision}"`)
      writes++
      source = { ...source, ...request.postDataJSON(), revision: source.revision + 1 }
      if (request.postDataJSON().title && loseRenameResponse) {
        loseRenameResponse = false
        return route.fulfill(protocolResponse({ status: 503, json: { message: '保存回执丢失' } }))
      }
      return route.fulfill(
        protocolResponse({ json: source, headers: { etag: `"${source.revision}"` } })
      )
    }
    if (path === `/source-documents/${id(3)}` && request.method() === 'DELETE') {
      expect(request.headers()['if-match']).toBe(`"${source.revision}"`)
      expect(request.postDataJSON()).toEqual({ excerptPolicy: 'remove_excerpts' })
      deleted = true
      return route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: id(9),
            resourceId: id(3),
            taskId: id(5),
            statusUrl: `/api/v1/tasks/${id(5)}`,
            resourceUrl: `/api/v1/source-documents/${id(3)}`,
            affectedCitationCount: 0,
          },
        })
      )
    }
    if (path === `/knowledge-bases/${id(2)}/documents`) {
      queries.push(url.searchParams)
      const second = url.searchParams.has('cursor')
      return route.fulfill(
        protocolResponse({
          json: list(
            deleted ? [] : second ? [{ ...source, id: id(6), title: '第二页资料' }] : [source],
            second || deleted ? null : 'next-sources'
          ),
        })
      )
    }
    const data =
      path === '/me'
        ? {
            user: { id: id(1), displayName: '资料管理者' },
            csrfToken: 'test',
            personalActions: ['knowledge.read', 'source.read', 'source.manage'],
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
          ? list([
              {
                id: id(2),
                name: '经营知识库',
                description: '资料管理',
                ownerId: id(1),
                workspaceId: null,
                visibility: 'private',
                revision: 1,
                documentCount: 2,
              },
            ])
          : path === `/source-documents/${id(3)}`
            ? source
            : path.endsWith('/indexes')
              ? { ...list([]), activeGeneration: null }
              : list([])
    return route.fulfill(
      protocolResponse({ json: data, headers: { etag: `"${source.revision}"` } })
    )
  })
  await page.goto('/')
  await navigate(page, '我的知识库')
  await page.getByRole('button', { name: '查看资料', exact: true }).click()
  const panel = page.getByRole('region', { name: '经营知识库 · 资料', exact: true })
  await expect(
    panel.getByText('可重命名、启停和删除资料；添加或替换原件还需要资产上传、归属和读取权限。')
  ).toBeVisible()
  await expect(panel.getByRole('button', { name: '＋ 添加文档', exact: true })).toHaveAttribute(
    'title',
    '可重命名、启停和删除资料；添加或替换原件还需要资产上传、归属和读取权限。'
  )
  await expect(panel.getByRole('button', { name: '停用', exact: true })).toBeEnabled()
  await panel.getByRole('button', { name: '重命名', exact: true }).click()
  await page.getByLabel('新的资料名称').fill('年度经营资料')
  await page.getByRole('button', { name: '保存资料名称', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('保存回执丢失')
  await page.getByRole('button', { name: '核对资料名称', exact: true }).click()
  await expect(panel.getByText('年度经营资料', { exact: true })).toBeVisible()
  expect(writes).toBe(1)
  await panel.getByRole('button', { name: '停用', exact: true }).click()
  await expect(panel.getByRole('button', { name: '启用', exact: true })).toBeEnabled()
  await panel.getByLabel('选择资料：年度经营资料').check()
  await panel.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(panel.getByText('第二页资料', { exact: true })).toBeVisible()
  await expect(panel.getByText('已选择 0 份资料。', { exact: false })).toBeVisible()
  await panel.getByRole('button', { name: '上一页', exact: true }).click()
  await panel.getByLabel('搜索资料').fill(' 年度 ')
  await panel.getByRole('button', { name: '查询资料', exact: true }).click()
  await expect.poll(() => queries.at(-1)?.get('query')).toBe('年度')
  expect(queries.at(-1)?.has('cursor')).toBe(false)
  await panel.getByRole('button', { name: '删除', exact: true }).click()
  const deleteDialog = page.getByRole('dialog', { name: '删除资料', exact: true })
  await expect(
    deleteDialog.getByRole('button', { name: '确认删除资料', exact: true })
  ).toBeDisabled()
  expect(deleted).toBe(false)
  await deleteDialog.getByLabel('我确认删除此资料，并在既有引用处移除摘录内容').check()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await expect(
      deleteDialog.getByRole('button', { name: '确认删除资料', exact: true })
    ).toBeEnabled()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`source-management-${width}.png`),
      fullPage: true,
    })
  }
  await deleteDialog.getByRole('button', { name: '确认删除资料', exact: true }).click()
  await expect(deleteDialog.getByText('已受理删除任务（受影响已有引用 0 条）。')).toBeVisible()
  expect(deleted).toBe(true)
})
