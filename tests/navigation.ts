import { expect, type Page } from '@playwright/test'

export async function navigate(page: Page, name: string) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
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
