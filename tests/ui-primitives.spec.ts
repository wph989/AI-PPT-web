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

test('折叠内容可被浏览器查找，原生片段导航自动展开并恢复键盘可达', async ({ page }) => {
  const trigger = page.getByRole('button', { name: '可查找的折叠内容', exact: true })
  const input = page.getByLabel('折叠项输入')
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await trigger.focus()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: '原生弹窗', exact: true })).toBeFocused()
  expect(await page.evaluate(() => window.find('季度复盘查找核验'))).toBe(true)
  // 由浏览器原生揭示隐藏祖先，不能手动派发 beforematch 掩盖不可查找的问题。
  await page.evaluate(() => {
    window.getSelection()?.removeAllRanges()
    location.hash = 'proof-find-target'
  })
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(input).toBeVisible()
  await trigger.focus()
  await page.keyboard.press('Tab')
  await expect(input).toBeFocused()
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

test('共享弹窗入场过程保持视口居中，短窗口没有横向跳动', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => {
      document.addEventListener('animationstart', function pause(event) {
        if (event.animationName !== 'studio-dialog-in') return
        const node = event.target as HTMLElement
        const animation = node
          .getAnimations()
          .find((item) => (item as CSSAnimation).animationName === 'studio-dialog-in')
        animation?.pause()
        document.removeEventListener('animationstart', pause)
      })
    })
    await page.getByRole('button', { name: 'dialog', exact: true }).click()
    const modal = page.getByRole('dialog', { name: '共享组件核验' })
    await expect(modal).toBeVisible()
    const offsets = await modal.evaluate((node) => {
      const animation = node
        .getAnimations()
        .find((item) => (item as CSSAnimation).animationName === 'studio-dialog-in')!
      return [0, 90, 180].map((time) => {
        animation.currentTime = time
        const rect = node.getBoundingClientRect()
        return {
          x: rect.x + rect.width / 2 - innerWidth / 2,
          y: rect.y + rect.height / 2 - innerHeight / 2,
        }
      })
    })
    for (const offset of offsets) {
      expect(Math.abs(offset.x)).toBeLessThan(1)
      expect(offset.y).toBeGreaterThanOrEqual(-1)
      expect(offset.y).toBeLessThanOrEqual(7)
    }
    await modal.evaluate((node) => node.getAnimations().forEach((animation) => animation.finish()))
    await page.screenshot({ path: info.outputPath(`dialog-centered-${width}x${height}.png`) })
    await page.keyboard.press('Escape')
    await expect(modal).toHaveCount(0)
  }
})

test('减少动效移除原生弹窗和属性弹层的缩放，关闭清理与焦点返回仍完成', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const trigger = page.getByRole('button', { name: '原生弹窗', exact: true })
  await trigger.click()
  const modal = page.getByRole('dialog', { name: '原生弹窗核验' })
  const content = modal.locator('.modal-content')
  await expect(content).toBeVisible()
  await expect(content).toHaveCSS('animation-name', 'none')
  await expect(content).toHaveCSS('transform', 'none')
  await modal.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(modal).toBeHidden()
  await expect(trigger).toBeFocused()
  await expect(page.getByLabel('原生弹窗输入')).toHaveCount(0)
  const popoverTrigger = page.getByRole('button', { name: '原生属性弹层', exact: true })
  await popoverTrigger.click()
  const popover = page.locator('.tippy-box[data-theme="popover"]')
  await expect(popover).toHaveCSS('transform', 'none')
  await expect(popover).toHaveCSS('transition-property', 'opacity')
  await page.getByLabel('原生属性输入').press('Escape')
  await expect(page.getByLabel('原生属性输入')).toHaveCount(0)
  await expect(popoverTrigger).toBeFocused()
})
