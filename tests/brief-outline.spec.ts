import { protocolResponse, unloadFixturePage } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import type { BriefRevision, OutlineRevision } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { navigate, openConversation } from './navigation'

test.afterEach(unloadFixturePage)

async function fixture(
  page: Page,
  options: {
    unknown?: boolean
    conflict?: boolean
    conflictReadFailure?: boolean
    readonly?: boolean
    denied?: boolean
    noTaskRead?: boolean
    initialReadFailure?: boolean
  } = {}
) {
  const f = draftFixture(),
    id = draftIds.deck
  f.workspace.writeControl = {
    mode: options.readonly ? 'generating' : 'editable',
    controlEpoch: 0,
    generationTaskId: options.readonly ? draftIds.task : null,
    revision: 1,
  }
  f.workspace.activeTaskIds = []
  let brief: BriefRevision = {
    deckId: id,
    revision: 1,
    planVersion: 1,
    content: {
      topic: '经营汇报',
      audience: '管理团队',
      goal: '确认下一季度重点',
      language: 'zh-CN',
      pageCount: 5,
      tone: '专业',
      constraints: ['保留事实来源'],
    },
  }
  let outline: OutlineRevision = {
    deckId: id,
    revision: 1,
    planVersion: 1,
    content: {
      pages: [
        {
          clientItemId: draftIds.slide,
          title: '关键进展',
          purpose: '解释业务变化',
          points: ['基于已确认事实'],
        },
      ],
    },
  }
  const writes: { path: string; etag: string; body: unknown }[] = []
  let initialReadFailed = false
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: null,
    snapshotAt: draftNow,
  })
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    const kind = path.endsWith('/brief') ? 'brief' : path.endsWith('/outline') ? 'outline' : null
    if (
      options.initialReadFailure &&
      kind === 'brief' &&
      route.request().method() === 'GET' &&
      !initialReadFailed
    ) {
      initialReadFailed = true
      return route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'UNAVAILABLE', message: '简报读取失败，请重读' },
        })
      )
    }
    if (kind && route.request().method() === 'PUT') {
      writes.push({
        path,
        etag: route.request().headers()['if-match'],
        body: route.request().postDataJSON(),
      })
      expect(route.request().headers()['x-csrf-token']).toBe('outline-csrf')
      if (options.conflict && writes.length === 1) {
        brief = { ...brief, revision: 2, content: { ...brief.content, topic: '另一窗口的主题' } }
        await route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'PRECONDITION_FAILED', message: '修订冲突' },
          })
        )
        return
      }
      if (options.unknown && writes.length === 1) {
        await route.fulfill(
          protocolResponse({ status: 503, json: { code: 'UNKNOWN', message: '原请求结果待核对' } })
        )
        return
      }
      if (kind === 'brief')
        brief = { ...brief, revision: brief.revision + 1, content: route.request().postDataJSON() }
      else
        outline = {
          ...outline,
          revision: outline.revision + 1,
          content: route.request().postDataJSON(),
        }
      await route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: draftIds.task,
            resourceId: id,
            taskId: draftIds.task,
            statusUrl: `/api/v1/tasks/${draftIds.task}`,
            resourceUrl: `/api/v1/decks/${id}/${kind}`,
          },
        })
      )
      return
    }
    if (kind) {
      if (options.conflictReadFailure && writes.length === 1) {
        await route.fulfill(
          protocolResponse({
            status: 503,
            json: { code: 'UNAVAILABLE', message: '最新状态读取失败' },
          })
        )
        return
      }
      const data = kind === 'brief' ? brief : outline
      expect(
        publicValidator.check(kind === 'brief' ? 'BriefRevision' : 'OutlineRevision', data)
      ).toEqual([])
      await route.fulfill(
        protocolResponse({ status: 200, json: data, headers: { etag: `"${data.revision}"` } })
      )
      return
    }
    const data =
      path === '/me'
        ? {
            user: { id, displayName: '大纲编辑用户' },
            csrfToken: 'outline-csrf',
            personalActions: [
              'deck.read',
              'authoring.read',
              'authoring.write',
              'ai.use',
              ...(!options.noTaskRead ? ['task.read'] : []),
              ...(!options.denied ? ['deck.edit'] : []),
            ],
            platformActions: [],
            session: {
              createdAt: draftNow,
              idleExpiresAt: draftNow,
              absoluteExpiresAt: draftNow,
              authorizationRevision: 1,
              identityCheckedAt: draftNow,
            },
          }
        : path === '/workspaces'
          ? list([])
          : path === '/decks'
            ? list([f.workspace.deck])
            : path === `/decks/${id}/workspace`
              ? { ...f.workspace, brief, outline }
              : path === `/decks/${id}/messages` || path === `/decks/${id}/proposals`
                ? list([])
                : path === `/tasks/${draftIds.task}`
                  ? {
                      ...f.task,
                      capability: 'authoring.revise',
                      state: 'succeeded',
                      waitReason: null,
                      progress: {
                        phase: 'completed',
                        completedUnits: 1,
                        totalUnits: 1,
                        message: '已保存',
                        pageProgress: null,
                      },
                    }
                  : null
    await route.fulfill(
      protocolResponse({
        status: data ? 200 : 404,
        json: data ?? { code: 'NOT_FOUND', message: '无夹具' },
      })
    )
  })
  await page.goto('/')
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('button', { name: /^大纲与简报/ }).click()
  const panel = page.getByRole('region', { name: '创作简报与大纲' })
  if (options.initialReadFailure) {
    await expect(panel.getByRole('button', { name: '读取最新' })).toBeVisible()
    return { panel, writes }
  }
  await expect(panel.getByText('关键进展', { exact: true })).toBeVisible()
  await expect(panel.getByRole('button', { name: '读取最新' })).toHaveCount(0)
  await expect(panel.locator('button[aria-expanded]').filter({ hasText: '创作简报' })).toHaveText(
    '创作简报'
  )
  await panel.locator('button[aria-expanded]').filter({ hasText: '创作简报' }).click()
  return { panel, writes }
}

