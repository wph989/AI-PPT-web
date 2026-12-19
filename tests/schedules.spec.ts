import { fixtureRecoveryKey, protocolResponse, unloadFixturePage } from './protocol-fixture'
import { chooseSelectOption, navigate } from './navigation'
import { expect, test, type Page, type Route } from '@playwright/test'
import { draftFixture } from './page-draft-fixture'
import { checkDesktopDialog } from './desktop-dialog'

test.afterEach(unloadFixturePage)
const now = '2026-10-09T00:00:00Z'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const rule = {
  id: id(1),
  name: '工作日内容检查',
  kind: 'cron',
  cron: '0 9 * * 1-5',
  timezone: 'Asia/Shanghai',
  enabled: true,
  overlapPolicy: 'queue_one',
  misfirePolicy: 'run_once',
  dstPolicy: 'once_skip_missing',
  revision: 1,
  payload: {
    capability: 'quality.check',
    deckId: id(2),
    target: { scope: 'deck' },
    sourcePolicyMode: 'current_at_trigger',
  },
  nextPlannedAt: '2026-10-09T01:00:00Z',
  calculation: {
    algorithmVersion: 'calendar-cron-v1',
    parserVersion: 'cron-parser@5.10.1',
    timezoneDataVersion: '2025b',
    effectiveFrom: now,
    scanCursorAt: now,
    nextLocalTime: '2026-10-09T09:00:00',
  },
}
const deck = {
  id: id(2),
  ownerId: id(3),
  workspaceId: null,
  title: '季度经营分析',
  revision: 1,
  status: 'draft',
  currentVersionId: null,
  templateVersionId: null,
  favorite: false,
  updatedAt: now,
  trashedAt: null,
}
const list = (items: unknown[], nextCursor: string | null = null) => ({
  items,
  nextCursor,
  totalCount: null,
  snapshotAt: now,
})

