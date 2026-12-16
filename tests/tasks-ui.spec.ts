import { fixtureRecoveryKey, protocolResponse, unloadFixturePage } from './protocol-fixture'
import { expect, test, type Page, type Route, type TestInfo } from '@playwright/test'
import { draftFixture, draftNow } from './page-draft-fixture'
import { navigate } from './navigation'
import { checkDesktopDialog } from './desktop-dialog'

test.afterEach(unloadFixturePage)

const list = (items: unknown[], nextCursor: string | null = null) => ({
  items,
  nextCursor,
  totalCount: null,
  snapshotAt: draftNow,
})
async function fixture(page: Page, handle: (route: Route, path: string) => Promise<boolean>) {
  const task = draftFixture().task
  Object.assign(task, {
    capability: 'quality.check',
    state: 'running',
    revision: 1,
    allowedActions: ['pause', 'cancel'],
    controlReceipts: [],
  })
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (await handle(route, path)) return
    if (path.endsWith('/events'))
      return route.fulfill(protocolResponse({ contentType: 'text/event-stream', body: '' }))
    const body =
      path === '/me'
        ? {
            user: { id: task.ownerId, displayName: '任务核验员' },
            csrfToken: 'tasks-ui-csrf',
            personalActions: ['task.read', 'task.control'],
            platformActions: [],
            session: {
              createdAt: draftNow,
              idleExpiresAt: draftNow,
              absoluteExpiresAt: draftNow,
              authorizationRevision: 1,
              identityCheckedAt: draftNow,
            },
          }
        : path === '/tasks'
          ? list([task])
          : path === `/tasks/${task.id}`
            ? task
            : list([])
    return route.fulfill(protocolResponse({ json: body }))
  })
  return task
}
async function screenshot(page: Page, info: TestInfo, name: string) {
  for (const [width, height] of [
    [1440, 800],
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`${name}-${width}x${height}.png`),
      fullPage: true,
    })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
}

