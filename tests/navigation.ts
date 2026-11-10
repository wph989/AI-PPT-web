import { expect, type Page } from '@playwright/test'

/** 会话专项先走真实直达入口，再显式展开，以覆盖原会话的草稿和资料交互。 */
export async function openConversation(page: Page) {
  await page.getByRole('button', { name: '打开文稿', exact: true }).click()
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
  if (name === '管理设置') {
    await page.getByRole('button', { name: '⚙ 管理设置', exact: true }).click()
    return
  }
  if (name === '模型运行策略') {
    await page
      .getByRole('navigation', { name: '工作台导航' })
      .getByRole('button', { name: 'AI 管理', exact: true })
      .click()
    await page
      .getByRole('navigation', { name: 'AI 管理模块' })
      .getByRole('button', { name, exact: true })
      .click()
    return
  }
  const taskSections: Record<string, string> = {
    我的任务: '业务任务',
    运行设置: '平台队列与并发',
    定时任务: '定时定义',
  }
  if (taskSections[name]) {
    await page
      .getByRole('navigation', { name: '工作台导航' })
      .getByRole('button', { name: '任务与队列', exact: true })
      .click()
    await page
      .getByRole('navigation', { name: '任务管理分区' })
      .getByRole('button', { name: taskSections[name], exact: true })
      .click()
    return
  }
  await page
    .getByRole('navigation', { name: '工作台导航' })
    .getByRole('button', { name, exact: true })
    .click()
}
