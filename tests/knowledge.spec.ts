import { protocolResponse } from './protocol-fixture'
import { expect, test } from '@playwright/test'
import { navigate } from './navigation'
import { checkDesktopDialog } from './desktop-dialog'
const owner = '00000000-0000-4000-8000-000000000001',
  resource = '00000000-0000-4000-8000-000000000002',
  now = '2026-10-11T00:00:00Z'

test('知识库目录可随界面语言切换中英文', async ({ page }) => {
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const json = path.endsWith('/me')
      ? {
          user: { id: owner, displayName: '知识库用户' },
          csrfToken: 'csrf',
          personalActions: ['knowledge.read'],
          platformActions: [],
          session: {
            createdAt: now,
            idleExpiresAt: now,
            absoluteExpiresAt: now,
            authorizationRevision: 1,
            identityCheckedAt: now,
          },
        }
      : { items: [], nextCursor: null, totalCount: 0, snapshotAt: now }
    await route.fulfill(protocolResponse({ json }))
  })
  await page.goto('/')
  await navigate(page, '知识库')
  await page.getByLabel('界面语言').selectOption('en-US')
  await expect(page.getByRole('heading', { name: 'Knowledge bases', exact: true })).toBeVisible()
  await expect(page.getByLabel('Search knowledge bases')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Refresh list' })).toBeVisible()
  await expect(page.getByText('No knowledge bases in this scope.', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Create your first knowledge base' })).toHaveCount(
    0
  )
  const search = page.getByRole('textbox', { name: 'Search knowledge bases' })
  await search.fill('Quarterly review')
  await search.press('Enter')
  await page.getByRole('button', { name: 'Show all knowledge bases' }).click()
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('')
  await expect(page.getByText('No knowledge bases in this scope.', { exact: true })).toBeVisible()
})

