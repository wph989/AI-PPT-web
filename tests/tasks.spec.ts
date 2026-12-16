import { protocolResponse } from './protocol-fixture'
import { navigate } from './navigation'
import { expect, test } from '@playwright/test'
import type { TaskWaitEpisode } from '@aippt/protocol/types'

test('任务通知读取快照，控制响应丢失后查回执且不重复写入', async ({ page }, testInfo) => {
  const id = '70000000-0000-4000-8000-000000000001'
  const owner = '70000000-0000-4000-8000-000000000002'
  const now = '2026-10-07T00:00:00Z'
  let writes = 0,
    snapshotReads = 0
  const task = {
    id,
    workspaceId: null,
    deckId: null,
    capability: 'quality.check',
    state: 'running',
    revision: 1,
    planVersion: 1,
    attemptNumber: 1,
    progress: {
      phase: 'checking',
      completedUnits: 0,
      totalUnits: null as number | null,
      message: '正在检查',
      pageProgress: null,
    },
    waitReason: null,
    checkpoint: null,
    allowedActions: ['pause', 'cancel'],
    resultResourceUrl: null,
    eventCursor: 'task-initial',
    error: null,
    createdAt: now,
    updatedAt: now,
    controlEpoch: 0,
    runtimeEpoch: 0,
    handlerVersion: 'fixture.v1',
    inputSchemaVersion: 1,
    waitEpisode: null as TaskWaitEpisode | null,
    stepsUrl: `/api/v1/tasks/${id}/steps`,
    scope: 'personal',
    result: null,
    controlReceipts: [] as unknown[],
    ownerId: owner,
  }
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: null,
    snapshotAt: now,
  })
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === `/tasks/${id}/controls`) {
      writes += 1
      const command = route.request().postDataJSON() as { commandId: string; action: string }
      expect(command.action).toBe('pause')
      expect(route.request().headers()['if-match']).toBe('"1"')
      task.state = 'paused'
      task.revision = 2
      task.allowedActions = ['resume', 'cancel']
      task.eventCursor = 'task-paused'
      task.controlReceipts.push({
        id: command.commandId,
        taskId: id,
        action: 'pause',
        status: 'completed',
        taskState: 'paused',
        taskRevision: 2,
        reason: null,
      })
      // 服务端已提交，但客户端没收到响应；UI必须核对回执，不能重发新commandId。
      await route.abort('failed')
      return
    }
    if (path === `/tasks/${id}/events`) {
      await route.fulfill(
        protocolResponse({
          status: 200,
          contentType: 'text/event-stream',
          body: `event: snapshot\ndata: {"taskId":"${id}"}\n\n`,
        })
      )
      return
    }
    if (path === `/tasks/${id}`) snapshotReads += 1
    const bodies: Record<string, unknown> = {
      '/me': {
        user: { id: owner, displayName: '任务用户' },
        csrfToken: 'fixture-csrf',
        platformActions: [],
        personalActions: ['task.read', 'task.control'],
        session: {
          createdAt: now,
          idleExpiresAt: '2026-10-08T00:00:00Z',
          absoluteExpiresAt: '2026-10-08T00:00:00Z',
          authorizationRevision: 1,
          identityCheckedAt: now,
        },
      },
      '/workspaces': list([]),
      '/tasks': list([task]),
      [`/tasks/${id}`]: task,
      [`/tasks/${id}/steps`]: list([
        {
          id: '70000000-0000-4000-8000-000000000003',
          taskId: id,
          stepKey: 'execute',
          stepGeneration: 1,
          handlerVersion: 'fixture.v1',
          inputHash: 'a'.repeat(64),
          state: task.waitEpisode ? 'waiting' : 'running',
          waitReason: null,
          executionEpoch: 1,
          nextAttemptAt: null,
          checkpoint: null,
          artifactIds: [],
          operationId: null,
          invocationIds: [],
          error: null,
          updatedAt: now,
          planVersion: 1,
        },
      ]),
    }
    await route.fulfill(
      protocolResponse({
        status: bodies[path] ? 200 : 404,
        contentType: 'application/json',
        body: JSON.stringify(bodies[path] ?? { code: 'NOT_FOUND', message: '未登记夹具' }),
      })
    )
  })
  await page.goto('/')
  await navigate(page, '我的任务')
  await expect(page.getByRole('heading', { name: '任务中心' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '任务中心' })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: '进度', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '卡片', exact: true }).click()
  await expect(page.locator('.task-cards')).toBeVisible()
  await page.getByRole('button', { name: '列表', exact: true }).click()
  await page.getByRole('button', { name: /内容检查.*运行中/ }).click()
  await expect(page.getByRole('heading', { name: '内容检查' })).toBeVisible()
  const progress = page.getByRole('progressbar')
  await expect(progress).toHaveAttribute('data-state', 'indeterminate')
  await expect(progress).not.toHaveAttribute('aria-valuenow')
  // 使用当前后端单处理器协议，非空执行记录必须通过校验。
  await expect(page.getByText('执行记录 1', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '暂停任务', exact: true }).click()
  await expect(page.getByRole('button', { name: '恢复任务', exact: true })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '已确认上次控制回执' })).toBeVisible()
  expect(writes).toBe(1)
  await page.getByRole('button', { name: '取消任务', exact: true }).click()
  await expect(
    page.getByRole('alertdialog').getByRole('button', { name: '返回', exact: true })
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '取消任务', exact: true })).toBeFocused()
  expect(writes).toBe(1)
  expect(snapshotReads).toBeGreaterThan(1)
  // 列表控制进入详情后，确认返回和Esc交接至可见详情按钮，不发送取消。
  const rowCancel = page.locator('.task-table').getByRole('button', { name: '取消', exact: true })
  for (const method of ['escape', 'return']) {
    await page.getByRole('button', { name: '返回任务列表', exact: true }).click()
    await rowCancel.click()
    await expect(
      page.getByRole('alertdialog').getByRole('button', { name: '返回', exact: true })
    ).toBeFocused()
    if (method === 'escape') await page.keyboard.press('Escape')
    else
      await page.getByRole('alertdialog').getByRole('button', { name: '返回', exact: true }).click()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(page.getByRole('button', { name: '取消任务', exact: true })).toBeFocused()
  }
  expect(writes).toBe(1)
  Object.assign(task, {
    state: 'waiting',
    waitReason: 'frontend_conversion',
    waitEpisode: {
      id: '70000000-0000-4000-8000-000000000004',
      reason: 'frontend_conversion',
      policyRevision: 1,
      startedAt: now,
      accumulatedSeconds: 0,
      segmentStartedAt: now,
      clockState: 'counting',
      warnAfterSeconds: 86400,
      expiresAfterSeconds: 172800,
      warningDueAt: null,
      expiryDueAt: '2026-10-09T00:00:00Z',
      warningAt: '2026-10-08T00:00:00Z',
      terminalReceiptId: null,
      decisionId: null,
    },
  })
  await page.getByRole('button', { name: '返回任务列表', exact: true }).click()
  task.progress.totalUnits = 4
  task.progress.completedUnits = 1
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await page.getByRole('button', { name: /内容检查.*等待条件/ }).click()
  await expect(progress).toHaveAttribute('aria-valuenow', '25')
  await expect(page.getByText('等待已达到告警时间，请处理所需条件。')).toBeVisible()
  await expect(page.getByText(/等待截止：/)).toBeVisible()
  Object.assign(task, {
    state: 'paused',
    waitEpisode: {
      ...task.waitEpisode!,
      clockState: 'suspended',
      segmentStartedAt: null,
      expiryDueAt: null,
    },
  })
  await page.getByRole('button', { name: '返回任务列表', exact: true }).click()
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await page.getByRole('button', { name: /内容检查.*已暂停/ }).click()
  await expect(page.getByText('等待计时已暂停，恢复后继续使用剩余时间。')).toBeVisible()
  await expect(page.getByText(/等待截止：/)).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  )
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: testInfo.outputPath('task-center.png'), fullPage: true })
  await page.getByRole('button', { name: '返回任务列表', exact: true }).click()
  // 宽屏不能通过拉长筛选控件补满整行，否则小字和空白会让信息更难扫描。
  await page.setViewportSize({ width: 1920, height: 1000 })
  const search = page.getByLabel('搜索任务', { exact: true })
  expect((await search.boundingBox())!.width).toBeLessThanOrEqual(360)
  for (const element of [
    page.locator('label').filter({ hasText: '搜索任务' }),
    search,
    page
      .getByRole('navigation', { name: '主工作区' })
      .getByRole('button', { name: '工作台', exact: true }),
  ]) {
    expect(
      await element.evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize))
    ).toBeGreaterThanOrEqual(14)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('task-center-wide.png'), fullPage: true })
  await page.route(/\/api\/v1\/tasks(?:\?.*)?$/, (route) =>
    route.fulfill(
      protocolResponse({ json: { items: [], nextCursor: null, totalCount: null, snapshotAt: now } })
    )
  )
  await navigate(page, '创作工作台')
  await navigate(page, '我的任务')
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await expect(page.getByRole('heading', { name: '暂无任务', exact: true })).toBeVisible()
  await expect(page.getByText('开始创作或发起内容检查后，可以在这里查看进度。')).toBeVisible()
  await expect(page.getByRole('button', { name: '查看全部任务' })).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('task-center-empty-wide.png'), fullPage: true })
})
