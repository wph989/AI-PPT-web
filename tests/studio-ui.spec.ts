import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { installWorkspace } from './workspace-fixture'
import { expectGuestWorkbench } from './navigation'
import { draftIds, draftNow } from './page-draft-fixture'
import { protocolResponse, unloadFixturePage } from './protocol-fixture'

test.afterEach(unloadFixturePage)

test('失去编辑权限后可明确放弃草稿退出，取消和登出失败保留草稿', async ({ page }, info) => {
  const omitted: string[] = []
  await installWorkspace(page, omitted)
  let logoutAttempts = 0
  let allowLogout = false
  let releaseLogout: (() => void) | undefined
  const logoutKeys: (string | undefined)[] = []
  await page.route('**/api/v1/auth/logout', async (route) => {
    logoutAttempts++
    logoutKeys.push(route.request().headers()['idempotency-key'])
    if (!allowLogout)
      return route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'UNAVAILABLE', message: '退出服务暂不可用' },
        })
      )
    await new Promise<void>((resolve) => (releaseLogout = resolve))
    return route.fulfill(
      protocolResponse({ json: { localSessionRevoked: true, endSessionUrl: null } })
    )
  })
  const readDraft = () =>
    page.evaluate(async (id) => {
      const path = '/src/modules/editor/editor-recovery.ts'
      const { readEditorRecovery } = await import(path)
      return readEditorRecovery(id, id)
    }, draftIds.deck)
  const openLogout = async () => {
    await page.getByRole('button', { name: '账号菜单', exact: true }).click()
    await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
  }

  await page.goto(`/#/authoring?deck=${draftIds.deck}`)
  const shape = page.locator('.center-body .editable-element-shape').first()
  await expect(shape).toBeVisible()
  await shape.click({ position: { x: 30, y: 30 } })
  await page.keyboard.press('ArrowRight')
  await page
    .getByRole('navigation', { name: '主工作区' })
    .getByRole('button', { name: '工作台', exact: true })
    .click()
  await expect(page.locator('.deck-grid')).toBeVisible()
  const originalDraft = await readDraft()
  expect(originalDraft.edits).toHaveLength(1)
  omitted.push('deck.edit')
  await page.reload()
  await expect(page.locator('.deck-grid')).toBeVisible()
  await openLogout()
  const dialog = page.getByRole('dialog', { name: '退出前请保存文稿' })
  await expect(dialog.getByRole('button', { name: '打开待保存文稿', exact: true })).toBeFocused()
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(
      dialog.getByRole('button', { name: '放弃草稿并退出', exact: true })
    ).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`logout-drafts-${width}x${height}.png`) })
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: '账号菜单', exact: true })).toBeFocused()
  expect(logoutAttempts).toBe(0)
  expect(await readDraft()).toEqual(originalDraft)

  await openLogout()
  await dialog.getByRole('button', { name: '打开待保存文稿', exact: true }).click()
  await expect(page.locator('.conversation-workspace')).toBeVisible()
  await expect(page.locator('.pptist-editor')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '在线编辑', exact: true })).toHaveCount(0)
  await openLogout()
  const discard = dialog.getByRole('button', { name: '放弃草稿并退出', exact: true })
  await discard.click()
  await expect(dialog.getByRole('alert')).toContainText('退出服务暂不可用')
  expect(await readDraft()).toEqual(originalDraft)
  expect(logoutAttempts).toBe(1)

  allowLogout = true
  await discard.click()
  await expect(discard).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  expect(await readDraft()).toEqual(originalDraft)
  expect(logoutAttempts).toBe(2)
  expect(logoutKeys[0]).toBeTruthy()
  expect(logoutKeys[1]).toBe(logoutKeys[0])
  releaseLogout!()
  await expectGuestWorkbench(page)
  await expect.poll(readDraft).toBeNull()
})

