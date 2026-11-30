import { fixtureRecoveryKey, protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { navigate } from './navigation'
const owner = '10000000-0000-4000-8000-000000000001',
  deckId = '10000000-0000-4000-8000-000000000002',
  versionId = '10000000-0000-4000-8000-000000000003',
  taskId = '10000000-0000-4000-8000-000000000004',
  copyId = '10000000-0000-4000-8000-000000000005',
  now = '2026-10-15T00:00:00Z'
async function fixture(
  page: Page,
  options: {
    unknown?: 'copy' | 'trash' | 'restore' | 'purge'
    invalid?: boolean
    unknownStatus?: number
    initialTrashed?: boolean
    noVersion?: boolean
    denied?: boolean
    waiting?: boolean
    conflict?: boolean
    preserveReceipts?: boolean
  } = {}
) {
  let deck = {
    id: deckId,
    ownerId: owner,
    workspaceId: null,
    title: '经营汇报',
    revision: 3,
    status: options.initialTrashed ? 'trashed' : 'draft',
    currentVersionId: options.noVersion ? null : versionId,
    templateVersionId: null,
    favorite: false,
    updatedAt: now,
    trashedAt: options.initialTrashed ? now : null,
    purgeAfter: options.initialTrashed ? '2026-11-14T00:00:00Z' : null,
  }
  const calls: { action: string; key: string; etag: string | undefined; body: unknown }[] = []
  const receipts = new Map<string, { status: number; data: unknown }>()
  let deleted = false
  let copied = false,
    taskState = options.waiting ? 'waiting' : 'succeeded',
    taskAction = 'copy'
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: now,
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname.replace('/api/v1', '')
    let status = 200,
      data: unknown
    if (path === '/me')
      data = {
        user: { id: owner, displayName: '文稿用户' },
        csrfToken: 'test-csrf',
        personalActions: options.denied
          ? ['deck.read']
          : ['deck.read', 'deck.copy', 'deck.delete', 'deck.manage', 'task.read'],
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
    else if (path === '/auth/logout') data = { localSessionRevoked: true, endSessionUrl: null }
    else if (path === '/decks') {
      const items = [
        deck,
        ...(copied
          ? [
              {
                ...deck,
                id: copyId,
                title: '指定版本副本',
                status: 'draft',
                trashedAt: null,
                purgeAfter: null,
              },
            ]
          : []),
      ]
      const filter = url.searchParams.get('status')
      data = list(
        items.filter(
          (item) => !deleted && (filter ? item.status === filter : item.status !== 'trashed')
        )
      )
    } else if (path === `/decks/${deckId}` && request.method() === 'GET') {
      status = deleted ? 404 : 200
      data = deleted ? { code: 'NOT_FOUND', message: '文稿已删除' } : deck
    } else if (
      [
        `/decks/${deckId}/copies`,
        `/decks/${deckId}/trash`,
        `/decks/${deckId}/restore`,
        `/decks/${deckId}`,
      ].includes(path)
    ) {
      const action = path.endsWith('/copies')
        ? 'copy'
        : path.endsWith('/trash')
          ? 'trash'
          : path.endsWith('/restore')
            ? 'restore'
            : 'purge'
      calls.push({
        action,
        key: request.headers()['idempotency-key'],
        etag: request.headers()['if-match'],
        body: request.postDataJSON(),
      })
      const requestKey = `${action}:${request.headers()['idempotency-key']}`
      if (options.preserveReceipts && receipts.has(requestKey)) {
        const receipt = receipts.get(requestKey)!
        return route.fulfill(protocolResponse({ status: receipt.status, json: receipt.data }))
      }
      const first = calls.filter((call) => call.action === action).length === 1
      taskAction = action
      if (action === 'copy') copied = true
      if (action === 'purge') deleted = true
      if (action === 'trash')
        deck = {
          ...deck,
          status: options.waiting ? 'needs_attention' : 'trashed',
          trashedAt: options.waiting ? null : now,
          purgeAfter: '2026-11-14T00:00:00Z',
          revision: deck.revision + 1,
        }
      if (action === 'restore')
        deck = {
          ...deck,
          status: 'draft',
          trashedAt: null,
          purgeAfter: null,
          revision: deck.revision + 1,
        }
      status = action === 'restore' ? 200 : 202
      data =
        action === 'restore'
          ? deck
          : {
              requestId: taskId,
              resourceId: action === 'copy' ? copyId : deckId,
              taskId,
              statusUrl: `/api/v1/tasks/${taskId}`,
              resourceUrl: `/api/v1/decks/${action === 'copy' ? copyId : deckId}`,
            }
      if (options.preserveReceipts) receipts.set(requestKey, { status, data })
      if (options.unknown === action && first) {
        status = options.invalid ? 202 : (options.unknownStatus ?? 503)
        data = options.invalid
          ? { accepted: true }
          : { code: 'UNAVAILABLE', message: '原请求响应丢失' }
      }
      if (options.conflict && first) {
        status = 412
        data = { code: 'REVISION_CONFLICT', message: '另一窗口已修改文稿' }
      }
    } else if (path === `/tasks/${taskId}`)
      data = {
        id: taskId,
        workspaceId: null,
        deckId: taskAction === 'copy' ? deckId : null,
        capability: `deck.${taskAction}`,
        state: taskState,
        revision: 1,
        planVersion: 1,
        attemptNumber: 1,
        progress: {
          phase: taskState,
          completedUnits: 0,
          totalUnits: 1,
          message: '文稿后台处理',
          pageProgress: null,
        },
        waitReason: null,
        checkpoint: null,
        allowedActions: [],
        resultResourceUrl: null,
        eventCursor: 'test-task',
        error: null,
        createdAt: now,
        updatedAt: now,
        controlEpoch: 0,
        runtimeEpoch: 0,
        handlerVersion: `deck-${taskAction}-v1`,
        inputSchemaVersion: 1,
        waitEpisode: null,
        stepsUrl: `/api/v1/tasks/${taskId}/steps`,
        scope: 'personal',
        result: null,
        controlReceipts: [],
        ownerId: owner,
      }
    else {
      status = 404
      data = { code: 'NOT_FOUND', message: '无夹具' }
    }
    await route.fulfill(protocolResponse({ status, json: data }))
  })
  await page.goto('/')
  await navigate(page, '我的演示文稿')
  return {
    calls,
    updateDeck: (patch: Partial<typeof deck>) => {
      deck = { ...deck, ...patch }
    },
    finish: () => {
      taskState = 'succeeded'
      if (taskAction === 'trash') deck = { ...deck, status: 'trashed', trashedAt: now }
    },
  }
}
async function action(page: Page, name: string) {
  const card = page.locator('.deck-card').first()
  if (name === '恢复') await card.getByRole('button', { name, exact: true }).click()
  else {
    await card.locator('.row-menu-trigger').click()
    await page.getByRole('menuitem', { name, exact: true }).click()
  }
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: /复制|移入回收站|恢复|永久删除/ })).toBeFocused()
  return dialog
}
for (const mode of ['invalid', 503, 408, 429] as const)
  test(`复制${mode}回执刷新后复用原版本和原键`, async ({ page }) => {
    const f = await fixture(page, {
      unknown: 'copy',
      invalid: mode === 'invalid',
      unknownStatus: typeof mode === 'number' ? mode : undefined,
    })
    let dialog = await action(page, '复制')
    await dialog.getByLabel('副本名称').fill('指定版本副本')
    await dialog.getByRole('button', { name: '确认复制', exact: true }).click()
    await expect(dialog.getByRole('button', { name: '核对原请求' })).toBeEnabled()
    await expect(dialog.getByLabel('副本名称')).toBeDisabled()
    await page.reload()
    await navigate(page, '我的演示文稿')
    dialog = await action(page, '复制')
    await dialog.getByRole('button', { name: '核对原请求' }).click()
    await expect(page.getByText('副本已创建，可在文稿列表中打开。', { exact: true })).toBeVisible()
    expect(f.calls).toHaveLength(2)
    expect(f.calls[1]).toEqual(f.calls[0])
    expect(f.calls[0].body).toEqual({ title: '指定版本副本', sourceVersionId: versionId })
  })
