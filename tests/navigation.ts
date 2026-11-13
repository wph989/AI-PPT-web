import { expect, type Page } from '@playwright/test'

/** 会话专项先走真实直达入口，再显式展开，以覆盖原会话的草稿和资料交互。 */
export async function openConversation(page: Page) {
  await expect(page.locator('.deck-overview')).toBeVisible()
  await expect(page.locator('.deck-card, .deck-table .el-table__row').first()).toBeVisible()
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
    await page.getByRole('button', { name: '展开对话', exact: true }).click()
    await expect(workspace).not.toHaveClass(/editing/)
  }
}

export async function navigate(page: Page, name: string) {
  await expect(page.locator('h1:visible, .conversation-workspace.editing').first()).toBeVisible()
  if (await page.locator('.conversation-workspace.editing').isVisible()) {
    await expandConversation(page)
  }
  const management = [
    '管理设置',
    '模型运行策略',
    'AI 管理',
    '运行设置',
    '系统账号',
    '角色与权限',
    '团队成员',
  ]
  const nav = page.getByRole('navigation', { name: '工作台导航' })
  const inManagement = await page.getByRole('button', { name: '返回创作空间', exact: true }).count()
  if (management.includes(name) && !inManagement) {
    await page.getByRole('button', { name: '⚙ 管理设置', exact: true }).click()
  } else if (!management.includes(name) && inManagement) {
    await page.getByRole('button', { name: '返回创作空间', exact: true }).click()
  }
  if (name === '管理设置') return
  if (name === '模型运行策略') {
    await nav.getByRole('menuitem', { name: 'AI 管理', exact: true }).click()
    await page.getByRole('tab', { name, exact: true }).click()
    return
  }
  const labels: Record<string, string> = {
    我的任务: '任务中心',
    运行设置: '平台运行',
  }
  const item = nav.getByRole('menuitem', { name: labels[name] ?? name, exact: true })
  // 编辑器沿用文稿高亮，只有当前确切路由才可跳过重入。
  if (name === '定时任务' && new URL(page.url()).hash === '#/schedules') return
  await item.click()
}

/** 分页使用组件库选择器，选项在独立弹层中。 */
export async function selectPageSize(page: Page, value: string | number) {
  const select = page.getByRole('combobox', { name: '每页条数', exact: true })
  await select.focus()
  await select.press('ArrowDown')
  await page.getByRole('option', { name: `${value} 条`, exact: true }).click()
}

export async function logout(page: Page) {
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
}
