import { fixtureRecoveryKey, protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { chooseSelectOption, navigate } from './navigation'

const owner = '00000000-0000-4000-8000-000000000001'
const id = '00000000-0000-4000-8000-000000000002'
const secondId = '00000000-0000-4000-8000-000000000003'
const now = '2026-11-14T00:00:00Z'
const list = (items: unknown[], nextCursor: string | null = null, totalCount = items.length) => ({
  items,
  nextCursor,
  totalCount,
  snapshotAt: now,
})
const template = () => ({
  id,
  name: '季度品牌模板',
  revision: 1,
  status: 'draft',
  publishedVersionId: null,
  ownerId: owner,
  workspaceId: null,
  visibility: 'private',
  catalogMetadata: { purpose: '季度汇报', style: '简洁商务' },
})
async function fixture(page: Page, mode: 'filters' | 'unknown' | 'conflict' | 'readonly') {
  let current = template(),
    writes = 0,
    failed = false
  const queries: URLSearchParams[] = []
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname.replace('/api/v1', '')
    if (path === `/templates/${id}/catalog`) {
      writes++
      expect(request.method()).toBe('PUT')
      expect(request.headers()['if-match']).toBe('"1"')
      expect(request.headers()['x-csrf-token']).toBe('test')
      if (mode === 'conflict') {
        current = {
          ...current,
          revision: 2,
          catalogMetadata: { purpose: '其他窗口更新', style: '品牌风格' },
        }
        return route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'PRECONDITION_FAILED', message: '目录已更新', retryable: false },
          })
        )
      }
      current = { ...current, revision: 2, catalogMetadata: request.postDataJSON() }
      return route.abort('failed')
    }
    if (path === '/auth/logout')
      return route.fulfill(
        protocolResponse({ json: { localSessionRevoked: true, endSessionUrl: null } })
      )
    if (path === '/templates') {
      queries.push(url.searchParams)
      if (failed)
        return route.fulfill(
          protocolResponse({
            status: 503,
            json: { code: 'TEMPORARY_UNAVAILABLE', message: '目录暂时不可用', retryable: true },
          })
        )
      if (
        url.searchParams.get('purpose') &&
        !current.catalogMetadata.purpose.includes(url.searchParams.get('purpose')!)
      )
        return route.fulfill(protocolResponse({ json: list([]) }))
      const next = url.searchParams.has('cursor')
      return route.fulfill(
        protocolResponse({
          json: list(
            next ? [{ ...current, id: secondId, name: '第二页模板' }] : [current],
            next ? null : 'page-two',
            11
          ),
        })
      )
    }
    const data =
      path === '/me'
        ? {
            user: { id: owner, displayName: '目录用户' },
            csrfToken: 'test',
            personalActions:
              mode === 'readonly' ? ['template.read'] : ['template.read', 'template.manage'],
            platformActions: [],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          }
        : path === `/templates/${id}`
          ? current
          : list([])
    return route.fulfill(protocolResponse({ json: data }))
  })
  await page.goto('/')
  await navigate(page, '模板与布局')
  await expect(page.getByRole('heading', { name: current.name, exact: true })).toBeVisible()
  return {
    queries,
    writes: () => writes,
    fail: () => {
      failed = true
    },
    recover: () => {
      failed = false
    },
  }
}

