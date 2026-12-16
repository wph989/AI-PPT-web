import { protocolResponse, unloadFixturePage } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import type { Accepted, QualityCheck } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { navigate, openConversation } from './navigation'

test.afterEach(unloadFixturePage)

const actions = ['deck.read', 'authoring.read', 'quality.run', 'quality.read']
const dialogFor = (page: Page) => page.getByRole('dialog', { name: '检查已保存版本', exact: true })
async function setActions(page: Page, next: string[]) {
  // 模拟会话重新核对后的权限；接口拒绝另外覆盖，避免把本地状态当作后端授权证明。
  await page.evaluate(async (value) => {
    const path = '/src/modules/identity/session.ts'
    const { useSession } = await import(path)
    useSession().me.personalActions = value
  }, next)
}
async function fixture(page: Page) {
  const { workspace } = draftFixture()
  workspace.deck.currentVersionId = draftIds.task
  const accepted: Accepted = {
    requestId: draftIds.task,
    resourceId: draftIds.task,
    taskId: draftIds.task,
    statusUrl: `/api/v1/tasks/${draftIds.task}`,
    resourceUrl: `/api/v1/quality-checks/${draftIds.task}`,
  }
  const result: QualityCheck = {
    id: draftIds.task,
    taskId: draftIds.task,
    deckVersionId: draftIds.task,
    status: 'completed',
    stale: false,
    findingCount: 1,
    blockingCount: 0,
    contentRevision: workspace.documentModel.contentRevision,
    sourcePolicyVersion: workspace.sourcePolicy.revision,
    checkerVersion: 'quality-check-v1',
    target: { scope: 'deck' },
    completedChecks: ['consistency'],
    failedChecks: [],
    error: null,
    findings: [
      {
        id: draftIds.shape,
        revision: 1,
        kind: 'consistency',
        inputVersionId: draftIds.task,
        detectorVersion: 'quality-check-v1',
        evidenceCitationIds: [],
        suggestion: '核对原文',
        severity: 'warning',
        target: { scope: 'deck' },
        message: '撤权后须清除的私有问题详情',
        basis: { contentRevision: workspace.documentModel.contentRevision, elementRevisions: [] },
        sourcePolicyVersion: workspace.sourcePolicy.revision,
        claimKind: 'semantic_suggestion',
      },
    ],
  }
  expect(publicValidator.check('QualityCheck', result)).toEqual([])
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: draftNow,
  })
  let status = 200,
    createStatus = 202,
    creates = 0,
    reads = 0,
    historyReads = 0
  let gate = Promise.resolve(),
    release = () => {}
  let historyGate = Promise.resolve(),
    releaseHistory = () => {}
  let createGate = Promise.resolve(),
    releaseCreate = () => {}
  const keys: string[] = []
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === `/decks/${draftIds.deck}/quality-checks` && route.request().method() === 'POST') {
      creates++
      keys.push(route.request().headers()['idempotency-key'])
      await createGate
      return route.fulfill(
        protocolResponse({
          status: createStatus,
          json: createStatus === 202 ? accepted : { message: '检查受理待核对' },
        })
      )
    }
    if (path === `/decks/${draftIds.deck}/quality-checks`) {
      historyReads++
      await historyGate
      return route.fulfill(protocolResponse({ json: list([result]) }))
    }
    if (path === `/quality-checks/${draftIds.task}`) {
      reads++
      const replyStatus = status
      await gate
      return route.fulfill(
        protocolResponse({
          status: replyStatus,
          json: replyStatus === 200 ? result : { message: `结果读取失败 ${replyStatus}` },
        })
      )
    }
    if (path.endsWith('/events'))
      return route.fulfill(
        protocolResponse({ contentType: 'text/event-stream', body: ': fixture\n\n' })
      )
    const data =
      path === '/me'
        ? {
            user: { id: draftIds.deck, displayName: '内容检查用户' },
            csrfToken: 'test',
            platformActions: [],
            personalActions: actions,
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
            ? list([workspace.deck])
            : path.endsWith('/workspace')
              ? workspace
              : path.endsWith('/messages') || path.endsWith('/proposals')
                ? list([])
                : null
    return route.fulfill(
      protocolResponse({ status: data ? 200 : 404, json: data ?? { message: '无夹具' } })
    )
  })
  await page.goto('/')
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('button', { name: '内容检查', exact: true }).click()
  await dialogFor(page).getByRole('button', { name: '开始检查', exact: true }).click()
  await expect(
    dialogFor(page).getByText(result.findings![0].message, { exact: true })
  ).toBeVisible()
  return {
    setStatus: (value: number) => (status = value),
    setCreateStatus: (value: number) => (createStatus = value),
    creates: () => creates,
    reads: () => reads,
    hold: () => {
      gate = new Promise<void>((resolve) => (release = resolve))
    },
    release: () => release(),
    historyReads: () => historyReads,
    holdHistory: () => {
      historyGate = new Promise<void>((resolve) => (releaseHistory = resolve))
    },
    releaseHistory: () => releaseHistory(),
    holdCreate: () => {
      createGate = new Promise<void>((resolve) => (releaseCreate = resolve))
    },
    releaseCreate: () => releaseCreate(),
    keys,
  }
}

