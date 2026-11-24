import { protocolResponse } from './protocol-fixture'
import { navigate } from './navigation'
import { expect, test } from '@playwright/test'

for (const response of ['断线', 408, 429] as const) {
  test(`动态并发显示占用、${response}先核对、冲突保留草稿`, async ({ page }, testInfo) => {
    const now = '2026-10-08T00:00:00Z'
    const id = '00000000-0000-4000-8000-000000000060'
    let config = {
      id,
      key: 'tasks.concurrency.platform',
      revision: 1,
      schemaVersion: 1,
      value: { maxConcurrency: 8 },
      scope: 'platform',
      resourceKey: null,
      occupancy: 2,
    }
    let writes = 0
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
      if (path === `/runtime-configs/${id}` && route.request().method() === 'PATCH') {
        writes += 1
        expect(route.request().headers()['if-match']).toBe(`"${config.revision}"`)
        expect(route.request().headers()['x-csrf-token']).toBe('limit-csrf')
        if (writes === 1) {
          config = {
            ...config,
            revision: config.revision + 1,
            value: route.request().postDataJSON().value,
          }
          if (response === '断线') await route.abort('failed')
          else
            await route.fulfill(
              protocolResponse({
                status: response,
                json: { code: 'UNCONFIRMED', message: '保存结果待核对' },
              })
            )
        } else {
          config = { ...config, revision: config.revision + 1, value: { maxConcurrency: 6 } }
          await route.fulfill(
            protocolResponse({
              status: 412,
              json: { code: 'PRECONDITION_FAILED', message: '配置已修改' },
            })
          )
        }
        return
      }
      let body: unknown
      if (path === '/me')
        body = {
          user: { id, displayName: '并发管理员' },
          csrfToken: 'limit-csrf',
          personalActions: [],
          platformActions: ['runtime.read', 'runtime.manage'],
          session: {
            createdAt: now,
            idleExpiresAt: now,
            absoluteExpiresAt: now,
            authorizationRevision: 1,
            identityCheckedAt: now,
          },
        }
      else if (path === '/runtime-configs')
        body = { items: [config], nextCursor: null, totalCount: null, snapshotAt: now }
      else if (path === `/runtime-configs/${id}`) {
        const {
          scope: _scope,
          resourceKey: _resourceKey,
          occupancy: _occupancy,
          ...setting
        } = config
        body = setting
      } else if (path === '/workspaces')
        body = { items: [], nextCursor: null, totalCount: null, snapshotAt: now }
      else {
        await route.fulfill(
          protocolResponse({
            status: 503,
            json: { code: 'NOT_READY', message: '此测试不核验其他策略' },
          })
        )
        return
      }
      await route.fulfill(
        protocolResponse({
          status: 200,
          json: body,
          headers: path === `/runtime-configs/${id}` ? { etag: `"${config.revision}"` } : {},
        })
      )
    })
    await page.goto('/')
    await navigate(page, '运行设置')
    await page.getByRole('tab', { name: '并发配置', exact: true }).click()
    const panel = page.getByRole('region', { name: '平台任务' })
    await expect(panel.getByText('当前占用 2 · 保存上限 8 · 版本 1')).toBeVisible()
    // 其他管理员更新后，未编辑输入必须同步；已有草稿则阻止直接使用新修订覆盖。
    config = { ...config, revision: 2, value: { maxConcurrency: 3 } }
    await page.getByRole('button', { name: '刷新占用' }).click()
    await expect(panel.getByText('当前占用 2 · 保存上限 3 · 版本 2')).toBeVisible()
    await expect(panel.getByLabel('最大并发')).toHaveValue('3')
    await panel.getByLabel('最大并发').fill('1')
    config = { ...config, revision: 3, value: { maxConcurrency: 6 } }
    await page.getByRole('button', { name: '刷新占用' }).click()
    await expect(panel.getByText('当前占用 2 · 保存上限 6 · 版本 3')).toBeVisible()
    await expect(panel.getByLabel('最大并发')).toHaveValue('1')
    await expect(panel.getByRole('button', { name: '保存并发' })).toBeDisabled()
    expect(writes).toBe(0)
    await panel.getByRole('button', { name: '读取当前值' }).click()
    await expect(panel.getByRole('button', { name: '保存并发' })).toBeEnabled()
    await expect(panel.getByLabel('最大并发')).toHaveValue('1')
    await panel.getByLabel('修改原因').fill('保护并发资源')
    await panel.getByRole('button', { name: '保存并发' }).click()
    await expect(panel.getByRole('alert')).toContainText('尚未确认')
    await expect(panel.getByRole('button', { name: '保存并发' })).toBeDisabled()
    await page.getByRole('button', { name: '刷新占用' }).click()
    await expect(panel.getByRole('button', { name: '保存并发' })).toBeDisabled()
    await panel.getByRole('button', { name: '核对保存结果' }).click()
    await expect(panel.getByRole('status')).toContainText('当前并发与发送值一致')
    expect(writes).toBe(1)
    await panel.getByLabel('最大并发').fill('4')
    await panel.getByRole('button', { name: '保存并发' }).click()
    await expect(panel.getByRole('alert')).toContainText('草稿已保留')
    await panel.getByRole('button', { name: '读取当前值' }).click()
    await expect(panel.getByLabel('最大并发')).toHaveValue('4')
    await expect(panel.getByRole('status')).toContainText('当前保存上限为 6')
    await panel.getByLabel('最大并发').focus()
    await expect(panel.getByLabel('最大并发')).toBeFocused()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true)
    await page.evaluate(() => window.scrollTo(0, 0))
    if (response === '断线') {
      for (const width of [1440, 1920, 2560]) {
        await page.setViewportSize({ width, height: 1000 })
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true
        )
        await page.screenshot({
          path: testInfo.outputPath(`concurrency-settings-${width}.png`),
          fullPage: true,
        })
      }
    }
  })
}