test('定时列表与编辑表单随界面语言切换', async ({ page }, info) => {
  await fixture(
    page,
    async (route, path) => {
      if (path === `/schedules/${rule.id}/occurrences`) {
        await route.fulfill(
          protocolResponse({
            json: list([
              {
                id: id(10),
                taskId: id(10),
                scheduleId: rule.id,
                scheduleRevision: 1,
                plannedAt: null,
                dispatchedAt: null,
                startedAt: null,
                status: 'skipped',
                reason: 'dst_missing',
                localPlannedAt: '2026-03-08T02:30:00',
                utcOffsetMinutes: null,
                timezoneDataVersion: '2025b',
                decision: 'dst_missing',
                coveredFrom: null,
                coveredTo: null,
                mergedIntoId: null,
                triggerKey: 'local:America/New_York:2026-03-08T02:30:00',
                timezone: 'America/New_York',
              },
            ]),
          })
        )
        return true
      }
      if (path === `/tasks/${id(10)}`) {
        const { task } = draftFixture()
        await route.fulfill(protocolResponse({ json: { ...task, id: id(10) } }))
        return true
      }
      return false
    },
    true,
    ['task.read']
  )
  await page.setViewportSize({ width: 1440, height: 800 })
  await page.getByRole('button', { name: /工作日内容检查.*详情/ }).click()
  const saveButton = page
    .getByRole('dialog')
    .getByRole('button', { name: '保存定时规则', exact: true })
  await expect(saveButton).toBeVisible()
  const saveBox = await saveButton.boundingBox()
  expect(saveBox).not.toBeNull()
  expect((saveBox?.y ?? 999) + (saveBox?.height ?? 0)).toBeLessThanOrEqual(800)
  await page.getByLabel('任务名称', { exact: true }).fill('保留的双语草稿')
  await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).click()
  await page.getByLabel('界面语言').selectOption('en-US')
  await expect(page.getByRole('heading', { name: 'Scheduled tasks' })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Rule / time zone' })).toBeVisible()
  await page.getByRole('button', { name: 'Continue editing draft', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Edit scheduled task' })).toBeVisible()
  await expect(page.getByLabel('Task name', { exact: true })).toHaveValue('保留的双语草稿')
  await expect(page.getByRole('combobox', { name: 'Task capability', exact: true })).toContainText(
    'Content check'
  )
  await expect(page.getByRole('combobox', { name: 'Repeat', exact: true })).toContainText(
    'Every weekday'
  )
  await expect(page.getByLabel('Task instructions', { exact: true })).toBeVisible()
  const history = page.getByRole('region', { name: 'Trigger history' })
  await expect(history.getByRole('columnheader', { name: 'Occurrence / task' })).toBeVisible()
  await expect(history).toContainText('Skipped because local time was missing')
  await checkDesktopDialog(
    page,
    page.getByRole('dialog', { name: 'Edit scheduled task' }),
    info,
    'schedule-english'
  )
  await page.setViewportSize({ width: 1440, height: 800 })
  const save = page.getByRole('button', { name: 'Save schedule rule', exact: true })
  await expect(save).toHaveCSS('color', 'rgb(255, 255, 255)')
  await save.focus()
  await expect(save).toBeFocused()
  await expect(save).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('schedule-english-1440x800.png') })
  await history.getByRole('button', { name: 'View triggered task' }).click()
  await expect(page.getByRole('dialog', { name: 'Linked task details' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Close task details' })).toBeVisible()
})

test('定时草稿跨创作与管理页面往返仍可继续编辑', async ({ page }, info) => {
  await fixture(page, async () => false)
  await page.getByRole('button', { name: /工作日内容检查/ }).click()
  await page.getByLabel('任务名称', { exact: true }).fill('跨页面保留的定时草稿')
  await page.getByLabel('任务指令', { exact: true }).fill('核对数据单位并保留修改要求')
  await page
    .getByRole('dialog', { name: '编辑定时任务' })
    .getByRole('button', { name: '关闭', exact: true })
    .click()
  await navigate(page, '创作工作台')
  await navigate(page, '管理设置')
  await navigate(page, '定时任务')
  await page.getByRole('button', { name: '继续编辑草稿', exact: true }).click()
  await expect(page.getByLabel('任务名称', { exact: true })).toHaveValue('跨页面保留的定时草稿')
  await expect(page.getByLabel('任务指令', { exact: true })).toHaveValue(
    '核对数据单位并保留修改要求'
  )
  await expect(page.getByRole('button', { name: '保存定时规则', exact: true })).toBeEnabled()
  await expect(page.getByRole('heading', { name: '编辑定时任务', exact: true })).toBeFocused()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`schedule-cached-draft-${width}.png`) })
  }
})

test('定时草稿切换需确认，刷新和重读保留草稿，三档规则界面无溢出', async ({ page }, info) => {
  await fixture(page, async () => false)
  await page.getByRole('button', { name: /工作日内容检查/ }).click()
  await page.getByLabel('任务名称', { exact: true }).fill('未保存的定时草稿')
  await page.getByRole('button', { name: '读取当前规则并保留草稿' }).click()
  await expect(page.getByLabel('任务名称', { exact: true })).toHaveValue('未保存的定时草稿')
  await page
    .getByRole('dialog', { name: '编辑定时任务' })
    .getByRole('button', { name: '关闭', exact: true })
    .click()
  await page.getByRole('button', { name: '新建定时任务', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '放弃未保存的定时规则？' })
  await checkDesktopDialog(page, dialog, info, 'schedule-discard')
  await dialog.getByRole('button', { name: '继续编辑' }).click()
  await expect(page.getByLabel('任务名称', { exact: true })).toHaveValue('未保存的定时草稿')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`p36-schedule-draft-${width}.png`),
      fullPage: true,
    })
  }
  await page
    .getByRole('dialog', { name: '编辑定时任务' })
    .getByRole('button', { name: '关闭', exact: true })
    .click()
  await page.getByRole('button', { name: '新建定时任务', exact: true }).click()
  await dialog.getByRole('button', { name: '放弃草稿并切换' }).click()
  await expect(page.getByLabel('任务名称', { exact: true })).toHaveValue('')
})

