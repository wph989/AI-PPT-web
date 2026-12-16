import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { navigate } from './navigation'

const now = '2026-10-16T00:00:00Z'
const initial = {
  trashDays: 30,
  temporaryHours: 24,
  failedArtifactDays: 7,
  taskDays: 30,
  callDays: 90,
}
async function fixture(page: Page, actions = ['platform.manage']) {
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    const body =
      path === '/me'
        ? {
            user: { id: '00000000-0000-4000-8000-000000000010', displayName: '保留策略管理员' },
            csrfToken: 'retention-csrf',
            personalActions: [],
            platformActions: actions,
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          }
        : { items: [], nextCursor: null, totalCount: null, snapshotAt: now }
    await route.fulfill(protocolResponse({ status: 200, json: body }))
  })
}

test('保留期限未知写入先GET核对，冲突保留草稿且明确确认后使用新修订', async ({ page }) => {
  await fixture(page)
  let saved = { revision: 1, values: { ...initial } },
    patches = 0
  await page.route('**/api/v1/retention-setting', async (route) => {
    if (route.request().method() === 'PATCH') {
      patches++
      expect(route.request().headers()['x-csrf-token']).toBe('retention-csrf')
      expect(route.request().headers()['if-match']).toBe(`"${saved.revision}"`)
      const input = route.request().postDataJSON() as typeof initial
      if (patches === 2) {
        saved = { revision: saved.revision + 1, values: { ...saved.values, trashDays: 60 } }
        await route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'PRECONDITION_FAILED', message: '已更新' },
          })
        )
        return
      }
      saved = { revision: saved.revision + 1, values: input }
      if (patches === 1) {
        await route.fulfill(
          protocolResponse({ status: 503, json: { code: 'UNAVAILABLE', message: '响应不可用' } })
        )
        return
      }
    }
    await route.fulfill(
      protocolResponse({ status: 200, json: saved, headers: { etag: `"${saved.revision}"` } })
    )
  })
  await page.goto('/')
  await navigate(page, '运行设置')
  await page.getByRole('tab', { name: '数据保留期限', exact: true }).click()
  const card = page.getByRole('article', { name: '数据保留期限' })
  const days = card.getByRole('spinbutton', { name: /^回收站保留/ })
  await expect(days).toHaveValue('30')
  await card.getByRole('heading', { name: '数据保留期限' }).focus()
  await page.keyboard.press('Tab')
  await expect(days).toBeFocused()
  await days.fill('45')
  await card.getByRole('button', { name: '保存保留期限' }).click()
  await expect(card.getByRole('alert')).toContainText('尚未确认')
  await expect(card.getByRole('button', { name: '保存保留期限' })).toBeDisabled()
  await card.getByRole('button', { name: '核对保存结果' }).click()
  await expect(card.getByRole('status')).toContainText('当前保留期限与发送内容一致')
  expect(patches).toBe(1)
  await days.fill('50')
  await card.getByRole('button', { name: '保存保留期限' }).click()
  await expect(card.getByRole('alert')).toContainText('草稿已保留')
  await expect(days).toBeDisabled()
  await card.getByRole('button', { name: '读取当前保留期限' }).click()
  await expect(days).toHaveValue('50')
  await expect(card.getByText('当前保存值：60 天')).toBeVisible()
  expect(patches).toBe(2)
  await card.getByRole('button', { name: '保存保留期限' }).click()
  await expect(card.getByRole('status')).toContainText('已保存，仅影响新记录')
  await card.getByRole('spinbutton', { name: /^终结模型调用保留/ }).fill('0')
  await card.getByRole('button', { name: '保存保留期限' }).click()
  expect(patches).toBe(3)
  await expect(card.getByText(/检查有效引用和在途任务/)).toBeVisible()
})

test('运行管理权限不能读写平台保留策略', async ({ page }) => {
  await fixture(page, ['runtime.read', 'runtime.manage'])
  let reads = 0
  await page.route('**/api/v1/retention-setting', async (route) => {
    reads++
    await route.fulfill(
      protocolResponse({ status: 403, json: { code: 'PERMISSION_DENIED', message: '无权限' } })
    )
  })
  await page.goto('/')
  await navigate(page, '运行设置')
  await expect(
    page.getByRole('heading', { name: '平台运行状态', level: 1, exact: true })
  ).toBeVisible()
  await expect(page.getByRole('region', { name: '平台运行', exact: true })).toBeVisible()
  await expect(page.getByRole('article', { name: '数据保留期限' })).toHaveCount(0)
  expect(reads).toBe(0)
})

test('保留期限读取失败可重试，三档桌面布局与键盘操作沿现有风格', async ({ page }, info) => {
  await fixture(page)
  let reads = 0
  await page.route('**/api/v1/retention-setting', async (route) => {
    reads++
    if (reads === 1) {
      await route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'UNAVAILABLE', message: '保留期限暂不可用' },
        })
      )
      return
    }
    await route.fulfill(
      protocolResponse({
        status: 200,
        json: { revision: 1, values: initial },
        headers: { etag: '"1"' },
      })
    )
  })
  await page.goto('/')
  await navigate(page, '运行设置')
  await page.getByRole('tab', { name: '数据保留期限', exact: true }).click()
  const card = page.getByRole('article', { name: '数据保留期限' })
  await expect(card.getByRole('alert')).toContainText('暂不可用')
  await card.getByRole('button', { name: '重试读取保留期限' }).click()
  const hours = card.getByRole('spinbutton', { name: /^临时资产保留/ })
  await expect(hours).toHaveValue('24')
  await hours.focus()
  await expect(hours).toBeFocused()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`retention-${width}.png`), fullPage: true })
  }
})

test('保留策略撤权拒绝后清除已读值和编辑草稿', async ({ page }) => {
  await fixture(page)
  await page.route('**/api/v1/retention-setting', async (route) => {
    await route.fulfill(
      protocolResponse(
        route.request().method() === 'PATCH'
          ? { status: 403, json: { code: 'PERMISSION_DENIED', message: '平台权限已撤销' } }
          : { status: 200, json: { revision: 1, values: initial }, headers: { etag: '"1"' } }
      )
    )
  })
  await page.goto('/')
  await navigate(page, '运行设置')
  await page.getByRole('tab', { name: '数据保留期限', exact: true }).click()
  const card = page.getByRole('article', { name: '数据保留期限' })
  await card.getByRole('spinbutton', { name: /^回收站保留/ }).fill('45')
  await card.getByRole('button', { name: '保存保留期限' }).click()
  await expect(card.getByRole('spinbutton')).toHaveCount(0)
  await expect(card.getByRole('button', { name: '保存保留期限' })).toHaveCount(0)
  await expect(card.getByRole('alert')).toContainText('平台权限已撤销')
})