test('模板六项筛选、跨页与布局切换保持条件，失败显示真实错误', async ({ page }, info) => {
  test.setTimeout(60000)
  const f = await fixture(page, 'filters')
  await page.getByRole('button', { name: '筛选', exact: true }).click()
  const filters = page.locator('#template-catalog-filters')
  await filters.getByLabel('用途', { exact: true }).fill('季度')
  await chooseSelectOption(page, filters, '页面比例', '16:9 宽屏')
  await filters.getByLabel('风格', { exact: true }).fill('商务')
  await filters.locator('summary').click()
  await filters.getByLabel('所有者').fill('目录用户')
  await chooseSelectOption(page, filters, '状态', '草稿')
  await filters.getByLabel('目录版本号').fill('1')
  await page.getByLabel('搜索模板', { exact: true }).fill('季度')
  await filters.getByRole('button', { name: '应用筛选' }).focus()
  await filters.getByRole('button', { name: '应用筛选' }).press('Enter')
  await expect.poll(() => f.queries.at(-1)?.get('ownerQuery')).toBe('目录用户')
  const query = f.queries.at(-1)!
  expect(Object.fromEntries(query)).toMatchObject({
    purpose: '季度',
    style: '商务',
    query: '季度',
    aspectRatio: '16:9',
    status: 'draft',
    versionNumber: '1',
  })
  await expect(page.getByText('找到 11 套模板')).toBeVisible()
  await expect(filters).not.toBeVisible()
  await expect(page.getByRole('button', { name: '筛选 · 已应用', exact: true })).toBeFocused()
  await expect(page.locator('.template-cover[aria-busy="true"]')).toHaveCount(0)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const actions = await Promise.all(
      [
        page.getByRole('button', { name: '查看版本', exact: true }),
        page.locator('.resource-card').getByRole('button', { name: /更多操作/ }),
      ].map((action) => action.boundingBox())
    )
    const centers = actions.map((bounds) => bounds!.y + bounds!.height / 2)
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(1)
    await page.screenshot({ path: info.outputPath(`catalog-filters-${width}.png`), fullPage: true })
  }
  await page.getByRole('button', { name: '列表', exact: true }).click()
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(page.getByRole('button', { name: '第二页模板', exact: true })).toBeVisible()
  expect(f.queries.at(-1)?.get('purpose')).toBe('季度')
  expect(f.queries.at(-1)?.get('cursor')).toBe('page-two')
  await page.getByRole('button', { name: '筛选 · 已应用', exact: true }).click()
  await filters.getByLabel('风格', { exact: true }).fill('简洁')
  await filters.getByRole('button', { name: '应用筛选' }).click()
  await expect.poll(() => f.queries.at(-1)?.get('style')).toBe('简洁')
  expect(f.queries.at(-1)?.has('cursor')).toBe(false)
  await expect(page.getByRole('button', { name: '列表', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await page.getByRole('button', { name: '清除', exact: true }).click()
  await expect.poll(() => f.queries.at(-1)?.has('purpose')).toBe(false)
  await page.getByRole('button', { name: '筛选', exact: true }).click()
  await filters.getByLabel('目录版本号').fill('-1')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('目录版本号须为')
  f.fail()
  await page.getByRole('button', { name: '刷新列表' }).click()
  await expect(page.getByRole('alert')).toContainText('目录暂时不可用')
  await expect(page.getByRole('alert')).toContainText('当前显示上次成功读取的快照')
  f.recover()
  await filters.getByLabel('目录版本号').fill('')
  await filters.getByLabel('用途', { exact: true }).fill('季度')
  await filters.getByRole('button', { name: '应用筛选' }).click()
  await expect(page.getByText('找到 11 套模板')).toBeVisible()
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  await page.getByText('共享与模板管理', { exact: true }).click()
  const metadata = page.getByRole('form', { name: '模板目录信息' })
  await metadata.getByLabel('用途', { exact: true }).fill('培训课程')
  await metadata.getByRole('button', { name: '保存目录信息' }).click()
  await metadata.getByRole('button', { name: '核对目录保存结果' }).click()
  await expect(metadata.getByRole('status')).toHaveText('目录信息已保存。')
  await page.getByRole('button', { name: '返回模板列表', exact: true }).click()
  await expect(page.getByText('找到 0 套模板')).toBeVisible()
  await expect(page.getByText('没有匹配的模板。')).toBeVisible()
})

test('筛选摘要可独立移除一个条件，保留其他条件并将焦点返回筛选入口', async ({ page }) => {
  const f = await fixture(page, 'filters')
  await page.getByRole('button', { name: '筛选', exact: true }).click()
  const filters = page.locator('#template-catalog-filters')
  await filters.getByLabel('用途', { exact: true }).fill('季度')
  await filters.getByLabel('风格', { exact: true }).fill('商务')
  await filters.getByRole('button', { name: '应用筛选' }).click()
  const remove = page.getByRole('button', { name: '移除用途筛选', exact: true })
  await remove.focus()
  await remove.press('Enter')
  await expect(remove).toHaveCount(0)
  await expect(page.getByRole('button', { name: '移除风格筛选', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '筛选 · 已应用', exact: true })).toBeFocused()
  await expect.poll(() => f.queries.at(-1)?.get('style')).toBe('商务')
  expect(f.queries.at(-1)?.has('purpose')).toBe(false)
})

test('目录保存响应丢失后刷新，核对原结果且不重复PUT', async ({ page }, info) => {
  test.setTimeout(60000)
  const f = await fixture(page, 'unknown')
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  await page.getByText('共享与模板管理', { exact: true }).click()
  const form = page.getByRole('form', { name: '模板目录信息' })
  await form.getByLabel('用途', { exact: true }).fill('培训课程')
  await form.getByRole('button', { name: '保存目录信息' }).click()
  await expect(form.getByRole('button', { name: '核对目录保存结果' })).toBeVisible()
  await page.reload()
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  await expect(form.getByRole('button', { name: '核对目录保存结果' })).toBeVisible()
  await form.getByRole('button', { name: '核对目录保存结果' }).click()
  await expect(form.getByRole('status')).toHaveText('目录信息已保存。')
  await expect(form.getByLabel('用途', { exact: true })).toHaveValue('培训课程')
  expect(f.writes()).toBe(1)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`catalog-metadata-${width}.png`),
      fullPage: true,
    })
  }
  const orphanKey = fixtureRecoveryKey(`aippt:template-catalog:${owner}:personal:${secondId}`)
  const otherKey = fixtureRecoveryKey(`aippt:template-catalog:${secondId}:personal:${id}`)
  await page.evaluate(
    ({ orphanKey, otherKey }) => {
      sessionStorage.setItem(orphanKey, 'original-request')
      sessionStorage.setItem(otherKey, 'other-account-request')
    },
    { orphanKey, otherKey }
  )
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
  await expect.poll(() => page.evaluate((key) => sessionStorage.getItem(key), orphanKey)).toBeNull()
  expect(await page.evaluate((key) => sessionStorage.getItem(key), otherKey)).toBe(
    'other-account-request'
  )
})