test('指定页面与对象范围支持逗号空格，读取后原身份可再次保存', async ({ page }) => {
  let current = {
    ...rule,
    payload: {
      ...rule.payload,
      target: { scope: 'object', pageIds: [id(21), id(22)], objectIds: [id(31), id(32)] },
    },
  }
  let writes = 0
  await fixture(page, async (route, path) => {
    if (path !== `/schedules/${rule.id}`) return false
    if (route.request().method() === 'PATCH') {
      const input = route.request().postDataJSON()
      expect(input.payload.target).toEqual(current.payload.target)
      expect(route.request().headers()['if-match']).toBe(`"${current.revision}"`)
      writes++
      current = { ...current, ...input, revision: current.revision + 1 }
    }
    await route.fulfill(
      protocolResponse({ json: current, headers: { etag: `"${current.revision}"` } })
    )
    return true
  })
  await page.getByRole('button', { name: /工作日内容检查/ }).click()
  await page.getByText('高级目标身份', { exact: true }).click()
  await expect(page.getByLabel('页面 ID')).toHaveValue(`${id(21)}, ${id(22)}`)
  await page.getByLabel('页面 ID').fill(`${id(21)}， ${id(22)}`)
  await page.getByLabel('对象 ID').fill(`${id(31)}  ${id(32)}`)
  await page.getByRole('button', { name: '保存定时规则' }).click()
  await expect(page.getByRole('status').filter({ hasText: '已保存' })).toBeVisible()
  await page.getByRole('button', { name: '保存定时规则' }).click()
  await expect.poll(() => writes).toBe(2)
})