test('回收等待安全终结，核对状态不重复发命令，恢复保留原修订身份', async ({ page }) => {
  const f = await fixture(page, { waiting: true })
  let dialog = await action(page, '移入回收站')
  await dialog.getByLabel('运行中任务处置').selectOption('cancel_and_wait')
  await dialog.getByRole('button', { name: '确认移入回收站' }).click()
  await expect(dialog.getByText(/正在等待旧任务安全终结/)).toBeVisible()
  expect(f.calls).toHaveLength(1)
  f.finish()
  await dialog.getByRole('button', { name: '核对处理状态' }).click()
  await expect(page.getByText('文稿已移入回收站。', { exact: true })).toBeVisible()
  await page.getByRole('tab', { name: '回收站', exact: true }).click()
  await expect(page.getByText(/预计清理/)).toBeVisible()
  dialog = await action(page, '恢复')
  await dialog.getByRole('button', { name: '确认恢复', exact: true }).click()
  await expect(page.getByText('文稿已恢复，旧任务保持终结。', { exact: true })).toBeVisible()
  expect(f.calls).toHaveLength(2)
  expect(f.calls.map((call) => call.etag)).toEqual(['"3"', '"4"'])
  expect(f.calls[0].body).toEqual({ runningTaskPolicy: 'cancel_and_wait' })
})
test('恢复响应丢失后，状态变化仍保留原请求核对入口', async ({ page }) => {
  const f = await fixture(page, { unknown: 'restore', initialTrashed: true })
  await page.getByRole('tab', { name: '回收站', exact: true }).click()
  let dialog = await action(page, '恢复')
  await dialog.getByRole('button', { name: '确认恢复', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '核对原请求' })).toBeEnabled()
  await page.reload()
  await navigate(page, '我的演示文稿')
  // 筛选会在刷新后恢复；未知恢复已改变服务器状态，先查看全部文稿再核对原请求。
  await page.getByRole('tab', { name: '全部', exact: true }).click()
  dialog = await action(page, '核对恢复')
  await dialog.getByRole('button', { name: '核对原请求' }).click()
  await expect(page.getByText('文稿已恢复，旧任务保持终结。', { exact: true })).toBeVisible()
  expect(f.calls[1]).toEqual(f.calls[0])
})