test('编辑页保留项目框架，导航与返回仍保留同一文稿和消息草稿', async ({ page }, info) => {
  await installWorkspace(page)
  await page.goto(`/#/authoring?deck=${draftIds.deck}`)
  await expect(page.locator('.pptist-editor')).toBeVisible({ timeout: 20000 })
  const notes = page.getByRole('button', { name: '展开备注', exact: true })
  await notes.focus()
  await notes.press('Enter')
  await expect(page.getByRole('button', { name: '收起备注', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true'
  )
  await page.getByRole('button', { name: '收起备注', exact: true }).press('Enter')
  await expect(notes).toBeFocused()
  const input = page.getByLabel('消息', { exact: true })
  await input.fill('在项目导航往返后继续创作')
  const nav = page.getByRole('navigation', { name: '主工作区' })
  for (const { width, height } of [
    { width: 1440, height: 1000 },
    { width: 1920, height: 1000 },
    { width: 2560, height: 1000 },
    { width: 1440, height: 800 },
  ]) {
    await page.setViewportSize({ width, height })
    await expect(nav).toBeInViewport()
    await expect(page.getByRole('button', { name: '设置与后台', exact: true })).toBeInViewport()
    await expect(input).toBeInViewport()
    expect((await page.locator('.conversation-composer').boundingBox())!.height).toBeLessThan(230)
    const tools = page.locator('.conversation-composer')
    const centers = await Promise.all(
      ['选择知识库', '消息附件', '发送消息'].map((name) =>
        tools.getByRole('button', { name, exact: true }).evaluate((button) => {
          const rect = button.getBoundingClientRect()
          return rect.top + rect.height / 2
        })
      )
    )
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(1)
    const bounds = await page.locator('.conversation-workspace').boundingBox()
    expect(bounds!.y).toBe(54)
    expect(bounds!.y + bounds!.height).toBe(height)
    await expect(page.getByRole('button', { name: '侧面板', exact: true })).toHaveCount(1)
    await expect(page.getByRole('tab', { name: 'AI 协作', exact: true })).toHaveCount(1)
    await page.screenshot({ path: info.outputPath(`studio-${width}x${height}.png`) })
  }
  await nav.getByRole('button', { name: '模板库', exact: true }).click()
  await expect(page.getByRole('heading', { name: '模板与布局', exact: true })).toBeVisible()
  await page.goBack()
  await expect(page.locator('.pptist-editor')).toBeVisible({ timeout: 20000 })
  await expect(input).toHaveValue('在项目导航往返后继续创作')
  await page.getByRole('button', { name: '收起侧面板', exact: true }).click()
  await expect(page.getByRole('button', { name: 'AI 协作', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'AI 协作', exact: true }).click()
  await expect(input).toHaveValue('在项目导航往返后继续创作')
})

test('作品视图连续切换保持键盘焦点并清理过渡身份，减少动效直接更新', async ({ page }) => {
  await installWorkspace(page)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  const group = page.getByRole('group', { name: '文稿显示方式' })
  for (const mode of ['列表', '卡片', '列表', '卡片']) {
    const toggle = group.getByRole('button', { name: mode, exact: true })
    await toggle.focus()
    await toggle.press('Space')
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await expect(toggle).toBeFocused()
  }
  await expect.poll(() => page.locator('[style*="view-transition-name: studio-"]').count()).toBe(0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await group.getByRole('button', { name: '列表', exact: true }).click()
  await expect(page.locator('.deck-table')).toBeVisible()
  expect(
    await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter(
            (animation) =>
              animation.effect instanceof KeyframeEffect &&
              animation.effect.pseudoElement?.includes('view-transition')
          ).length
    )
  ).toBe(0)
  expect(errors).toEqual([])
})

test('快照前反向切换采用最后选择，动画跳过仍完成布局更新', async ({ page }) => {
  await installWorkspace(page)
  await page.goto('/')
  await expect(page.locator('.deck-grid')).toBeVisible()
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion })
    await page.evaluate(async () => {
      const group = document.querySelector('[aria-label="文稿显示方式"]')!
      const buttons = [...group.querySelectorAll<HTMLButtonElement>('button')]
      buttons.find((button) => button.textContent?.includes('列表'))!.click()
      await Promise.resolve()
      await Promise.resolve()
      buttons.find((button) => button.textContent?.includes('卡片'))!.click()
    })
    await expect(page.getByRole('button', { name: '卡片', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await expect(page.locator('.deck-grid')).toBeVisible()
    await expect(page.locator('[style*="view-transition-name: studio-"]')).toHaveCount(0)
  }
})

test('流式正文沿原消息更新，只有新消息入场，时间可见且减少动效保留内容', async ({ page }) => {
  const { messages } = await installWorkspace(page)
  await page.goto(`/#/authoring?deck=${draftIds.deck}`)
  await expect(page.locator('.message-list li')).toHaveCount(24)
  const latest = messages.at(-1)!
  latest.text = '流式回复的首段'
  await page.getByRole('button', { name: '刷新会话', exact: true }).click()
  await expect(page.getByText(latest.text, { exact: true })).toBeVisible()
  await expect(page.locator('.message-list li')).toHaveCount(24)
  await expect(page.locator('.message-list time').last()).toBeVisible()
  await expect(page.locator('.message-list li.studio-message-enter-active')).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  messages.push({
    ...latest,
    id: '00000000-0000-4000-8000-000000000199',
    text: '新消息已到达',
    createdAt: draftNow,
  })
  await page.getByRole('button', { name: '刷新会话', exact: true }).click()
  await expect(page.getByText('新消息已到达', { exact: true })).toBeVisible()
  await expect(page.locator('.message-list li')).toHaveCount(25)
  await expect(page.locator('.message-list li').last()).toHaveCSS('translate', 'none')
})

test('权威页面更新才提示变化，重排保持当前页且新页不增加写请求', async ({ page }) => {
  const { workspace } = await installWorkspace(page)
  const writes: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' || request.method() === 'PUT') writes.push(request.url())
  })
  await page.goto(`/#/authoring?deck=${draftIds.deck}`)
  await expect(page.locator('.thumbnail-container')).toHaveCount(1)
  const added = structuredClone(workspace.documentModel.pages[0])
  added.slideId = '00000000-0000-4000-8000-000000000211'
  added.elements = []
  added.elementOrder = []
  workspace.documentModel.pages.push(added)
  workspace.documentModel.slideOrder.unshift(added.slideId)
  workspace.documentModel.contentRevision++
  await page.getByRole('button', { name: '刷新会话', exact: true }).click()
  await expect(page.locator('.thumbnail-container')).toHaveCount(2)
  await expect(page.locator('.thumbnail-container:has(.thumbnail-item.active)')).toHaveAttribute(
    'data-slide-id',
    draftIds.slide
  )
  await expect(page.locator('.thumbnail-container').first()).toHaveAttribute(
    'data-slide-id',
    added.slideId
  )
  expect(writes).toEqual([])
})

test('真实封面进入同页画布播放一次过渡，减少动效跳过位移且保留页面', async ({
  page,
  context,
}, info) => {
  await installWorkspace(page)
  await page.addInitScript(() => {
    const log: { target: string; duration: number | null }[] = []
    Object.defineProperty(window, 'studioAnimationLog', { value: log })
    const animate = Element.prototype.animate
    Element.prototype.animate = function (frames, options) {
      log.push({
        target: String(this.className),
        duration: typeof options === 'number' ? options : Number(options?.duration) || null,
      })
      const animation = animate.call(this, frames, options)
      if (this.className === 'studio-entry-snapshot') {
        performance.mark('studio-entry-start')
        void animation.finished.catch(() => {}).finally(() => performance.mark('studio-entry-end'))
      }
      return animation
    }
  })
  const cdp = await context.newCDPSession(page)
  const events: Record<string, unknown>[] = []
  cdp.on('Tracing.dataCollected', ({ value }) => events.push(...value))
  await cdp.send('Tracing.start', {
    categories: 'toplevel,devtools.timeline,blink.user_timing',
    transferMode: 'ReportEvents',
  })
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion })
    await page.goto('/')
    await expect(page.locator('.deck-cover-preview .proposal-slide')).toBeVisible()
    await page.evaluate(async () => {
      const path = '/src/modules/editor/load-editor-workspace.ts'
      const { loadEditorWorkspace } = await import(path)
      await loadEditorWorkspace()
    })
    await page.getByRole('button', { name: /^打开文稿：/ }).click()
    await expect(page.locator('.pptist-editor')).toBeVisible({ timeout: 20000 })
    await expect
      .poll(() =>
        page.evaluate(() => {
          const log = (
            window as typeof window & { studioAnimationLog: { target: string; duration: number }[] }
          ).studioAnimationLog
          return log.filter((entry) => entry.target === 'studio-entry-snapshot').length
        })
      )
      .toBe(reducedMotion === 'reduce' ? 0 : 1)
    await expect(page.locator('.studio-entry-snapshot')).toHaveCount(0)
    await expect(page.locator('.thumbnail-container:has(.thumbnail-item.active)')).toHaveAttribute(
      'data-slide-id',
      draftIds.slide
    )
  }
  const completed = new Promise<void>((resolve) =>
    cdp.once('Tracing.tracingComplete', () => resolve())
  )
  await cdp.send('Tracing.end')
  await completed
  const rendererThreads = events.filter(
    (entry) =>
      entry.name === 'thread_name' && (entry.args as { name?: string })?.name === 'CrRendererMain'
  )
  const onRenderer = (entry: Record<string, unknown>) =>
    rendererThreads.some((thread) => thread.pid === entry.pid && thread.tid === entry.tid)
  const longTasks = events.filter(
    (entry) =>
      onRenderer(entry) &&
      (entry.name === 'RunTask' || entry.name === 'ThreadControllerImpl::RunTask') &&
      Number(entry.dur) > 50000
  )
  const entryStart = events.find((entry) => entry.name === 'studio-entry-start')
  const entryEnd = events.find((entry) => entry.name === 'studio-entry-end')
  const inEntry = (entry: Record<string, unknown>) =>
    !!entryStart &&
    !!entryEnd &&
    Number(entry.ts) >= Number(entryStart.ts) &&
    Number(entry.ts) <= Number(entryEnd.ts)
  await writeFile(
    info.outputPath('studio-motion-trace.json'),
    JSON.stringify({ traceEvents: events }),
    'utf8'
  )
  await writeFile(
    info.outputPath('studio-motion-observation.json'),
    JSON.stringify(
      {
        events: events.length,
        layouts: events.filter((entry) => entry.name === 'Layout').length,
        rendererLongTasks: longTasks.map((entry) => Number(entry.dur) / 1000),
        entryDurationMs:
          entryStart && entryEnd ? (Number(entryEnd.ts) - Number(entryStart.ts)) / 1000 : null,
        entryLayouts: events.filter((entry) => entry.name === 'Layout' && inEntry(entry)).length,
        entryLongTasks: longTasks.filter(inEntry).length,
      },
      null,
      2
    ),
    'utf8'
  )
  await cdp.detach()
})
