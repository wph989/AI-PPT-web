import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { publicValidator } from '@aippt/protocol/validate'
import { navigate } from './navigation'
const owner = '20000000-0000-4000-8000-000000000001',
  kbId = '20000000-0000-4000-8000-000000000002',
  taskId = '20000000-0000-4000-8000-000000000003',
  now = '2026-10-17T00:00:00Z'
async function fixture(page: Page, denied = false) {
  const kb = {
    id: kbId,
    name: '经营知识库',
    description: '可追溯资料',
    revision: 2,
    ownerId: owner,
    workspaceId: null,
    visibility: 'private',
    documentCount: 2,
    enabledDocumentCount: 2,
  }
  const docs = [4, 5].map((n) => ({
    id: `20000000-0000-4000-8000-00000000000${n}`,
    knowledgeBaseId: kbId,
    title: `报告${n}`,
    revision: n,
    status: 'available',
    currentVersionId: null,
    indexGeneration: 0,
    activeTaskId: null,
    enabled: true,
    assetName: `报告${n}.md`,
    updatedAt: now,
    pendingVersionId: null,
    failedStage: null,
    failureCode: null,
    permissionVersion: 1,
    deletionRevision: 0,
    excerptPolicy: null,
    cleanupTaskId: null,
  }))
  const calls: {
    path: string
    key: string | undefined
    etag: string | undefined
    body: unknown
  }[] = []
  let deleted = false,
    taskReads = 0
  const list = (items: unknown[]) => ({
    items,
    totalCount: items.length,
    nextCursor: null,
    snapshotAt: now,
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', '')
    let data: unknown,
      status = 200,
      etag: string | undefined
    if (path === '/me')
      data = {
        user: { id: owner, displayName: '知识库用户' },
        csrfToken: 'csrf',
        personalActions: [
          'knowledge.read',
          'source.read',
          ...(!denied ? ['knowledge.manage', 'source.manage', 'task.read', 'task.control'] : []),
        ],
        platformActions: [],
        session: {
          createdAt: now,
          idleExpiresAt: now,
          absoluteExpiresAt: now,
          authorizationRevision: 1,
          identityCheckedAt: now,
        },
      }
    else if (path === '/workspaces') data = list([])
    else if (path === '/knowledge-bases') data = list(deleted ? [] : [kb])
    else if (path === `/knowledge-bases/${kbId}` && request.method() === 'GET') {
      data = kb
      etag = '"2"'
    } else if (path === `/knowledge-bases/${kbId}/documents`) data = list(docs)
    else if (path.startsWith('/source-documents/')) {
      const doc = docs.find((item) => path.endsWith(item.id))!
      data = doc
      etag = `"${doc.revision}"`
    } else if (path === `/knowledge-bases/${kbId}/document-actions`) {
      calls.push({
        path,
        key: request.headers()['idempotency-key'],
        etag: request.headers()['if-match'],
        body: request.postDataJSON(),
      })
      if (calls.filter((call) => call.path === path).length === 1) {
        status = 503
        data = { code: 'UNAVAILABLE', message: '批量响应丢失' }
      } else {
        data = {
          requestId: taskId,
          items: docs.map((doc, i) => ({
            sourceId: doc.id,
            status: i ? 'failed' : 'updated',
            code: i ? 'PRECONDITION_FAILED' : null,
            taskId: null,
          })),
        }
        docs[0]!.enabled = false
        docs[0]!.revision++
      }
    } else if (path === `/knowledge-bases/${kbId}` && request.method() === 'DELETE') {
      calls.push({
        path,
        key: request.headers()['idempotency-key'],
        etag: request.headers()['if-match'],
        body: request.postDataJSON(),
      })
      deleted = true
      if (calls.filter((call) => call.path === path).length === 1) {
        status = 503
        data = { code: 'UNAVAILABLE', message: '删除响应丢失' }
      } else
        data = {
          requestId: taskId,
          resourceId: kbId,
          taskId,
          statusUrl: `/api/v1/tasks/${taskId}`,
          resourceUrl: `/api/v1/knowledge-bases/${kbId}`,
          affectedCitationCount: 3,
        }
    } else if (path === `/tasks/${taskId}`) {
      taskReads++
      data = {
        id: taskId,
        workspaceId: null,
        deckId: null,
        capability: 'knowledge.cleanup',
        state: 'succeeded',
        revision: 2,
        planVersion: 1,
        attemptNumber: 1,
        progress: {
          phase: 'succeeded',
          completedUnits: 1,
          totalUnits: 1,
          message: '清理完成',
          pageProgress: null,
        },
        waitReason: null,
        checkpoint: null,
        allowedActions: [],
        resultResourceUrl: null,
        eventCursor: 'task',
        error: null,
        createdAt: now,
        updatedAt: now,
        controlEpoch: 0,
        runtimeEpoch: 0,
        handlerVersion: 'knowledge-cleanup-v1',
        inputSchemaVersion: 1,
        waitEpisode: null,
        stepsUrl: `/api/v1/tasks/${taskId}/steps`,
        scope: 'personal',
        result: null,
        controlReceipts: [],
        ownerId: owner,
      }
    } else if (path === '/auth/logout') data = { localSessionRevoked: true, endSessionUrl: null }
    else data = list([])
    if (path === `/knowledge-bases/${kbId}/documents`)
      expect(publicValidator.check('SourceList', data)).toEqual([])
    await route.fulfill(
      protocolResponse({ status, json: data, ...(etag ? { headers: { etag } } : {}) })
    )
  })
  await page.goto('/')
  await navigate(page, '我的知识库')
  return { calls, docs, taskReads: () => taskReads }
}