test('旧恢复回执重放后明确当前已重新回收，不能宣称当前恢复', async ({ page }) => {
  const f = await fixture(page, {
    initialTrashed: true,
    unknown: 'restore',
    preserveReceipts: true,
  })
  await page.getByRole('tab', { name: '回收站', exact: true }).click()
  const dialog = await action(page, '恢复')
  await dialog.getByRole('button', { name: '确认恢复', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '核对原请求' })).toBeEnabled()
  f.updateDeck({ status: 'trashed', revision: 6, trashedAt: now })
  await dialog.getByRole('button', { name: '核对原请求' }).click()
  await expect(
    page.getByText('原恢复请求已完成；文稿随后已重新移入回收站。', { exact: true })
  ).toBeVisible()
  await expect(page.getByText('文稿已恢复，旧任务保持终结。', { exact: true })).toBeHidden()
  expect(f.calls).toHaveLength(2)
  expect(f.calls[1]).toEqual(f.calls[0])
})

test('旧回收任务已成功但文稿后来恢复，核对按当前状态展示', async ({ page }) => {
  const f = await fixture(page, { unknown: 'trash', preserveReceipts: true })
  const dialog = await action(page, '移入回收站')
  await dialog.getByRole('button', { name: '确认移入回收站', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '核对原请求' })).toBeEnabled()
  f.updateDeck({ status: 'draft', revision: 6, trashedAt: null })
  await dialog.getByRole('button', { name: '核对原请求' }).click()
  await expect(page.getByText('原回收任务已完成；文稿随后已恢复。', { exact: true })).toBeVisible()
  await expect(page.getByText('文稿已移入回收站。', { exact: true })).toBeHidden()
  expect(f.calls).toHaveLength(2)
  expect(f.calls[1]).toEqual(f.calls[0])
})