test('知识库创建丢响应原键核对、CAS草稿、焦点和三档桌面布局', async ({ page }, info) => {
  let current = {
      id: resource,
      name: '年度经营资料',
      description: '年度报告、产品研究与项目参考。',
      revision: 1,
      documentCount: 3,
      enabledDocumentCount: 2,
      ownerId: owner,
      workspaceId: null,
      visibility: 'private',
    },
    created = false,
    createKey = '',
    creates = 0,
    patches = 0
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path === '/knowledge-bases' && request.method() === 'POST') {
      creates++
      expect(request.headers()['x-csrf-token']).toBe('knowledge-csrf')
      if (!createKey) createKey = request.headers()['idempotency-key']!
      expect(request.headers()['idempotency-key']).toBe(createKey)
      current = { ...current, ...request.postDataJSON(), documentCount: 0, enabledDocumentCount: 0 }
      created = true
      if (creates === 1) {
        await route.abort('failed')
        return
      }
      await route.fulfill(
        protocolResponse({ status: 201, json: current, headers: { etag: '"1"' } })
      )
      return
    }
    if (path === `/knowledge-bases/${resource}` && request.method() === 'PATCH') {
      patches++
      if (patches === 1) {
        current = { ...current, revision: 2, name: '服务器最新名称' }
        await route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'PRECONDITION_FAILED', message: '知识库已更新' },
          })
        )
        return
      }
      expect(request.headers()['if-match']).toBe('"2"')
      current = { ...current, ...request.postDataJSON(), revision: 3 }
      await route.fulfill(protocolResponse({ json: current, headers: { etag: '"3"' } }))
      return
    }
    const data =
      path === '/me'
        ? {
            user: { id: owner, displayName: '知识库管理员' },
            csrfToken: 'knowledge-csrf',
            personalActions: ['knowledge.read', 'knowledge.create', 'knowledge.manage'],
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
          ? { items: created ? [current] : [], nextCursor: null, totalCount: null, snapshotAt: now }
          : path === `/knowledge-bases/${resource}`
            ? current
            : { items: [], nextCursor: null, totalCount: null, snapshotAt: now }
    await route.fulfill(
      protocolResponse({
        json: data,
        headers: path === `/knowledge-bases/${resource}` ? { etag: `"${current.revision}"` } : {},
      })
    )
  })
  await page.goto('/')
  await navigate(page, '我的知识库')
  const firstCreate = page.getByRole('button', { name: '创建第一个知识库' })
  await firstCreate.press('Enter')
  await expect(page.getByRole('dialog', { name: '新建知识库' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(firstCreate).toBeFocused()
  await page.getByRole('button', { name: '＋ 新建知识库', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '新建知识库' })
  await editor.getByLabel('知识库名称').fill('年度经营资料')
  await editor.getByLabel('知识库说明').fill('年度报告、产品研究与项目参考。')
  await checkDesktopDialog(page, editor, info, 'knowledge-create')
  await editor.getByRole('button', { name: '创建知识库', exact: true }).click()
  await expect(editor.getByRole('alert')).toContainText('尚未确认')
  await expect(editor.getByRole('button', { name: '关闭', exact: true })).toBeDisabled()
  await editor.getByRole('button', { name: '核对知识库保存结果' }).click()
  await expect(page.getByRole('cell', { name: /年度经营资料/ })).toBeVisible()
  expect(creates).toBe(2)
  await page.getByLabel('界面语言').selectOption('en-US')
  await page.getByRole('button', { name: 'Edit knowledge base', exact: true }).click()
  const englishDetail = page.getByRole('dialog', { name: 'Knowledge base details' })
  await expect(englishDetail).toBeVisible()
  await expect(page.getByLabel('Knowledge base name')).toHaveValue('年度经营资料')
  await checkDesktopDialog(page, englishDetail, info, 'knowledge-details-en')
  await englishDetail.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByLabel('Interface language').selectOption('zh-CN')
  const edit = page.getByRole('button', { name: '编辑知识库', exact: true })
  await edit.click()
  const detail = page.getByRole('dialog', { name: '知识库详情' })
  await expect(detail.getByLabel('知识库名称')).toHaveValue('年度经营资料')
  await detail.getByLabel('知识库名称').fill('我的保留草稿')
  await detail.getByRole('button', { name: '保存知识库', exact: true }).click()
  await detail.getByRole('button', { name: '读取当前知识库并保留草稿' }).click()
  await expect(detail.getByLabel('知识库名称')).toHaveValue('我的保留草稿')
  await expect(detail.getByText(/服务器名称：服务器最新名称/)).toBeVisible()
  await detail.getByRole('button', { name: '保存知识库', exact: true }).click()
  await expect(detail.getByRole('status')).toContainText('已保存')
  await detail.getByLabel('知识库名称').press('Escape')
  await expect(edit).toBeFocused()
  await page.getByRole('button', { name: '卡片', exact: true }).click()
  await page.getByRole('heading', { name: '知识库', exact: true }).click()
  await page.evaluate(() => window.scrollTo(0, 0))
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`formal-knowledge-cards-${width}.png`),
      fullPage: true,
    })
  }
})
test('无知识库权限不请求资源，不把空数据冒充可用资源', async ({ page }) => {
  let reads = 0
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.includes('knowledge-bases')) reads++
    await route.fulfill(
      protocolResponse({
        json: path.endsWith('/me')
          ? {
              user: { id: owner, displayName: '普通账号' },
              csrfToken: 'csrf',
              personalActions: [],
              platformActions: [],
              session: {
                createdAt: now,
                idleExpiresAt: now,
                absoluteExpiresAt: now,
                authorizationRevision: 1,
                identityCheckedAt: now,
              },
            }
          : { items: [], nextCursor: null, totalCount: null, snapshotAt: now },
      })
    )
  })
  await page.goto('/')
  await navigate(page, '我的知识库')
  await expect(page.getByText('当前范围没有读取知识库的权限。')).toBeVisible()
  expect(reads).toBe(0)
  const createButton = page.getByRole('button', { name: '＋ 新建知识库', exact: true })
  await expect(createButton).toBeDisabled()
  await expect(createButton).toHaveAttribute('title', '当前范围没有新建知识库的权限')
})