test('定时创建429和未知重放422保留原请求，浏览器刷新仍能核对', async ({ page }, info) => {
  const requests: { key?: string; body: unknown }[] = []
  await fixture(page, async (route, path) => {
    if (path !== '/schedules' || route.request().method() !== 'POST') return false
    requests.push({
      key: route.request().headers()['idempotency-key'],
      body: route.request().postDataJSON(),
    })
    await route.fulfill(
      protocolResponse(
        requests.length < 3
          ? {
              status: requests.length === 1 ? 429 : 422,
              json: { code: 'UNCONFIRMED', message: '创建结果待核对' },
            }
          : {
              status: 201,
              json: { ...rule, ...(requests[0].body as object) },
              headers: { etag: '"1"' },
            }
      )
    )
    return true
  })
  await page.getByRole('button', { name: '新建定时任务', exact: true }).click()
  await page.getByLabel('任务名称', { exact: true }).fill('不能重复安排的检查')
  await chooseSelectOption(page, page, '目标文稿', deck.title)
  await page.getByRole('button', { name: '创建定时任务', exact: true }).click()
  await expect(page.getByRole('button', { name: '重试原创建请求' })).toBeVisible()
  await page.getByRole('button', { name: '重试原创建请求' }).click()
  await expect.poll(() => requests.length).toBe(2)
  // 原请求有持久记录，刷新不会把未知创建变成一个新的空白创建。
  page.on('dialog', (dialog) => dialog.accept())
  await page.reload()
  await navigate(page, '定时任务')
  await expect(page.getByLabel('任务名称', { exact: true })).toHaveValue('不能重复安排的检查')
  await expect(page.getByLabel('任务名称', { exact: true })).toBeDisabled()
  await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).click()
  await page.getByRole('button', { name: '刷新列表', exact: true }).click()
  const resume = page.getByRole('button', { name: '继续核对结果', exact: true })
  await expect(resume).toBeEnabled()
  await expect(page.getByRole('button', { name: '新建定时任务', exact: true })).toBeDisabled()
  // 恢复请求的基线与正文相同；收起后仍须能用键盘回到核对入口。
  await resume.focus()
  await expect(resume).toBeFocused()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`schedule-recovery-entry-${width}.png`) })
  }
  await resume.press('Enter')
  await expect(page.getByLabel('任务名称', { exact: true })).toHaveValue('不能重复安排的检查')
  await expect(page.getByLabel('任务名称', { exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '重试原创建请求' }).click()
  await expect(page.getByRole('status')).toContainText('已创建')
  expect(requests).toHaveLength(3)
  expect(requests[1]).toEqual(requests[0])
  expect(requests[2]).toEqual(requests[0])
})
test('定时读取和管理权限恢复后，未知创建仍核对原键及正文', async ({ page }, info) => {
  const requests: { key?: string; body: unknown }[] = []
  await fixture(page, async (route, path) => {
    if (path !== '/schedules' || route.request().method() !== 'POST') return false
    requests.push({
      key: route.request().headers()['idempotency-key'],
      body: route.request().postDataJSON(),
    })
    await route.fulfill(
      protocolResponse(
        requests.length === 1
          ? { status: 503, json: { message: '创建结果未知' } }
          : {
              status: 201,
              json: { ...rule, ...(requests[0].body as object) },
              headers: { etag: '"1"' },
            }
      )
    )
    return true
  })
  await page.getByRole('button', { name: '新建定时任务', exact: true }).click()
  await page.getByLabel('任务名称', { exact: true }).fill('权限恢复后核对的定时任务')
  await chooseSelectOption(page, page, '目标文稿', deck.title)
  await page.getByRole('button', { name: '创建定时任务', exact: true }).click()
  await expect(page.getByRole('button', { name: '重试原创建请求' })).toBeVisible()
  // 分别恢复读取和管理权限，覆盖只读期间尚未恢复原创建的情况。
  for (const actions of [
    ['deck.read'],
    ['deck.read', 'schedule.read'],
    ['deck.read', 'schedule.read', 'schedule.manage'],
  ]) {
    await page.evaluate(async (value) => {
      const modulePath = '/src/modules/identity/session.ts'
      const { useSession } = await import(modulePath)
      useSession().me.personalActions = value
    }, actions)
    // 读取权限被收回时编辑抽屉一并关闭，权限恢复后由本机记录接回原创建。
    if (!actions.includes('schedule.read'))
      await expect(page.getByLabel('任务名称', { exact: true })).toHaveCount(0)
  }
  await expect(page.getByRole('button', { name: '重试原创建请求' })).toBeEnabled()
  await expect(page.getByLabel('任务名称', { exact: true })).toHaveValue('权限恢复后核对的定时任务')
  await expect(page.getByLabel('任务名称', { exact: true })).toBeDisabled()
  await expect(
    page.getByRole('button', { name: '新建定时任务', exact: true, includeHidden: true })
  ).toBeDisabled()
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await expect(page.getByRole('button', { name: '重试原创建请求' })).toBeEnabled()
  expect(requests).toHaveLength(1)
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`schedule-restored-${width}.png`),
      fullPage: true,
    })
  }
  await page.getByRole('button', { name: '重试原创建请求' }).click()
  await expect(page.getByRole('status')).toContainText('已创建')
  expect(requests).toHaveLength(2)
  expect(requests[1]).toEqual(requests[0])
  expect(
    await page.evaluate(
      (storageKey) => sessionStorage.getItem(storageKey),
      fixtureRecoveryKey('aippt:schedule-create:00000000-0000-4000-8000-000000000003')
    )
  ).toBeNull()
})

