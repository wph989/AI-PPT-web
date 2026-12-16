import { fixtureRecoveryKey, protocolResponse, unloadFixturePage } from './protocol-fixture'
import { expect, test } from '@playwright/test'
import { publicValidator } from '@aippt/protocol/validate'
import { navigate, openConversation } from './navigation'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'

test.afterEach(unloadFixturePage)

const exportId = '00000000-0000-4000-8000-000000000099'
for (const scenario of [
  { name: '仅有导出任务仍可发送新消息', hasAgent: false, savedExport: false },
  { name: '导出排在前面仍恢复真正的创作任务', hasAgent: true, savedExport: false },
  { name: '旧记录误绑导出后清理绑定并保留草稿', hasAgent: false, savedExport: true },
  { name: '旧记录误绑导出后恢复真正的创作任务', hasAgent: true, savedExport: true },
])
  test(scenario.name, async ({ page }) => {
    const fixture = draftFixture()
    fixture.task.state = 'running'
    fixture.task.waitReason = null
    fixture.task.progress.pageProgress = null
    const exportTask = {
      ...fixture.task,
      id: exportId,
      capability: 'deck.export',
      planVersion: 1,
      state: 'waiting',
      waitReason: 'frontend_conversion',
    }
    fixture.workspace.activeTaskIds = [exportId, ...(scenario.hasAgent ? [draftIds.task] : [])]
    const list = (items: unknown[]) => ({
      items,
      nextCursor: null,
      totalCount: null,
      snapshotAt: draftNow,
    })
    for (const value of [fixture.task, exportTask])
      expect(publicValidator.check('Task', value)).toEqual([])
    expect(publicValidator.check('WorkspaceSnapshot', fixture.workspace)).toEqual([])
    const submissions: unknown[] = []
    let planReads = 0
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
      if (path === `/decks/${draftIds.deck}/messages` && route.request().method() === 'POST') {
        submissions.push(route.request().postDataJSON())
        return route.fulfill(
          protocolResponse({
            status: 202,
            json: {
              requestId: draftIds.step,
              resourceId: draftIds.step,
              messageId: draftIds.step,
              taskId: draftIds.task,
              statusUrl: `/api/v1/tasks/${draftIds.task}`,
              resourceUrl: `/api/v1/messages/${draftIds.step}`,
            },
          })
        )
      }
      if (path === `/decks/${draftIds.deck}/plans/1`) {
        planReads++
        return route.fulfill(
          protocolResponse({
            json: {
              deckId: draftIds.deck,
              taskId: draftIds.task,
              instructionId: draftIds.step,
              planVersion: 1,
              status: 'active',
              steps: [],
              preservedPageIds: [],
              pendingDecisions: [],
              createdAt: draftNow,
            },
          })
        )
      }
      const data =
        path === '/me'
          ? {
              user: { id: draftIds.deck, displayName: '会话恢复验收' },
              csrfToken: 'test',
              personalActions: [
                'deck.read',
                'authoring.read',
                'authoring.write',
                'ai.use',
                'task.read',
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
              ? list([fixture.workspace.deck])
              : path.endsWith('/workspace')
                ? fixture.workspace
                : path.endsWith('/messages') || path.endsWith('/proposals')
                  ? list([])
                  : path === `/tasks/${exportId}`
                    ? exportTask
                    : path === `/tasks/${draftIds.task}`
                      ? fixture.task
                      : null
      return route.fulfill(
        protocolResponse({
          status: data ? 200 : 404,
          json: data ?? { code: 'NOT_FOUND', message: '无夹具' },
        })
      )
    })
    const storageKey = fixtureRecoveryKey(`aippt:conversation:${draftIds.deck}:${draftIds.deck}`)
    if (scenario.savedExport)
      await page.addInitScript(
        ({ storageKey, exportId }) =>
          sessionStorage.setItem(
            storageKey,
            JSON.stringify({ taskId: exportId, draft: '保留原草稿' })
          ),
        { storageKey, exportId }
      )
    await page.goto('/')
    await navigate(page, '我的演示文稿')
    await openConversation(page)
    const input = page.getByLabel('消息', { exact: true })
    if (scenario.savedExport) await expect(input).toHaveValue('保留原草稿')
    await input.fill('解释当前文稿，不修改正文')
    const send = page.getByRole('button', {
      name: scenario.hasAgent ? '追加要求' : '发送消息',
      exact: true,
    })
    await expect(send).toBeEnabled({ timeout: 15000 })
    // 绑定恢复必须经过真实计划范围核对；导出任务不能制造创作状态或阻挡新消息。
    await expect
      .poll(() =>
        page.evaluate((key) => JSON.parse(sessionStorage.getItem(key)!).taskId, storageKey)
      )
      .toBe(scenario.hasAgent ? draftIds.task : null)
    if (scenario.hasAgent) await expect.poll(() => planReads).toBeGreaterThan(0)
    else expect(planReads).toBe(0)
    await send.click()
    await expect.poll(() => submissions.length).toBe(1)
    expect(submissions[0]).toMatchObject({ text: '解释当前文稿，不修改正文' })
    await expect(page.getByText('正在核对原任务的资源范围，请稍后刷新会话。')).toBeHidden()
  })