test('目录信息并发冲突保留填写并要求读取最新信息，只读用户无法保存', async ({ page }) => {
  const f = await fixture(page, 'conflict')
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  await page.getByText('共享与模板管理', { exact: true }).click()
  const form = page.getByRole('form', { name: '模板目录信息' })
  await form.getByLabel('用途', { exact: true }).fill('当前填写')
  await form.getByRole('button', { name: '保存目录信息' }).click()
  await form.getByRole('button', { name: '核对目录保存结果' }).click()
  await expect(form.getByRole('alert')).toContainText('其他窗口更新')
  await expect(form.getByLabel('用途', { exact: true })).toHaveValue('当前填写')
  await expect(form.getByRole('button', { name: '保存目录信息' })).toBeDisabled()
  await form.getByRole('button', { name: '使用最新目录信息' }).click()
  await expect(form.getByLabel('用途', { exact: true })).toHaveValue('其他窗口更新')
  expect(f.writes()).toBe(1)
  await page.unroute('**/api/v1/**')
  await fixture(page, 'readonly')
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  await page.getByText('共享与模板管理', { exact: true }).click()
  await expect(form.getByLabel('用途', { exact: true })).toBeDisabled()
  await expect(form.getByRole('button', { name: '保存目录信息' })).toBeDisabled()
})