async function fixture(
  page: Page,
  handle: (route: Route, path: string) => Promise<boolean>,
  manage = true,
  extraActions: string[] = []
) {
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (await handle(route, path)) return
    const responses: Record<string, unknown> = {
      '/me': {
        user: { id: id(3), displayName: '定时测试用户' },
        csrfToken: 'schedule-csrf',
        platformActions: [],
        personalActions: [
          'deck.read',
          'schedule.read',
          ...(manage ? ['schedule.manage'] : []),
          ...extraActions,
        ],
        session: {
          createdAt: now,
          idleExpiresAt: now,
          absoluteExpiresAt: now,
          authorizationRevision: 1,
          identityCheckedAt: now,
        },
      },
      '/workspaces': list([]),
      '/decks': list([deck]),
      '/schedules': list([rule]),
      [`/schedules/${rule.id}`]: rule,
      [`/schedules/${rule.id}/occurrences`]: list([]),
    }
    await route.fulfill(
      protocolResponse({
        status: responses[path] ? 200 : 404,
        json: responses[path] ?? { code: 'NOT_FOUND', message: '未登记夹具' },
        headers: { etag: '"1"' },
      })
    )
  })
  await page.goto('/')
  await navigate(page, '定时任务')
  await expect(page).toHaveURL(/#\/schedules$/)
  await expect(page.getByRole('region', { name: '定时定义列表', exact: true })).toBeVisible()
}

