import { expect, test } from '@playwright/test'
import { protocolResponse } from './protocol-fixture'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill(
      protocolResponse({
        status: 401,
        json: { code: 'UNAUTHORIZED', message: '共享组件浏览器夹具' },
      })
    )
  )
  await page.goto('/')
  await page.evaluate(async () => {
    const path = '/tests/ui-primitives-harness.ts'
    const { mountPrimitives } = await import(path)
    mountPrimitives()
  })
})

test('文本域随容器换行重排，超长内容滚动，关闭自动高度后恢复原生行数', async ({ page }) => {
  const field = page.getByLabel('输入内容')
  await field.fill('浏览器应根据容器宽度重新排版文本，不依赖输入事件。'.repeat(5))
  const height = await field.evaluate((el) => el.getBoundingClientRect().height)
  await page.getByRole('button', { name: '切换宽度' }).click()
  await expect
    .poll(() => field.evaluate((el) => el.getBoundingClientRect().height))
    .toBeGreaterThan(height)
  await field.fill('长内容\n'.repeat(100))
  expect(await field.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  await field.press('Control+End')
  expect(await field.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await page.getByRole('button', { name: '切换自动高度' }).click()
  expect(await field.evaluate((el) => getComputedStyle(el).fieldSizing)).toBe('fixed')
  expect(await field.evaluate((el) => el.getBoundingClientRect().height)).toBeLessThan(height)
})

for (const kind of ['dialog', 'sheet']) {
  test(`${kind} 标题接收焦点、关闭锁约束所有入口，解锁后 Escape 恢复入口`, async ({ page }) => {
    const trigger = page.getByRole('button', { name: kind, exact: true })
    await trigger.click()
    const modal = page.getByRole('dialog', { name: '共享组件核验' })
    await expect(modal.getByRole('heading')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(modal.getByRole('button', { name: '关闭', exact: true })).toBeFocused()
    await modal.getByRole('button', { name: '锁定关闭' }).click()
    await expect(modal.getByRole('button', { name: '关闭', exact: true })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(modal).toBeVisible()
    await page.mouse.click(8, 8)
    await expect(modal).toBeVisible()
    await modal.getByRole('button', { name: '解除关闭锁' }).click()
    await page.keyboard.press('Escape')
    await expect(modal).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })
}

test('多选项文字与空白区域共用一个标签，鼠标和键盘各切换一次', async ({ page }) => {
  const trigger = page.getByRole('combobox', { name: '选择页面' })
  await expect(trigger).toHaveAccessibleDescription('可选择多个页面')
  await trigger.click()
  const item = page.getByRole('checkbox', { name: '第一页' })
  await expect(page.locator('label label')).toHaveCount(0)
  await page.getByText('第一页', { exact: true }).click()
  await expect(item).toBeChecked()
  await item.focus()
  await page.keyboard.press('Space')
  await expect(item).not.toBeChecked()
  await expect(page.getByRole('checkbox', { name: '第二页' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
})
