import { expect, test, type Page } from '@playwright/test'
import { draftIds, draftNow } from './page-draft-fixture'
import { protocolResponse, unloadFixturePage } from './protocol-fixture'
import { installWorkspace } from './workspace-fixture'

test.afterEach(unloadFixturePage)

async function openCommands(page: Page) {
  await page.keyboard.press('Control+k')
  const commands = page.getByRole('dialog', { name: '全局命令面板' })
  await expect(commands.getByRole('textbox')).toBeFocused()
  return commands
}

test('自由绘制保留未完成的笔迹，大纲中的回车和退出键交给命令面板', async ({ page }) => {
  await installWorkspace(page)
  await page.goto(`/#/authoring?deck=${draftIds.deck}`)
  await page.getByRole('button', { name: '更多形状工具', exact: true }).click()
  await page.getByRole('button', { name: '自由绘制', exact: true }).press('Enter')
  const drawing = page.locator('.shape-create-canvas')
  await drawing.click({ position: { x: 160, y: 140 } })
  await drawing.click({ position: { x: 300, y: 140 } })
  await page.getByRole('button', { name: /^大纲与简报/ }).click()
  await expect(drawing).toBeHidden()
  const commands = await openCommands(page)
  await page.keyboard.press('Escape')
  await expect(commands).toBeHidden()
  const search = (await openCommands(page)).getByRole('textbox')
  await search.fill('暗色主题')
  await search.press('Enter')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(commands).toBeHidden()
  await page.getByRole('button', { name: /^幻灯片画布/ }).click()
  await expect(drawing).toBeVisible()
  await expect(page.locator('.center-body .editable-element-shape')).toHaveCount(1)
  await page.locator('.center-body.canvas').focus()
  await page.keyboard.press('Escape')
  await expect(drawing).toBeHidden()
})

test('团队列表超出视口后可用键盘到达加载更多入口', async ({ page }, info) => {
  await installWorkspace(page)
  const items = Array.from({ length: 30 }, (_, index) => ({
    id: `00000000-0000-4000-8000-0000000000${index + 20}`,
    name: `团队 ${index + 1}`,
    revision: 1,
    actions: ['knowledge.read'],
  }))
  await page.route('**/api/v1/workspaces', (route) =>
    route.fulfill(
      protocolResponse({
        json: { items, totalCount: null, nextCursor: 'next', snapshotAt: draftNow },
      })
    )
  )
  await page.goto('/')
  for (const height of [1000, 800]) {
    await page.setViewportSize({ width: 1440, height })
    const switcher = page.getByRole('button', { name: '切换工作空间范围' })
    await switcher.press('Enter')
    const first = page.getByRole('menuitem', { name: /个人工作空间/ })
    const last = page.getByRole('menuitem', { name: /加载更多团队/ })
    // 打开和关闭都有动画，按键要等菜单真正接管焦点，下一档尺寸要等焦点归还。
    await expect(first).toBeFocused()
    await page.keyboard.press('End')
    await expect(last).toBeFocused()
    await expect(last).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: info.outputPath(`teams-1440x${height}.png`) })
    await page.keyboard.press('Home')
    await expect(first).toBeFocused()
    await expect(first).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Escape')
    await expect(last).toHaveCount(0)
    await expect(switcher).toBeFocused()
  }
})

test('命令面板按键只执行焦点所在命令，输入法确认不提交', async ({ page }, info) => {
  await installWorkspace(page)
  await page.goto('/')
  await expect(page.locator('.workspace-sidebar')).toBeVisible()
  const commands = await openCommands(page)
  const search = commands.getByRole('textbox')
  await search.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await expect(search).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const blank = commands.getByRole('button', { name: /新建空白/ })
  await expect(blank).toBeFocused()
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(blank).toBeInViewport()
    await page.screenshot({ path: info.outputPath(`commands-${width}x${height}.png`) })
  }
  await page.keyboard.press('Enter')
  const create = page.getByRole('dialog', { name: '新建演示文稿' })
  await expect(create).toBeVisible()
  await page.keyboard.press('Control+k')
  await expect(commands).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(create).toHaveCount(0)
  await openCommands(page)
  await search.fill('工作区导航')
  await search.press('ArrowDown')
  await search.press('Enter')
  await expect(page).toHaveURL(/#\/knowledge$/)
})

