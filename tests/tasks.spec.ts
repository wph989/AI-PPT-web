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
      totalUnits: 1,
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
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: `event: snapshot\ndata: {"taskId":"${id}"}\n\n`,
      })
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
    await route.fulfill({
      status: bodies[path] ? 200 : 404,
      contentType: 'application/json',
      body: JSON.stringify(bodies[path] ?? { code: 'NOT_FOUND', message: '未登记夹具' }),
    })
  })
  await page.goto('/')
  await page.getByRole('button', { name: '我的任务', exact: true }).click()
  await expect(page.getByRole('heading', { name: '我的任务' })).toBeVisible()
  await page.getByRole('button', { name: /内容检查.*运行中/ }).click()
  await expect(page.getByRole('heading', { name: '内容检查' })).toBeVisible()
  // 使用当前后端单处理器协议，非空执行记录必须通过校验。
  await expect(page.getByText('执行记录 1', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '暂停任务', exact: true }).click()
  await expect(page.getByRole('button', { name: '恢复任务', exact: true })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '已确认上次控制回执' })).toBeVisible()
  expect(writes).toBe(1)
  await page.getByRole('button', { name: '取消任务', exact: true }).click()
  await expect(page.getByRole('alertdialog')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '取消任务', exact: true })).toBeFocused()
  expect(writes).toBe(1)
  expect(snapshotReads).toBeGreaterThan(1)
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
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await page.getByRole('button', { name: /内容检查.*等待条件/ }).click()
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
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await page.getByRole('button', { name: /内容检查.*已暂停/ }).click()
  await expect(page.getByText('等待计时已暂停，恢复后继续使用剩余时间。')).toBeVisible()
  await expect(page.getByText(/等待截止：/)).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  )
  await page.screenshot({ path: testInfo.outputPath('task-center.png'), fullPage: true })
})