test('仅具备定时读取权限时，侧栏与快捷命令都直达定时规则', async ({ page }) => {
  await fixture(page, async () => false, false)
  await navigate(page, '工作台')
  await page.getByRole('button', { name: '任务与定时', exact: true }).click()
  await expect(page).toHaveURL(/#\/schedules$/)
  await navigate(page, '工作台')
  await page.keyboard.press('Control+k')
  await page.getByRole('button', { name: '后台任务与定时自动化' }).click()
  await expect(page).toHaveURL(/#\/schedules$/)
  await expect(page.getByRole('region', { name: '定时定义列表', exact: true })).toBeVisible()
})

test('定时创建响应丢失重放原命令，桌面历史表格分页与DST诊断', async ({ page }, testInfo) => {
  const requests: { key: string | undefined; body: unknown }[] = []
  const occurrence = {
    id: id(10),
    taskId: id(10),
    scheduleId: rule.id,
    scheduleRevision: 1,
    plannedAt: null,
    dispatchedAt: null,
    startedAt: null,
    status: 'skipped',
    reason: 'dst_missing',
    localPlannedAt: '2026-03-08T02:30:00',
    utcOffsetMinutes: null,
    timezoneDataVersion: '2025b',
    decision: 'dst_missing',
    coveredFrom: null,
    coveredTo: null,
    mergedIntoId: null,
    triggerKey: 'local:America/New_York:2026-03-08T02:30:00',
    timezone: 'America/New_York',
  }
  await fixture(
    page,
    async (route, path) => {
      if (
        path === '/tasks' ||
        path.endsWith('/steps') ||
        path.endsWith('/messages') ||
        path.endsWith('/proposals')
      ) {
        await route.fulfill(protocolResponse({ json: list([]) }))
        return true
      }
      if (path === `/tasks/${id(10)}`) {
        const { task } = draftFixture()
        await route.fulfill(
          protocolResponse({
            json: { ...task, id: id(10), deckId: deck.id, capability: 'quality.check' },
          })
        )
        return true
      }
      if (path === `/decks/${deck.id}/workspace`) {
        const { workspace } = draftFixture()
        workspace.deck = { ...deck }
        workspace.documentModel.deckId = deck.id
        await route.fulfill(protocolResponse({ json: workspace }))
        return true
      }
      if (path.endsWith('/events')) {
        await route.fulfill(protocolResponse({ contentType: 'text/event-stream', body: '' }))
        return true
      }
      if (path === '/schedules' && route.request().method() === 'POST') {
        requests.push({
          key: route.request().headers()['idempotency-key'],
          body: route.request().postDataJSON(),
        })
        if (requests.length === 1) await route.abort('failed')
        else
          await route.fulfill(
            protocolResponse({
              status: 201,
              json: { ...rule, ...(requests[0].body as object) },
              headers: { etag: '"1"' },
            })
          )
        return true
      }
      if (path === `/schedules/${rule.id}/occurrences`) {
        const more = new URL(route.request().url()).searchParams.has('cursor')
        await route.fulfill(
          protocolResponse({
            json: list(
              [{ ...occurrence, id: more ? id(11) : id(10), taskId: more ? id(11) : id(10) }],
              more ? null : 'second'
            ),
          })
        )
        return true
      }
      return false
    },
    true,
    ['task.read', 'authoring.read']
  )
  await page.getByRole('button', { name: '新建定时任务', exact: true }).click()
  await page.getByLabel('任务名称', { exact: true }).fill('每日检查')
  await chooseSelectOption(page, page, '目标文稿', deck.title)
  await page.getByRole('button', { name: '创建定时任务', exact: true }).click()
  await expect(page.getByRole('button', { name: '重试原创建请求' })).toBeVisible()
  await expect(page.getByRole('button', { name: '创建定时任务', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await expect(page.getByLabel('任务名称', { exact: true })).toBeDisabled()
  // 页面切换不能丢失未知创建的原命令，否则返回后会换键重复受理。
  await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).click()
  await navigate(page, '管理设置')
  await expect(page.getByRole('heading', { name: '团队成员', exact: true })).toBeVisible()
  await navigate(page, '定时任务')
  // 收起的面板跨分区仍保持收起，通过恢复入口显式继续原操作。
  await page.getByRole('button', { name: '继续核对结果', exact: true }).click()
  await expect(page.getByRole('button', { name: '重试原创建请求' })).toBeVisible()
  await expect(page.getByRole('button', { name: '创建定时任务', exact: true })).toBeDisabled()
  await expect(page.getByLabel('任务名称', { exact: true })).toHaveValue('每日检查')
  expect(requests).toHaveLength(1)
  await page.getByRole('button', { name: '重试原创建请求' }).click()
  await expect(page.getByRole('status')).toContainText('已创建')
  expect(requests).toHaveLength(2)
  expect(requests[1]).toEqual(requests[0])
  expect(requests[0].key).toBeTruthy()
  const skippedRows = page
    .getByRole('region', { name: '触发记录' })
    .getByRole('row')
    .filter({ hasText: '夏令时缺失时刻' })
  await expect(skippedRows).toHaveCount(1)
  await expect(skippedRows.first()).toContainText('已跳过')
  const linkedTask = skippedRows.first().getByRole('button', { name: '查看触发任务' })
  await linkedTask.click()
  const detail = page.getByRole('dialog', { name: '关联任务详情' })
  await detail.getByRole('button', { name: '任务身份', exact: true }).click()
  await expect(detail.getByRole('region', { name: '任务身份', exact: true })).toContainText(id(10))
  // 关联入口直接显示确切详情，避免整张任务目录挤占模态首屏。
  await expect(detail.getByRole('region', { name: '任务列表' })).toHaveCount(0)
  await checkDesktopDialog(page, detail, testInfo, 'schedule-linked-task')
  await detail.evaluate((node) => {
    node.scrollTop = node.scrollHeight
  })
  await expect(detail.getByRole('button', { name: '关闭任务详情' })).toBeInViewport()
  await detail.getByRole('button', { name: '关闭任务详情' }).click()
  await expect(linkedTask).toBeFocused()
  await page.getByRole('button', { name: '加载更多触发记录' }).click()
  await expect(skippedRows).toHaveCount(2)
  await expect(skippedRows.last()).toContainText('已跳过')
  await page.getByLabel('任务名称', { exact: true }).focus()
  await expect(page.getByLabel('任务名称', { exact: true })).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  )
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: testInfo.outputPath('schedule-center.png'), fullPage: true })
  await linkedTask.click()
  // 关联详情中的交接也要经过统一导航，避免只有顶层任务列表能打开文稿。
  await detail.getByRole('button', { name: '打开关联文稿', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`#/authoring\\?deck=${deck.id}`))
  await expect(detail).not.toBeVisible()
  await expect(page.getByRole('heading', { name: deck.title, exact: true })).toBeVisible()
})

test('定时规则冲突保留草稿，未知结果须读取当前规则且刷新不解除未知', async ({ page }) => {
  let current = { ...rule },
    writes = 0
  await fixture(page, async (route, path) => {
    if (path !== `/schedules/${rule.id}`) return false
    if (route.request().method() === 'PATCH') {
      writes += 1
      if (writes === 1) {
        current = { ...current, name: '其他窗口的新名称', revision: 2 }
        await route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'PRECONDITION_FAILED', message: '规则已更新' },
          })
        )
      } else {
        expect(route.request().headers()['if-match']).toBe('"2"')
        current = { ...current, ...route.request().postDataJSON(), revision: 3 }
        await route.abort('failed')
      }
    } else
      await route.fulfill(
        protocolResponse({ json: current, headers: { etag: `"${current.revision}"` } })
      )
    return true
  })
  await page.getByRole('button', { name: /工作日内容检查/ }).click()
  await page.getByLabel('任务名称', { exact: true }).fill('我的草稿')
  await page.getByRole('button', { name: '保存定时规则' }).click()
  await expect(page.getByRole('alert')).toContainText('规则已更新')
  await expect(page.getByLabel('任务名称', { exact: true })).toHaveValue('我的草稿')
  await page.getByRole('button', { name: '读取当前规则并保留草稿' }).click()
  await expect(page.getByText(/当前规则：\s*其他窗口的新名称/)).toBeVisible()
  await page.getByRole('button', { name: '保存定时规则' }).click()
  await expect(page.getByRole('button', { name: '保存定时规则' })).toBeDisabled()
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await expect(page.getByRole('button', { name: '保存定时规则' })).toBeDisabled()
  await page.getByRole('button', { name: '核对当前规则' }).click()
  await expect(page.getByText(/当前规则：\s*我的草稿/)).toBeVisible()
  await expect(page.getByRole('button', { name: '保存定时规则' })).toBeEnabled()
  expect(writes).toBe(2)
})