for (const failureStatus of [403, 404, 503])
  test(`恢复成功后读取当前状态${failureStatus}仍保留原请求，不误报当前成功`, async ({ page }) => {
    const f = await fixture(page, { initialTrashed: true, preserveReceipts: true })
    await page.getByRole('tab', { name: '回收站', exact: true }).click()
    const dialog = await action(page, '恢复')
    // 等抽屉完成初次读取，再让“核对当前状态”这一步失败，避免迟到路由命中初始读取。
    await expect(dialog.getByRole('button', { name: '确认恢复', exact: true })).toBeEnabled()
    await page.route(
      `**/api/v1/decks/${deckId}`,
      (route) =>
        route.fulfill(
          protocolResponse({
            status: failureStatus,
            json: {
              code: 'CURRENT_STATE_UNAVAILABLE',
              message: '当前状态读取失败，请核对原请求。',
            },
          })
        ),
      { times: 1 }
    )
    await dialog.getByRole('button', { name: '确认恢复', exact: true }).click()
    await expect(dialog.getByRole('alert')).toContainText('当前状态读取失败')
    await expect(dialog.getByRole('button', { name: '核对原请求' })).toBeEnabled()
    await expect(page.getByText('文稿已恢复，旧任务保持终结。', { exact: true })).toBeHidden()
    await dialog.getByRole('button', { name: '核对原请求' }).click()
    await expect(page.getByText('文稿已恢复，旧任务保持终结。', { exact: true })).toBeVisible()
    expect(f.calls).toHaveLength(2)
    expect(f.calls[1]).toEqual(f.calls[0])
  })

test('成功回收后当前状态读取失败，仅重读原任务和文稿，不重发回收', async ({ page }) => {
  const f = await fixture(page, { preserveReceipts: true })
  const dialog = await action(page, '移入回收站')
  await page.route(
    `**/api/v1/decks/${deckId}`,
    (route) =>
      route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'CURRENT_STATE_UNAVAILABLE', message: '当前状态读取失败，请稍后核对。' },
        })
      ),
    { times: 1 }
  )
  await dialog.getByRole('button', { name: '确认移入回收站', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '核对处理状态' })).toBeEnabled()
  await expect(dialog.getByRole('alert')).toContainText('当前状态读取失败')
  expect(f.calls).toHaveLength(1)
  await dialog.getByRole('button', { name: '核对处理状态' }).click()
  await expect(page.getByText('文稿已移入回收站。', { exact: true })).toBeVisible()
  expect(f.calls).toHaveLength(1)
})

test('回收响应丢失后可在回收站核对原请求，不重复创建回收任务', async ({ page }) => {
  const f = await fixture(page, { unknown: 'trash' })
  let dialog = await action(page, '移入回收站')
  await dialog.getByRole('button', { name: '确认移入回收站' }).click()
  await expect(dialog.getByRole('button', { name: '核对原请求' })).toBeEnabled()
  await page.reload()
  await navigate(page, '我的演示文稿')
  await page.getByRole('tab', { name: '回收站', exact: true }).click()
  dialog = await action(page, '核对移入回收站')
  await dialog.getByRole('button', { name: '核对原请求' }).click()
  await expect(page.getByText('文稿已移入回收站。', { exact: true })).toBeVisible()
  expect(f.calls[1]).toEqual(f.calls[0])
})