test('简报读取失败可键盘重读，恢复常态后焦点回到面板标题', async ({ page }) => {
  const { panel, writes } = await fixture(page, { initialReadFailure: true })
  const retry = panel.getByRole('button', { name: '读取最新' })
  await retry.focus()
  await retry.press('Enter')
  await expect(retry).toHaveCount(0)
  await expect(panel.getByRole('heading', { name: '创作简报与大纲', exact: true })).toBeFocused()
  expect(writes).toHaveLength(0)
})

test('简报未知写入刷新后核对原正文与ETag，大纲顺序编辑不写页面正文', async ({ page }, info) => {
  const { panel, writes } = await fixture(page, { unknown: true })
  await panel.getByRole('button', { name: '编辑简报', exact: true }).click()
  await expect(panel.getByRole('button', { name: '读取最新' })).toBeVisible()
  await panel.getByLabel('主题', { exact: true }).fill('下一季度经营重点')
  await panel.getByRole('button', { name: '保存简报', exact: true }).click()
  await expect(panel.getByRole('alert')).toContainText('待核对')
  await page.reload()
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('button', { name: /^大纲与简报/ }).click()
  await expect(panel.getByLabel('主题', { exact: true })).toHaveValue('下一季度经营重点')
  await panel.getByRole('button', { name: '核对原保存请求' }).click()
  await expect(panel.getByText('已保存并读取当前内容。')).toBeVisible()
  expect(writes).toHaveLength(2)
  expect(writes[1]).toEqual(writes[0])
  await panel.getByRole('button', { name: '编辑大纲', exact: true }).click()
  await panel.getByRole('button', { name: '添加大纲项' }).click()
  await panel.getByLabel('标题', { exact: true }).nth(1).fill('下一步行动')
  await panel.getByLabel('本页目的').nth(1).fill('明确执行责任')
  await panel.getByRole('button', { name: '上移', exact: true }).nth(1).click()
  await panel.getByRole('button', { name: '保存大纲', exact: true }).click()
  await expect(panel.getByText('已保存并读取当前内容。')).toBeVisible()
  expect(writes[2].path).toMatch(/\/outline$/)
  expect(
    (writes[2].body as { pages: { title: string; pageId?: string }[] }).pages.map(
      (item) => item.title
    )
  ).toEqual(['下一步行动', '关键进展'])
  expect((writes[2].body as { pages: unknown[] }).pages[0]).not.toHaveProperty('pageId')
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`brief-outline-${width}x${height}.png`) })
  }
})