test('起稿命令等待工作台加载，筛选文稿后展开主题输入框并保留筛选', async ({ page }) => {
  await installWorkspace(page)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(/\/src\/modules\/workbench\/WorkbenchHome\.vue(?:\?.*)?$/, async (route) => {
    await gate
    await route.continue()
  })
  try {
    await page.goto('/#/knowledge')
    await expect(page.locator('.knowledge-studio')).toBeVisible()
    const commands = await openCommands(page)
    await commands.getByRole('button', { name: /使用 AI 主题与资料起稿/ }).click()
    await expect(page.getByRole('status').filter({ hasText: '正在加载工作台' })).toBeVisible()
  } finally {
    release()
  }
  const topic = page.getByLabel('演示主题', { exact: true })
  await expect(topic).toBeFocused()
  const search = page.getByLabel('搜索文稿', { exact: true })
  await search.fill('季度')
  await search.press('Enter')
  await expect(topic).toBeHidden()
  const commands = await openCommands(page)
  await commands.getByRole('textbox').press('Enter')
  await expect(topic).toBeFocused()
  await expect(search).toHaveValue('季度')
  expect(await page.pageErrors()).toEqual([])
})

test('有任务和下载权限时，侧栏、账号菜单和命令面板仍能进入设置分区', async ({ page }) => {
  await installWorkspace(page)
  await page.goto('/')
  const settings = page.getByRole('button', { name: '设置与后台', exact: true })
  const tasks = page.getByRole('button', { name: '任务与定时', exact: true })
  await tasks.click()
  await expect(page).toHaveURL(/#\/tasks$/)
  await settings.click()
  const identity = page.getByRole('tab', { name: '团队与权限' })
  await expect(identity).toBeVisible()
  await identity.click()
  await expect(page).toHaveURL(/#\/settings$/)
  await page.getByRole('button', { name: '导出与下载', exact: true }).click()
  await page.getByRole('button', { name: '账号菜单' }).click()
  await page.getByRole('menuitem', { name: '设置与后台' }).click()
  await expect(identity).toBeVisible()
  await tasks.click()
  const commands = await openCommands(page)
  await commands.getByRole('button', { name: /设置、AI/ }).click()
  await expect(page.getByRole('tab', { name: 'AI 配置与模型' })).toBeVisible()
})

test('云端编辑时阻止并行导入，从大纲和溯源均可直接放映', async ({ page }) => {
  await installWorkspace(page)
  await page.goto(`/#/authoring?deck=${draftIds.deck}`)
  const editor = page.locator('.pptist-editor')
  await expect(editor).toBeVisible({ timeout: 20000 })
  const commands = await openCommands(page)
  await expect(commands.getByRole('button', { name: /导入本地|新建空白/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  // 模拟选择文件期间切换路由，迟到的选择结果同样不能覆盖画布。
  await page.getByLabel('选择导入的 PPTX', { exact: true }).setInputFiles({
    name: 'late.pptx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('late'),
  })
  await expect(page.locator('.pptx-import-workspace')).toHaveCount(0)
  for (const name of [/^大纲与简报/, /^溯源与引用/]) {
    await page.getByRole('button', { name }).click()
    await expect(editor).toBeHidden()
    await page.getByRole('button', { name: '播放', exact: true }).click()
    await expect(page.locator('.pptist-screen')).toBeInViewport()
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
    await page.keyboard.press('Control+k')
    await expect(commands).toHaveCount(0)
    await expect(page.locator('.pptist-screen')).toBeInViewport()
    await expect(page.getByRole('button', { name: /^幻灯片画布/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await page.keyboard.press('Escape')
    await expect(editor).toBeVisible()
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
  }
  await openCommands(page)
  await page.keyboard.press('Escape')
  expect(await page.pageErrors()).toEqual([])
})

test('团队授权请求尚未返回时切回个人空间，知识库立即恢复操作', async ({ page }) => {
  await installWorkspace(page)
  const team = { id: draftIds.step, name: '设计团队', revision: 1, actions: ['knowledge.read'] }
  await page.route('**/api/v1/workspaces', (route) =>
    route.fulfill(
      protocolResponse({
        json: { items: [team], nextCursor: null, totalCount: 1, snapshotAt: draftNow },
      })
    )
  )
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const path = `**/api/v1/workspaces/${team.id}`
  await page.route(path, async (route) => {
    await gate
    await route.fulfill(protocolResponse({ json: team }))
  })
  await page.goto('/#/knowledge')
  const search = page.getByLabel('搜索知识库', { exact: true })
  await expect(search).toBeEditable()
  const switcher = page.getByRole('button', { name: '切换工作空间范围' })
  let response: ReturnType<Page['waitForResponse']>
  try {
    await switcher.click()
    await page.getByRole('menuitem', { name: /设计团队/ }).click()
    await expect(page.locator('.knowledge-studio')).toHaveAttribute('inert', '')
    await switcher.click()
    await page.getByRole('menuitem', { name: /个人工作空间/ }).click()
    await search.fill('个人资料', { timeout: 5000 })
    response = page.waitForResponse(path)
  } finally {
    release()
  }
  await (await response).finished()
  await expect(search).toHaveValue('个人资料')
  await expect(page.locator('.knowledge-studio')).not.toHaveAttribute('inert')
})