test('只读定时权限允许查看记录，禁止创建和修改', async ({ page }) => {
  let writes = 0
  await fixture(
    page,
    async (route) => {
      if (route.request().method() !== 'GET') writes += 1
      return false
    },
    false
  )
  await expect(page.getByRole('button', { name: '新建定时任务' })).toHaveCount(0)
  await page.getByRole('button', { name: /工作日内容检查/ }).click()
  await expect(page.getByText('当前账号可查看定时任务，修改需要定时任务管理权限。')).toBeVisible()
  await expect(page.getByRole('heading', { name: '定时任务详情', exact: true })).toBeVisible()
  await expect(page.getByLabel('任务名称', { exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '保存定时规则' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '触发记录' })).toBeVisible()
  expect(writes).toBe(0)
})

test('定时搜索保留筛选分页，更换关键词从新快照开始', async ({ page }) => {
  const queries: string[] = []
  await fixture(page, async (route, path) => {
    if (path !== '/schedules') return false
    const url = new URL(route.request().url())
    queries.push(url.search)
    await route.fulfill(
      protocolResponse({
        status: 200,
        json: list(
          [rule],
          url.searchParams.has('query') && !url.searchParams.has('cursor')
            ? 'filtered-cursor'
            : null
        ),
      })
    )
    return true
  })
  await page.getByLabel('搜索定时任务').fill(' 检查 ')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  expect(queries.at(-1)).toBe('?limit=10&query=%E6%A3%80%E6%9F%A5&cursor=filtered-cursor')
  await page.getByLabel('搜索定时任务').fill('工作日')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect.poll(() => queries.at(-1)).toBe('?limit=10&query=%E5%B7%A5%E4%BD%9C%E6%97%A5')
})