test('简报修订冲突保留草稿，明确选用当前修订后才能再次保存', async ({ page }) => {
  const { panel, writes } = await fixture(page, { conflict: true })
  await panel.getByRole('button', { name: '编辑简报', exact: true }).click()
  await panel.getByLabel('主题', { exact: true }).fill('保留我的主题')
  await panel.getByRole('button', { name: '保存简报', exact: true }).click()
  await expect(panel.getByRole('alert')).toContainText('未自动覆盖')
  await expect(panel.getByLabel('主题', { exact: true })).toHaveValue('保留我的主题')
  expect(writes).toHaveLength(1)
  await panel.getByRole('button', { name: '使用当前修订继续编辑' }).click()
  await panel.getByRole('button', { name: '保存简报', exact: true }).click()
  await expect(panel.getByText('已保存并读取当前内容。')).toBeVisible()
  expect(writes[1].etag).toBe('"2"')
  expect((writes[1].body as { topic: string }).topic).toBe('保留我的主题')
})

test('生成期间和无编辑权限时简报大纲只读', async ({ page }) => {
  const { panel, writes } = await fixture(page, { readonly: true })
  await expect(panel.getByRole('button', { name: '编辑简报', exact: true })).toBeDisabled()
  await expect(panel.getByRole('button', { name: '编辑大纲', exact: true })).toBeDisabled()
  expect(writes).toHaveLength(0)
})

test('仅有读取权限不显示可执行的简报大纲写入', async ({ page }) => {
  const { panel, writes } = await fixture(page, { denied: true })
  await expect(panel.getByRole('button', { name: '编辑简报', exact: true })).toBeDisabled()
  await expect(panel.getByRole('button', { name: '编辑大纲', exact: true })).toBeDisabled()
  expect(writes).toHaveLength(0)
})

test('冲突后读取失败保留原保存屏障及原ETag', async ({ page }) => {
  const { panel, writes } = await fixture(page, { conflict: true, conflictReadFailure: true })
  await panel.getByRole('button', { name: '编辑简报', exact: true }).click()
  await panel.getByLabel('主题', { exact: true }).fill('等待核对的主题')
  await panel.getByRole('button', { name: '保存简报', exact: true }).click()
  await expect(panel.getByRole('alert')).toContainText('最新状态读取失败')
  await expect(panel.getByRole('button', { name: '核对原保存请求' })).toBeEnabled()
  await expect(panel.getByRole('button', { name: '保存简报', exact: true })).toBeDisabled()
  await panel.getByRole('button', { name: '核对原保存请求' }).click()
  await expect(panel.getByText('已保存并读取当前内容。')).toBeVisible()
  expect(writes[1]).toEqual(writes[0])
})

test('已受理而无任务读取权限时不轮询，保留原请求', async ({ page }) => {
  const { panel, writes } = await fixture(page, { noTaskRead: true })
  let taskReads = 0
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === `/api/v1/tasks/${draftIds.task}`) taskReads++
  })
  await panel.getByRole('button', { name: '编辑简报', exact: true }).click()
  await panel.getByLabel('主题', { exact: true }).fill('已受理的主题')
  await panel.getByRole('button', { name: '保存简报', exact: true }).click()
  await expect(
    panel.getByText('保存已受理，当前无任务读取权限；保留原请求，待权限恢复后核对。')
  ).toBeVisible()
  await panel.getByRole('button', { name: '核对原保存请求' }).click()
  expect(writes).toHaveLength(1)
  expect(taskReads).toBe(0)
})

test('简报折叠、编辑和取消可用键盘完成，取消不发送写入', async ({ page }) => {
  const { panel, writes } = await fixture(page)
  const summary = panel.locator('button[aria-expanded]').filter({ hasText: '创作简报' })
  await summary.focus()
  await page.keyboard.press('Enter')
  await expect(panel.getByRole('button', { name: '编辑简报', exact: true })).toBeHidden()
  await page.keyboard.press('Enter')
  await panel.getByRole('button', { name: '编辑简报', exact: true }).focus()
  await page.keyboard.press('Enter')
  await panel.getByLabel('主题', { exact: true }).focus()
  await expect(panel.getByLabel('主题', { exact: true })).toBeFocused()
  await panel.getByRole('button', { name: '取消编辑', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(summary).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(panel.getByRole('button', { name: '编辑简报', exact: true })).toBeVisible()
  expect(writes).toHaveLength(0)
})
