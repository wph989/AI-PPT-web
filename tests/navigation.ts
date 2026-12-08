import { expect, type Locator, type Page } from '@playwright/test'

/** 文稿卡片把历史动作收进菜单，返回稳定菜单入口用于核对焦点恢复。 */
export async function openDeckExports(page: Page) {
  const trigger = page
    .locator('.deck-card .row-menu-trigger, .deck-table .row-menu-trigger')
    .first()
  await trigger.click()
  await page.getByRole('menuitem', { name: '导出历史', exact: true }).click()
  return trigger
}

/** 会话专项先走真实直达入口，再显式展开，以覆盖原会话的草稿和资料交互。 */
export async function openConversation(page: Page) {
  await expect(page.locator('.deck-overview')).toBeVisible()
  await expect(page.locator('.deck-card, .deck-table tbody tr').first()).toBeVisible()
  const open = page.getByRole('button', { name: '打开文稿', exact: true })
  if (await open.count()) await open.first().click()
  else
    await page
      .getByRole('button', { name: /^打开文稿：/ })
      .first()
      .click()
  await expandConversation(page)
}

export async function expandConversation(page: Page) {
  const workspace = page.locator('.conversation-workspace')
  await expect(workspace).toBeVisible()
  if ((await workspace.getAttribute('class'))?.split(' ').includes('editing')) {
    await expect(page.locator('.editor-workspace')).toBeVisible({ timeout: 20000 })
    await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
    await expect(workspace).not.toHaveClass(/editing/)
  }
}

export async function navigate(page: Page, name: string) {
  // 刷新定时页时可能自动恢复核对抽屉，此时已在目标地址，顶栏由模态窗口隔离。
  if (name === '定时任务' && new URL(page.url()).hash === '#/schedules') return
  await expect(
    page
      .locator(
        '#workspace-content > section:not(.async-view-state):visible, .conversation-workspace.editing, h1:visible'
      )
      .first()
  ).toBeVisible({
    timeout: 30000,
  })
  if (await page.locator('.conversation-workspace.editing').isVisible()) {
    await expandConversation(page)
  }

  const nav = page.getByRole('navigation', { name: '主工作区' })

  if (name === '工作台' || name === '创作工作台' || name === '创作台' || name === '我的演示文稿') {
    await nav.getByRole('button', { name: '工作台', exact: true }).click()
    await expect(
      page.locator('#workspace-content > section:not(.async-view-state):visible').first()
    ).toBeVisible({ timeout: 30000 })
    return
  }

  if (name === '模板库' || name === '模板与布局') {
    await nav.getByRole('button', { name: '模板库', exact: true }).click()
    await expect(
      page.locator('#workspace-content > section:not(.async-view-state):visible').first()
    ).toBeVisible({ timeout: 30000 })
    return
  }

  if (name === '知识库' || name === '我的知识库') {
    await nav.getByRole('button', { name: '知识库', exact: true }).click()
    await expect(
      page.locator('#workspace-content > section:not(.async-view-state):visible').first()
    ).toBeVisible({ timeout: 30000 })
    return
  }

  // 任务、定时、AI 配置、下载记录与权限统一收敛到右上角「设置与后台」。
  await page.getByRole('button', { name: '设置与后台', exact: true }).click()

  if (name === '下载记录' || name === '导出与下载记录') {
    await page.getByRole('tab', { name: '下载记录', exact: true }).click()
    return
  }

  if (name === '我的任务' || name === '任务中心') {
    await page.getByRole('tab', { name: '任务与定时', exact: true }).click()
    if (new URL(page.url()).hash !== '#/tasks')
      await page.getByRole('button', { name: '任务队列', exact: true }).click()
    return
  }

  if (name === '定时任务') {
    if (new URL(page.url()).hash === '#/schedules') return
    await page.getByRole('tab', { name: '任务与定时', exact: true }).click()
    if (new URL(page.url()).hash !== '#/schedules')
      await page.getByRole('button', { name: '定时规则', exact: true }).click()
    return
  }

  if (name === 'AI 管理' || name === '模型运行策略') {
    await page.getByRole('tab', { name: 'AI 配置与模型', exact: true }).click()
    if (name === '模型运行策略') {
      await page.getByRole('tab', { name: '运行策略', exact: true }).click()
    }
    return
  }

  if (name === '运行设置' || name === '平台运行') {
    await page.getByRole('tab', { name: '平台运行状态', exact: true }).click()
    return
  }

  if (name === '团队成员' || name === '系统账号' || name === '角色与权限' || name === '管理设置') {
    await page.getByRole('tab', { name: '团队与权限', exact: true }).click()
    if (name === '系统账号' || name === '角色与权限') {
      await page.getByRole('tab', { name, exact: true }).click()
    } else if (name === '团队成员') {
      await page.getByRole('tab', { name: '团队成员', exact: true }).click()
    }
  }
}

/** 分页使用组件库选择器，选项在独立弹层中。 */
export async function selectPageSize(page: Page, value: string | number) {
  const select = page.getByRole('combobox', { name: '每页条数', exact: true })
  await select.focus()
  await select.press('ArrowDown')
  await page.getByRole('option', { name: `${value} 条`, exact: true }).click()
}

/** 统一选择 Select（Reka UI SelectTrigger + Portal Option）下拉选项。 */
export async function chooseSelectOption(
  page: Page,
  scope: Page | Locator,
  label: string,
  optionName: string | RegExp
) {
  const combo = scope.getByLabel(label, { exact: true })
  await combo.focus()
  const listboxId = await combo.getAttribute('aria-controls')
  await combo.press('ArrowDown')
  // 打开后 Reka UI Select 会对底层根节点设置 aria-hidden，直接从顶层可见 option 容器选取。
  const option = listboxId
    ? page.locator(`[id="${listboxId}"]`).getByRole('option', { name: optionName }).first()
    : page.getByRole('option', { name: optionName }).and(page.locator(':visible')).first()
  await option.click()
}