for (const status of [401, 403, 404])
  test(`检查结果读取 ${status} 清除旧问题，恢复后只读取原检查`, async ({ page }) => {
    const f = await fixture(page)
    const dialog = dialogFor(page)
    f.setStatus(status)
    await dialog.getByRole('button', { name: '刷新结果', exact: true }).click()
    await expect(dialog.getByRole('alert')).toBeVisible()
    await expect(dialog.locator('.finding-list')).toHaveCount(0)
    await expect(dialog.locator('.result-summary')).toHaveCount(0)
    f.setStatus(200)
    await dialog.getByRole('button', { name: '刷新结果', exact: true }).click()
    await expect(dialog.locator('.finding-list li')).toHaveCount(1)
    expect(f.creates()).toBe(1)
    expect(f.reads()).toBe(3)
  })

test('临时读取失败保留原结果，刷新仍不重复创建任务', async ({ page }) => {
  const f = await fixture(page)
  const dialog = dialogFor(page)
  f.setStatus(503)
  await dialog.getByRole('button', { name: '刷新结果', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('503')
  await expect(dialog.locator('.finding-list li')).toHaveCount(1)
  f.setStatus(200)
  await dialog.getByRole('button', { name: '刷新结果', exact: true }).click()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  expect(f.creates()).toBe(1)
})

test('只撤回发起权限仍可刷新已有检查', async ({ page }) => {
  const f = await fixture(page)
  await setActions(
    page,
    actions.filter((action) => action !== 'quality.run')
  )
  const dialog = dialogFor(page)
  await expect(dialog.locator('.finding-list li')).toHaveCount(1)
  await dialog.getByRole('button', { name: '刷新结果', exact: true }).click()
  await expect.poll(f.reads).toBe(2)
  expect(f.creates()).toBe(1)
})

test('撤回读取权限清屏，恢复权限后旧响应不能恢复详情', async ({ page }) => {
  const f = await fixture(page)
  const dialog = dialogFor(page)
  f.hold()
  await dialog.getByRole('button', { name: '刷新结果', exact: true }).click()
  await expect.poll(f.reads).toBe(2)
  try {
    await setActions(
      page,
      actions.filter((action) => action !== 'quality.read')
    )
    await expect(dialog.locator('.finding-list')).toHaveCount(0)
    await expect(dialog.locator('.result-summary')).toHaveCount(0)
    await setActions(page, actions)
    const late = page.waitForResponse(`**/api/v1/quality-checks/${draftIds.task}`)
    f.release()
    await late
    await expect(dialog.locator('.finding-list')).toHaveCount(0)
    await dialog.getByRole('button', { name: '刷新结果', exact: true }).click()
    await expect(dialog.locator('.finding-list li')).toHaveCount(1)
    expect(f.creates()).toBe(1)
  } finally {
    f.release()
  }
})

test('受理响应迟到期间撤权，恢复后仍用原键核对未知请求', async ({ page }) => {
  const f = await fixture(page)
  await dialogFor(page).getByRole('button', { name: '关闭', exact: true }).click()
  await page.getByRole('button', { name: '内容检查', exact: true }).click()
  const dialog = dialogFor(page)
  f.holdCreate()
  await dialog.getByRole('button', { name: '开始检查', exact: true }).click()
  await expect.poll(f.creates).toBe(2)
  try {
    await setActions(
      page,
      actions.filter((action) => action !== 'quality.read')
    )
    await expect(dialog.getByRole('button', { name: '核对原检查请求', exact: true })).toBeDisabled()
    await setActions(page, actions)
    const late = page.waitForResponse(`**/api/v1/decks/${draftIds.deck}/quality-checks`)
    f.releaseCreate()
    await late
    await expect(dialog.locator('.result-summary')).toHaveCount(0)
    expect(f.reads()).toBe(1)
    await dialog.getByRole('button', { name: '核对原检查请求', exact: true }).click()
    await expect(dialog.locator('.finding-list li')).toHaveCount(1)
    expect(f.keys).toHaveLength(3)
    expect(f.keys[1]).toBe(f.keys[2])
    expect(f.keys[1]).not.toBe(f.keys[0])
  } finally {
    f.releaseCreate()
  }
})

test('撤销读取权限会清除质检历史，并丢弃撤权前发出的历史响应', async ({ page }) => {
  const f = await fixture(page)
  const dialog = dialogFor(page)
  await dialog.getByRole('button', { name: '发起新的检查', exact: true }).click()
  await expect(dialog.getByText('检查完成 · 1 项问题')).toBeVisible()
  f.holdHistory()
  await dialog.getByRole('button', { name: '刷新历史', exact: true }).click()
  await expect.poll(f.historyReads).toBe(3)
  try {
    await setActions(
      page,
      actions.filter((action) => action !== 'quality.read')
    )
    await expect(dialog.getByRole('region', { name: '过往内容检查记录' })).toHaveCount(0)
    await setActions(page, actions)
    const late = page.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith('/quality-checks')
    )
    f.releaseHistory()
    await late
    await expect(dialog.getByText('检查完成 · 1 项问题')).toHaveCount(0)
  } finally {
    f.releaseHistory()
  }
})

test('检查受理待核对时无法进入历史，继续核对沿用原键', async ({ page }) => {
  const f = await fixture(page)
  const dialog = dialogFor(page)
  await dialog.getByRole('button', { name: '发起新的检查', exact: true }).click()
  const history = dialog.getByRole('button', { name: '查看结果', exact: true })
  await expect(history).toBeEnabled()
  f.setCreateStatus(503)
  await dialog.getByRole('button', { name: '开始检查', exact: true }).click()
  const retry = dialog.getByRole('button', { name: '核对原检查请求', exact: true })
  await expect(retry).toBeEnabled()
  await expect(history).toBeDisabled()
  f.setCreateStatus(202)
  await retry.click()
  await expect(dialog.locator('.finding-list li')).toHaveCount(1)
  expect(f.keys[2]).toBe(f.keys[1])
})
