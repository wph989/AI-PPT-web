import { expect, type Locator, type Page } from '@playwright/test'

export async function expectGuestWorkbench(page: Page) {
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '创建演示文稿', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '账号菜单', exact: true })).toHaveCount(0)
  await expect(page.locator('.conversation-workspace, .pptist-editor')).toHaveCount(0)
}

export async function checkWorkspaceFrame(page: Page) {
  const frame = page.locator('#workspace-content')
  await expect(frame).toBeVisible()
  const layout = await frame.evaluate((element) => {
    const sidebar = document.querySelector('.workspace-sidebar')
    const heading = element.querySelector('h1')
    const bounds = element.getBoundingClientRect()
    const sidebarWidth = sidebar?.getBoundingClientRect().width ?? 0
    return {
      sidebarWidth,
      right: bounds.right,
      hasHeading: !!heading,
      noHorizontalOverflow: document.documentElement.scrollWidth <= innerWidth,
    }
  })
  expect(layout.sidebarWidth).toBeGreaterThanOrEqual(60)
  expect(layout.hasHeading).toBe(true)
  expect(layout.noHorizontalOverflow).toBe(true)
  return { right: layout.right }
}

export async function openDeckExports(page: Page) {
  const trigger = page
    .locator('.deck-card .row-menu-trigger, .deck-table .row-menu-trigger')
    .first()
  await trigger.click()
  await page.getByRole('menuitem', { name: '导出历史', exact: true }).click()
  return trigger
}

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

export async function logoutFromStudio(page: Page) {
  await page.keyboard.press('Control+k')
  await page.getByRole('button', { name: '退出登录', exact: true }).click()
}

export async function expandConversation(page: Page) {
  const workspace = page.locator('.conversation-workspace')
  await expect(workspace).toBeVisible({ timeout: 20000 })
  const sidePanel = page.locator('#studio-side-panel')
  if ((await sidePanel.count()) && (await sidePanel.getAttribute('data-state')) === 'closed') {
    await page.locator('#editor-assistant-trigger').click()
  }
  await expect(page.locator('.conversation-panel')).toBeVisible({ timeout: 20000 })
}

export async function navigate(page: Page, name: string) {
  if (name === '定时任务' && new URL(page.url()).hash === '#/schedules') return
  await expect(
    page
      .locator(
        '#workspace-content > section:not(.async-view-state):visible, .conversation-workspace, h1:visible'
      )
      .first()
  ).toBeVisible({
    timeout: 30000,
  })

  if (await page.locator('.conversation-workspace').isVisible()) {
    await page.getByRole('button', { name: '返回工作台', exact: true }).click()
    await expect(page.locator('.workspace-sidebar')).toBeVisible({ timeout: 20000 })
  }

  const nav = page.getByRole('navigation', { name: '主工作区' })

  if (name === '工作台' || name === '创作工作台' || name === '创作台' || name === '我的演示文稿') {
    if (new URL(page.url()).hash !== '#/home') {
      await nav.getByRole('button', { name: '工作台', exact: true }).click()
    }
    await expect(
      page.locator('#workspace-content > section:not(.async-view-state):visible').first()
    ).toBeVisible({ timeout: 30000 })
    return
  }

  if (name === '模板库' || name === '模板与布局') {
    if (new URL(page.url()).hash !== '#/templates') {
      await nav.getByRole('button', { name: '模板库', exact: true }).click()
    }
    await expect(
      page.locator('#workspace-content > section:not(.async-view-state):visible').first()
    ).toBeVisible({ timeout: 30000 })
    return
  }

  if (name === '知识库' || name === '我的知识库') {
    if (new URL(page.url()).hash !== '#/knowledge') {
      await nav.getByRole('button', { name: '知识库', exact: true }).click()
    }
    await expect(
      page.locator('#workspace-content > section:not(.async-view-state):visible').first()
    ).toBeVisible({ timeout: 30000 })
    return
  }

  if (name === '下载记录' || name === '导出与下载记录') {
    const directBtn = nav.getByRole('button', { name: '导出与下载', exact: true })
    if (await directBtn.isVisible()) {
      await directBtn.click()
    } else {
      await page.goto('/#/downloads')
    }
    await expect(page.locator('.system-console')).toBeVisible({ timeout: 20000 })
    return
  }

  if (name === '我的任务' || name === '任务中心') {
    const directBtn = nav.getByRole('button', { name: '任务与定时', exact: true })
    if (await directBtn.isVisible()) {
      await directBtn.click()
    } else {
      await page.goto('/#/tasks')
    }
    await expect(page.locator('.system-console')).toBeVisible({ timeout: 20000 })
    if (new URL(page.url()).hash !== '#/tasks') {
      const queueBtn = page.getByRole('button', { name: '任务队列', exact: true })
      if (await queueBtn.isVisible()) await queueBtn.click()
    }
    return
  }

  if (name === '定时任务') {
    if (new URL(page.url()).hash === '#/schedules') return
    const directBtn = nav.getByRole('button', { name: '任务与定时', exact: true })
    if (await directBtn.isVisible()) {
      await directBtn.click()
    } else {
      await page.goto('/#/schedules')
    }
    await expect(page.locator('.system-console')).toBeVisible({ timeout: 20000 })
    if (new URL(page.url()).hash !== '#/schedules') {
      const scheduleBtn = page.getByRole('button', { name: '定时规则', exact: true })
      if (await scheduleBtn.isVisible()) await scheduleBtn.click()
    }
    return
  }

  await page.getByRole('button', { name: '设置与后台', exact: true }).click()
  const settings = page.locator('.system-console')
  await settings.waitFor()

  if (name === 'AI 管理' || name === '模型运行策略') {
    if (await settings.locator('aside').isVisible()) {
      await settings.getByRole('tab', { name: 'AI 配置与模型', exact: true }).click()
    }
    if (name === '模型运行策略') {
      await page.getByRole('tab', { name: '运行策略', exact: true }).click()
    }
    return
  }

  if (name === '运行设置' || name === '平台运行') {
    if (await settings.locator('aside').isVisible()) {
      await settings.getByRole('tab', { name: '平台运行状态', exact: true }).click()
    }
    return
  }

  if (name === '团队成员' || name === '系统账号' || name === '角色与权限' || name === '管理设置') {
    if (await settings.locator('aside').isVisible()) {
      await settings.getByRole('tab', { name: '团队与权限', exact: true }).click()
    }
    await settings.locator('.identity-settings').waitFor()
    if (name === '系统账号' || name === '角色与权限') {
      await page.getByRole('tab', { name, exact: true }).click()
    } else if (
      name === '团队成员' &&
      (await settings.getByRole('tab', { name, exact: true }).isVisible())
    ) {
      await page.getByRole('tab', { name: '团队成员', exact: true }).click()
    }
  }
}

export async function selectPageSize(page: Page, value: string | number) {
  const select = page.getByRole('combobox', { name: '每页条数', exact: true })
  await select.focus()
  await select.press('ArrowDown')
  await page.getByRole('option', { name: `${value} 条`, exact: true }).click()
}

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
  const option = listboxId
    ? page.locator(`[id="${listboxId}"]`).getByRole('option', { name: optionName }).first()
    : page.getByRole('option', { name: optionName }).and(page.locator(':visible')).first()
  await option.click()
}