test('任务列表和状态标签随界面语言切换', async ({ page }, info) => {
  await fixture(page, async () => false)
  await page.goto('/')
  await navigate(page, '我的任务')
  await page.getByLabel('界面语言').selectOption('en-US')
  await expect(page.getByRole('heading', { name: 'Task list', exact: true })).toBeVisible()
  await expect(page.getByLabel('Search tasks', { exact: true })).toBeVisible()
  await expect(page.getByText('Content check', { exact: true })).toBeVisible()
  await expect(page.getByText('Running', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cards', exact: true })).toBeVisible()
  await page.getByRole('combobox', { name: 'Status', exact: true }).click()
  await expect(page.getByRole('option', { name: 'Paused', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'More filters', exact: true }).click()
  await expect(page.getByLabel('Start date', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Items per page')).toBeVisible()
  await screenshot(page, info, 'tasks-english')
  await page.setViewportSize({ width: 1440, height: 800 })
  const pageSize = page.getByLabel('Items per page')
  await pageSize.scrollIntoViewIfNeeded()
  await expect(pageSize).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('tasks-english-1440x800.png') })
})

test('任务详情、诊断、取消确认和执行记录随界面语言切换', async ({ page }) => {
  await fixture(page, async () => false)
  await page.goto('/')
  await navigate(page, '我的任务')
  await page.getByRole('button', { name: /内容检查.*详情/ }).click()
  await expect(page.getByRole('button', { name: '执行诊断与检查点' })).toBeVisible()
  await page.getByLabel('界面语言').selectOption('en-US')
  await expect(
    page.getByRole('button', { name: 'Execution diagnostics and checkpoints' })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Execution diagnostics and checkpoints' }).click()
  await expect(page.locator('.checkpoint-grid')).toContainText('No checkpoint yet')
  await expect(page.getByRole('heading', { name: 'Execution records', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel task', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Cancel this task?' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Cancel task', exact: true })).toBeFocused()
})

test('任务列表与详情分别占据主区，返回保留筛选和键盘入口', async ({ page }, info) => {
  await fixture(page, async () => false)
  await page.goto('/')
  await navigate(page, '我的任务')
  await expect(page.locator('.task-detail')).toHaveCount(0)
  await page.getByLabel('搜索任务', { exact: true }).fill('内容检查')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  const trigger = page.getByRole('button', { name: /内容检查.*详情/ })
  await trigger.focus()
  await trigger.press('Enter')
  await expect(page.locator('.task-list')).toBeHidden()
  await expect(page.locator('#detail-heading')).toBeFocused()
  await screenshot(page, info, 'task-detail-main')
  await page.getByRole('button', { name: '返回任务列表', exact: true }).click()
  await expect(page.locator('.task-list')).toBeVisible()
  await expect(page.getByLabel('搜索任务', { exact: true })).toHaveValue('内容检查')
  await expect(trigger).toBeFocused()
  await screenshot(page, info, 'task-list-main')
})

for (const mode of ['allowed', 'denied', 'unlinked'] as const)
  test(`任务正文等待提示与${mode}入口一致`, async ({ page }) => {
    const task = await fixture(page, async (route, path) => {
      if (path !== '/me') return false
      await route.fulfill(
        protocolResponse({
          json: {
            user: { id: draftFixture().task.ownerId, displayName: '任务核验员' },
            csrfToken: 'test',
            personalActions: [
              'task.read',
              ...(mode === 'denied' ? [] : ['deck.read', 'authoring.read']),
            ],
            platformActions: [],
            session: {
              createdAt: draftNow,
              idleExpiresAt: draftNow,
              absoluteExpiresAt: draftNow,
              authorizationRevision: 1,
              identityCheckedAt: draftNow,
            },
          },
        })
      )
      return true
    })
    task.state = 'waiting'
    task.waitReason = 'frontend_conversion'
    if (mode === 'unlinked') task.deckId = null
    await page.goto('/')
    await navigate(page, '我的任务')
    const message =
      mode === 'allowed'
        ? '请打开文稿，完成页面转换。'
        : mode === 'denied'
          ? '此任务需要在文稿中继续处理。当前账号缺少文稿或会话读取权限，请联系管理员恢复访问权限。'
          : '任务缺少关联文稿，无法继续处理。请联系管理员核对任务关联。'
    await expect(page.locator('.task-list')).toContainText(message)
    await page.getByRole('button', { name: /内容检查.*详情/ }).click()
    await expect(page.locator('.task-detail')).toContainText(message)
    const open = page.getByRole('button', { name: '打开关联文稿', exact: true })
    if (mode === 'allowed') await expect(open).toBeEnabled()
    else await expect(open).toHaveCount(0)
  })

test('已取消任务的有效检查点不承诺恢复，旧控制回执明确为受理时状态', async ({ page }) => {
  const task = await fixture(page, async () => false)
  Object.assign(task, {
    state: 'cancelled',
    allowedActions: [],
    checkpoint: {
      id: '00000000-0000-4000-8000-000000000093',
      stepKey: 'execute',
      schemaVersion: 1,
      handlerVersion: task.handlerVersion,
      createdAt: draftNow,
      valid: true,
    },
    controlReceipts: [
      {
        id: '00000000-0000-4000-8000-000000000094',
        taskId: task.id,
        action: 'cancel',
        status: 'applying',
        taskState: 'cancelling',
        taskRevision: 1,
        reason: null,
      },
    ],
  })
  await page.goto('/')
  await navigate(page, '我的任务')
  await page.locator('.task-table').getByRole('button', { name: /详情$/ }).click()
  await expect(page.locator('.checkpoint-grid')).not.toContainText('可恢复')
  await expect(page.getByRole('button', { name: '恢复任务', exact: true })).toHaveCount(0)
  await expect(page.locator('.receipt-list')).toContainText('受理时：正在处理')
  await expect(
    page.getByText('控制回执保留请求受理时的状态；当前执行状态以任务详情为准。', { exact: true })
  ).toBeVisible()
})

test('任务分页失败保持页码、条件失败清空旧快照，卡片和取消模态逐档核验', async ({ page }, info) => {
  let pageFailure = true,
    filterFailure = false
  const task = await fixture(page, async (route, path) => {
    if (path !== '/tasks') return false
    const params = new URL(route.request().url()).searchParams
    if ((params.has('cursor') && pageFailure) || (params.has('query') && filterFailure)) {
      await route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'UNAVAILABLE', message: '任务列表暂时不可读' },
        })
      )
    } else
      await route.fulfill(
        protocolResponse({
          json: list(
            [
              {
                ...task,
                id: params.has('cursor') ? '00000000-0000-4000-8000-000000000099' : task.id,
              },
            ],
            params.has('cursor') ? null : 'second'
          ),
        })
      )
    return true
  })
  await page.goto('/')
  await navigate(page, '我的任务')
  await expect(page.locator('.task-table')).toBeVisible()
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('上次成功读取的快照')
  await expect(page.locator('.cursor-pager')).toContainText('第 1 页')
  await expect(page.getByRole('button', { name: '上一页', exact: true })).toBeDisabled()
  pageFailure = false
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(page.locator('.cursor-pager')).toContainText('第 2 页')
  await page.getByRole('button', { name: '上一页', exact: true }).click()
  filterFailure = true
  await page.getByLabel('搜索任务').fill('不存在的任务')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await expect(page.locator('.task-table')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: /暂无任务|没有符合筛选条件的任务/ })).toHaveCount(
    0
  )
  await page.getByRole('button', { name: '清除筛选' }).click()
  await expect(page.getByLabel('搜索任务', { exact: true })).toBeFocused()
  await screenshot(page, info, 'p36-list')
  await page.getByRole('button', { name: '卡片', exact: true }).click()
  await screenshot(page, info, 'p36-cards')
  await page.locator('.task-cards').getByRole('button', { name: '取消', exact: true }).click()
  const cancel = page.getByRole('alertdialog')
  await expect(cancel.getByRole('button', { name: '返回', exact: true })).toBeFocused()
  await checkDesktopDialog(page, cancel, info, 'p36-cancel')
  await page.keyboard.press('Escape')
  await expect(cancel).toHaveCount(0)
  await expect(
    page.locator('.task-detail').getByRole('button', { name: '取消任务', exact: true })
  ).toBeFocused()
  await screenshot(page, info, 'p36-detail')
})

for (const status of [408, 429]) {
  test(`控制 HTTP${status} 与重放422保留原键/原ETag，刷新恢复后确认回执`, async ({
    page,
  }, info) => {
    let writes = 0,
      original: unknown,
      originalKey = '',
      stepFailure = true
    const task = await fixture(page, async (route, path) => {
      if (path.endsWith('/steps')) {
        await route.fulfill(
          protocolResponse(
            stepFailure
              ? { status: 503, json: { code: 'UNAVAILABLE', message: '执行记录暂不可读' } }
              : { json: list([]) }
          )
        )
        return true
      }
      if (!path.endsWith('/controls')) return false
      writes++
      if (writes === 1) {
        original = route.request().postDataJSON()
        originalKey = route.request().headers()['idempotency-key']
      }
      expect(route.request().postDataJSON()).toEqual(original)
      expect(route.request().headers()['idempotency-key']).toBe(originalKey)
      expect(route.request().headers()['if-match']).toBe('"1"')
      if (writes < 3) {
        task.revision = 2
        await route.fulfill(
          protocolResponse({
            status: writes === 1 ? status : 422,
            json: { code: 'UNCONFIRMED', message: '控制结果待核对' },
          })
        )
      } else {
        const command = route.request().postDataJSON()
        const receipt = {
          id: command.commandId,
          taskId: task.id,
          action: command.action,
          status: 'completed',
          taskState: 'paused',
          taskRevision: 3,
          reason: null,
        }
        Object.assign(task, {
          state: 'paused',
          revision: 3,
          allowedActions: ['resume', 'cancel'],
          controlReceipts: [receipt],
        })
        await route.fulfill(protocolResponse({ status: 202, json: receipt }))
      }
      return true
    })
    await page.goto('/')
    await navigate(page, '我的任务')
    await page.getByRole('button', { name: /内容检查.*详情/ }).click()
    await expect(page.locator('.task-detail').getByRole('alert')).toContainText('执行记录暂不可读')
    await expect(page.getByText('当前尚无执行记录。')).toHaveCount(0)
    // 保持故障直到点击重读，避免实时核对先恢复成功并移除重试入口。
    await page.getByRole('button', { name: '重新读取执行记录' }).click()
    await expect(page.locator('.task-detail').getByRole('alert')).toContainText('执行记录暂不可读')
    stepFailure = false
    await page.getByRole('button', { name: '刷新任务详情' }).click()
    await expect(page.getByText('当前尚无执行记录。')).toBeVisible()
    await page.getByRole('button', { name: '暂停任务', exact: true }).click()
    await expect(page.getByRole('button', { name: '核对并重试' })).toBeEnabled()
    await page.getByRole('button', { name: '核对并重试' }).click()
    await expect.poll(() => writes).toBe(2)
    await expect(page.getByRole('button', { name: '核对并重试' })).toBeEnabled()
    await page.reload()
    await navigate(page, '我的任务')
    await page.getByRole('button', { name: `核对任务 ${task.id}`, exact: true }).click()
    await expect(page.getByRole('button', { name: '核对并重试' })).toBeEnabled()
    await page.getByRole('button', { name: '核对并重试' }).click()
    await expect(page.getByRole('button', { name: '恢复任务', exact: true })).toBeVisible()
    await expect(page.locator('.receipt-list')).toContainText('已完成')
    expect(writes).toBe(3)
    if (status === 408) await screenshot(page, info, 'p36-control-receipt')
  })
}

test('任务列表在途撤权后迟到结果不能回填', async ({ page }) => {
  let release: (() => void) | undefined,
    requested = false
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const task = await fixture(page, async (route, path) => {
    if (path !== '/tasks') return false
    requested = true
    await held
    await route.fulfill(protocolResponse({ json: list([task]) }))
    return true
  })
  await page.goto('/')
  await navigate(page, '我的任务')
  await expect.poll(() => requested).toBe(true)
  await page.evaluate(async () => {
    const modulePath = '/src/modules/identity/session.ts'
    const { useSession } = await import(modulePath)
    useSession().me.personalActions = []
  })
  release!()
  await expect(page.getByText('当前没有读取任务的权限。')).toBeVisible()
  await expect(page.locator('.task-table')).toHaveCount(0)
})

test('只读任务展示控制权限说明，保留详情与执行记录入口', async ({ page }, info) => {
  let writes = 0
  await fixture(page, async (route) => {
    if (route.request().method() !== 'GET') writes++
    return false
  })
  await page.goto('/')
  await navigate(page, '我的任务')
  await page.evaluate(async () => {
    const modulePath = '/src/modules/identity/session.ts'
    const { useSession } = await import(modulePath)
    useSession().me.personalActions = ['task.read']
  })
  const explanation = page.getByText('当前账号可查看任务，暂停、恢复、重试或取消需要任务控制权限。')
  await expect(explanation).toBeVisible()
  await expect(
    page.locator('.task-table').getByRole('button', { name: '暂停', exact: true })
  ).toBeDisabled()
  await page.getByRole('button', { name: /内容检查.*详情/ }).click()
  await expect(page.getByRole('heading', { name: '执行记录', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '暂停任务', exact: true })).toBeDisabled()
  await screenshot(page, info, 'p36-readonly')
  expect(writes).toBe(0)
})

test('原控制记录损坏时仍可查看任务，修复记录前禁止新控制', async ({ page }) => {
  let writes = 0
  const task = await fixture(page, async (route, path) => {
    if (!path.endsWith('/controls')) return false
    writes++
    await route.fulfill(
      protocolResponse({ status: 500, json: { code: 'UNEXPECTED', message: '不应发送控制' } })
    )
    return true
  })
  await page.goto('/')
  const storageKey = fixtureRecoveryKey(`aippt:task-control:${task.ownerId}:${task.id}`)
  await page.evaluate((key) => sessionStorage.setItem(key, '{invalid'), storageKey)
  await navigate(page, '我的任务')
  await expect(page.getByRole('alert')).toContainText('原任务控制记录无法读取')
  await expect(
    page.locator('.task-table').getByRole('button', { name: '暂停', exact: true })
  ).toBeDisabled()
  await expect(
    page.locator('.task-table').getByRole('button', { name: '暂停', exact: true })
  ).toHaveAttribute('title', '请先重新读取控制记录')
  await page.getByRole('button', { name: /内容检查.*详情/ }).click()
  await expect(page.getByRole('button', { name: '暂停任务', exact: true })).toBeDisabled()
  expect(writes).toBe(0)
  await page.evaluate((key) => sessionStorage.removeItem(key), storageKey)
  await page.getByRole('button', { name: '重新读取控制记录' }).click()
  await expect(page.getByRole('button', { name: '暂停任务', exact: true })).toBeEnabled()
})

test('撤销再恢复任务权限后，未知控制仍按原命令核对', async ({ page }) => {
  const commands: { body: unknown; key: string | undefined; etag: string | undefined }[] = []
  const task = await fixture(page, async (route, path) => {
    if (!path.endsWith('/controls')) return false
    commands.push({
      body: route.request().postDataJSON(),
      key: route.request().headers()['idempotency-key'],
      etag: route.request().headers()['if-match'],
    })
    if (commands.length === 1) {
      await route.fulfill(protocolResponse({ status: 503, json: { message: '原控制结果未知' } }))
    } else {
      const command = route.request().postDataJSON()
      const receipt = {
        id: command.commandId,
        action: command.action,
        taskId: task.id,
        status: 'completed',
        taskState: 'paused',
        taskRevision: 2,
        reason: null,
      }
      Object.assign(task, {
        state: 'paused',
        revision: 2,
        allowedActions: ['resume'],
        controlReceipts: [receipt],
      })
      await route.fulfill(protocolResponse({ status: 202, json: receipt }))
    }
    return true
  })
  await page.goto('/')
  await navigate(page, '我的任务')
  await page.getByRole('button', { name: /内容检查.*详情/ }).click()
  await page.getByRole('button', { name: '暂停任务', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对并重试' })).toBeEnabled()
  for (const actions of [[], ['task.read', 'task.control']]) {
    await page.evaluate(async (value) => {
      const modulePath = '/src/modules/identity/session.ts'
      const { useSession } = await import(modulePath)
      useSession().me.personalActions = value
    }, actions)
  }
  await expect(page.getByRole('button', { name: `核对任务 ${task.id}`, exact: true })).toBeVisible()
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await page.getByRole('button', { name: /内容检查.*详情/ }).click()
  await expect(page.getByRole('button', { name: '核对并重试' })).toBeEnabled()
  expect(commands).toHaveLength(1)
  await page.getByRole('button', { name: '核对并重试' }).click()
  await expect(page.getByRole('button', { name: '恢复任务', exact: true })).toBeVisible()
  expect(commands).toHaveLength(2)
  expect(commands[1]).toEqual(commands[0])
})