test('退出仅清理当前账号的生命周期原请求', async ({ page }) => {
  await fixture(page)
  const ownKey = fixtureRecoveryKey(`aippt:deck-lifecycle:${owner}:${deckId}:copy`),
    otherKey = fixtureRecoveryKey(`aippt:deck-lifecycle:other:${deckId}:copy`)
  await page.evaluate(
    ({ ownKey, otherKey }) => {
      sessionStorage.setItem(ownKey, 'private request')
      sessionStorage.setItem(otherKey, 'other account')
    },
    { ownKey, otherKey }
  )
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
  await expect(page.getByRole('button', { name: '使用组织账号登录', exact: true })).toBeVisible()
  const stored = await page.evaluate(
    ({ ownKey, otherKey }) => [sessionStorage.getItem(ownKey), sessionStorage.getItem(otherKey)],
    { ownKey, otherKey }
  )
  expect(stored).toEqual([null, 'other account'])
})
test('没有保存版本时禁止复制，只读无专用权限时不发送生命周期命令', async ({ page }) => {
  let f = await fixture(page, { noVersion: true })
  const dialog = await action(page, '复制')
  await expect(dialog.getByText('此文稿还没有保存版本，请先在编辑器中保存。')).toBeVisible()
  await expect(dialog.getByRole('button', { name: '确认复制', exact: true })).toBeDisabled()
  expect(f.calls).toHaveLength(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('.deck-card .row-menu-trigger')).toBeFocused()
  await page.unroute('**/api/v1/**')
  f = await fixture(page, { denied: true })
  await page.locator('.deck-card .row-menu-trigger').click()
  for (const name of ['复制', '移入回收站'])
    await expect(page.getByRole('menuitem', { name, exact: true })).toBeDisabled()
  expect(f.calls).toHaveLength(0)
})
test('生命周期弹窗三档桌面可见，键盘焦点和预计清理时间可用', async ({ page }, info) => {
  await fixture(page)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    for (const name of ['复制', '移入回收站']) {
      const dialog = await action(page, name)
      await expect(dialog.getByRole('button', { name: '确认' + name, exact: true })).toBeEnabled()
      await page.screenshot({
        path: info.outputPath(`deck-${name === '复制' ? 'copy' : 'trash'}-${width}.png`),
        fullPage: true,
      })
      const rect = await dialog.boundingBox()
      expect(rect!.x).toBeGreaterThanOrEqual(0)
      expect(rect!.x + rect!.width).toBeLessThanOrEqual(width)
      await page.keyboard.press('Escape')
      await expect(page.locator('.deck-card .row-menu-trigger')).toBeFocused()
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})

test('永久删除完整标题确认，响应丢失刷新后仍可原修订核对', async ({ page }) => {
  const f = await fixture(page, { initialTrashed: true, unknown: 'purge' })
  await page.getByRole('tab', { name: '回收站', exact: true }).click()
  let dialog = await action(page, '永久删除')
  const submit = dialog.getByRole('button', { name: '确认永久删除', exact: true })
  await expect(submit).toBeDisabled()
  await dialog.getByLabel('输入当前完整标题以确认永久删除').fill('经营汇报')
  await expect(submit).toBeEnabled()
  await submit.click()
  await expect(dialog.getByRole('button', { name: '核对原请求' })).toBeEnabled()
  await page.reload()
  await navigate(page, '我的演示文稿')
  await page.getByRole('tab', { name: '回收站', exact: true }).click()
  await page.getByRole('button', { name: '核对永久删除', exact: true }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '核对原请求' }).click()
  await expect(page.getByText('文稿已永久删除。', { exact: true })).toBeVisible()
  expect(f.calls).toHaveLength(2)
  expect(f.calls[1]).toEqual(f.calls[0])
  expect(f.calls[0].body).toEqual({ confirmTitle: '经营汇报' })
  expect(f.calls[0].etag).toBe('"3"')
})