test('资料批量未知刷新原键恢复、逐项结果与失败选择保留；三档桌面可见', async ({ page }, info) => {
  const f = await fixture(page)
  await page.getByRole('button', { name: '查看资料', exact: true }).click()
  for (const doc of f.docs)
    await page.getByRole('checkbox', { name: `选择资料：${doc.title}` }).check()
  await page.getByRole('button', { name: '执行批量操作', exact: true }).click()
  await expect(page.getByText('批量响应丢失', { exact: true })).toBeVisible()
  await page.reload()
  await navigate(page, '我的知识库')
  await page.getByRole('button', { name: '查看资料', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对批量原请求' })).toBeVisible()
  expect(f.calls).toHaveLength(1)
  await page.getByRole('button', { name: '核对批量原请求' }).click()
  await expect(page.getByLabel('批量逐项结果')).toContainText('PRECONDITION_FAILED')
  expect(f.calls[1]).toEqual(f.calls[0])
  await expect(
    page.getByRole('checkbox', { name: `选择资料：${f.docs[0]!.title}` })
  ).not.toBeChecked()
  await expect(page.getByRole('checkbox', { name: `选择资料：${f.docs[1]!.title}` })).toBeChecked()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`source-batch-${width}.png`), fullPage: true })
  }
})

test('知识库删除明确确认、未知刷新核对原ETag、受理与实际清理完成分开', async ({ page }, info) => {
  const f = await fixture(page)
  await page.getByRole('button', { name: '删除知识库', exact: true }).click()
  await expect(page.getByRole('button', { name: '确认删除知识库' })).toBeDisabled()
  await page.getByRole('checkbox', { name: /我确认删除此知识库/ }).check()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.screenshot({
      path: info.outputPath(`knowledge-delete-${width}.png`),
      fullPage: true,
    })
  }
  await page.getByRole('button', { name: '确认删除知识库' }).click()
  await expect(page.getByRole('alert')).toContainText('删除响应丢失')
  await page.reload()
  await navigate(page, '我的知识库')
  const pending = page.getByLabel('待核对知识库删除请求')
  await pending.getByRole('button', { name: '核对原知识库删除' }).click()
  expect(f.calls).toHaveLength(1)
  await page.getByRole('button', { name: '核对删除原请求' }).click()
  await expect(page.getByRole('dialog')).toContainText('清理任务已受理')
  expect(f.calls[1]).toEqual(f.calls[0])
  expect(f.taskReads()).toBe(0)
  await page.getByRole('button', { name: '核对知识库清理任务' }).click()
  await expect(page.getByRole('dialog')).toContainText('清理已完成')
  expect(f.taskReads()).toBe(1)
  expect(f.calls).toHaveLength(2)
})

test('知识库只读不开放删除和批量；退出只清理当前账号原请求', async ({ page }) => {
  await fixture(page, true)
  await expect(page.getByRole('button', { name: '删除知识库', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '查看资料', exact: true }).click()
  await expect(page.getByLabel('批量资料操作')).toHaveCount(0)
  await page.evaluate(
    ({ owner, kbId }) => {
      sessionStorage.setItem(
        `aippt:0.5.1:document-rules.v1:00000000-0000-4000-8000-000000000099:aippt:knowledge-command:${owner}:${kbId}:batch`,
        '{}'
      )
      sessionStorage.setItem(
        'aippt:0.5.1:document-rules.v1:00000000-0000-4000-8000-000000000099:aippt:knowledge-command:other:kb:batch',
        'other'
      )
    },
    { owner, kbId }
  )
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
  await page.waitForTimeout(200)
  await expect
    .poll(() =>
      page.evaluate(() =>
        sessionStorage.getItem(
          'aippt:0.5.1:document-rules.v1:00000000-0000-4000-8000-000000000099:aippt:knowledge-command:other:kb:batch'
        )
      )
    )
    .toBe('other')
  expect(
    await page.evaluate(
      ({ owner, kbId }) =>
        sessionStorage.getItem(
          `aippt:0.5.1:document-rules.v1:00000000-0000-4000-8000-000000000099:aippt:knowledge-command:${owner}:${kbId}:batch`
        ),
      { owner, kbId }
    )
  ).toBeNull()
})
