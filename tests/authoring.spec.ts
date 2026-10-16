import { expect, test } from '@playwright/test'
import { navigate } from './navigation'
import { publicValidator } from '@aippt/protocol/validate'
const id = '00000000-0000-4000-8000-000000000001',
  pageId = '00000000-0000-4000-8000-000000000002',
  taskId = '00000000-0000-4000-8000-000000000003',
  now = '2026-10-11T00:00:00Z'
test('P05会话恢复、目标冻结、未知受理原键核对与桌面布局', async ({ page }, info) => {
  const deck = {
    id,
    ownerId: id,
    workspaceId: null,
    title: '年度经营汇报',
    revision: 1,
    status: 'draft',
    currentVersionId: null,
    templateVersionId: null,
    favorite: false,
    updatedAt: now,
    trashedAt: null,
  }
  const model = {
    schemaVersion: 1,
    deckId: id,
    contentRevision: 7,
    structureRevision: 2,
    environmentRevision: 3,
    pageSize: { width: 720, height: 405 },
    slideOrder: [pageId],
    pages: [
      {
        slideId: pageId,
        slideRevision: 1,
        layoutRef: null,
        background: null,
        elementOrder: [],
        elements: [],
        notes: '来源：年度报告',
        sourceBindings: [],
      },
    ],
    theme: {
      themeId: id,
      templateVersionId: null,
      colors: [
        'dk1',
        'lt1',
        'dk2',
        'lt2',
        'accent1',
        'accent2',
        'accent3',
        'accent4',
        'accent5',
        'accent6',
        'hlink',
        'folHlink',
      ].map((token) => ({ token, color: { kind: 'srgb', value: '#3157D5', alpha: 1 } })),
      fonts: [
        'majorLatin',
        'minorLatin',
        'majorEastAsian',
        'minorEastAsian',
        'majorComplex',
        'minorComplex',
      ].map((token) => ({
        token,
        font: { kind: 'explicit', fontFamily: 'sans-serif', fontAssetRef: null },
      })),
    },
    templateRef: null,
    resourceManifest: [],
    fontManifest: [],
    masterBindings: [],
    layoutBindings: [],
  }
  const workspace = {
    deck,
    brief: null,
    outline: null,
    sourcePolicy: {
      deckId: id,
      version: 1,
      revision: 1,
      policy: {
        mode: 'selected_only',
        knowledgeBaseIds: [],
        sourceVersionIds: [],
        webSearch: false,
        imageSearch: false,
        priority: ['user_material'],
      },
      affectedCitationCount: 0,
    },
    activeTaskIds: [],
    activeTasksTruncated: false,
    pendingOperationIds: [],
    pendingOperationsTruncated: false,
    eventCursor: 'fixture',
    documentModel: model,
    writeControl: { mode: 'editable', controlEpoch: 0, generationTaskId: null, revision: 1 },
  }
  const task = {
    id: taskId,
    ownerId: id,
    workspaceId: null,
    deckId: id,
    capability: 'agent.execute',
    state: 'succeeded',
    revision: 4,
    planVersion: 1,
    attemptNumber: 1,
    progress: {
      phase: 'completed',
      completedUnits: 1,
      totalUnits: 1,
      message: '问答完成',
      pageProgress: null,
    },
    waitReason: null,
    checkpoint: null,
    allowedActions: [],
    resultResourceUrl: null,
    eventCursor: 'done',
    error: null,
    createdAt: now,
    updatedAt: now,
    controlEpoch: 0,
    runtimeEpoch: 0,
    handlerVersion: 'agent-execute-v1',
    inputSchemaVersion: 1,
    waitEpisode: null,
    stepsUrl: `/api/v1/tasks/${taskId}/steps`,
    scope: 'personal',
    result: null,
    controlReceipts: [],
  }
  const history = [
    {
      id: pageId,
      deckId: id,
      role: 'user',
      text: '面向管理层，解释经营数据',
      createdAt: now,
      proposal: null,
    },
  ]
  expect(publicValidator.check('WorkspaceSnapshot', workspace)).toEqual([])
  const submissions: { key: string; body: unknown }[] = []
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: null,
    snapshotAt: now,
  })
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname.replace('/api/v1', '')
    if (path === `/decks/${id}/messages` && route.request().method() === 'POST') {
      submissions.push({
        key: route.request().headers()['idempotency-key'],
        body: route.request().postDataJSON(),
      })
      if (submissions.length === 1) {
        await route.fulfill({
          status: 503,
          json: { code: 'UNAVAILABLE', message: '受理结果尚未确认' },
        })
        return
      }
      expect(submissions[1]).toEqual(submissions[0])
      history.push({
        id: taskId,
        deckId: id,
        role: 'assistant',
        text: '经营数据应结合实际来源解释。',
        createdAt: now,
        proposal: null,
      })
      await route.fulfill({
        status: 202,
        json: {
          requestId: pageId,
          resourceId: pageId,
          messageId: pageId,
          taskId,
          statusUrl: `/api/v1/tasks/${taskId}`,
          resourceUrl: `/api/v1/messages/${pageId}`,
        },
      })
      return
    }
    const data =
      path === '/me'
        ? {
            user: { id, displayName: '创作会话用户' },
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
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          }
        : path === '/workspaces'
          ? list([])
          : path === '/decks'
            ? list([deck])
            : path === `/decks/${id}/workspace`
              ? workspace
              : path === `/decks/${id}/messages`
                ? list(history)
                : path === `/tasks/${taskId}`
                  ? task
                  : null
    await route.fulfill({
      status: data ? 200 : 404,
      json: data ?? { code: 'NOT_FOUND', message: '无夹具' },
    })
  })
  await page.goto('/')
  await navigate(page, '我的演示文稿')
  await page.getByRole('button', { name: '打开会话', exact: true }).click()
  await expect(page.getByRole('heading', { name: '年度经营汇报', exact: true })).toBeVisible()
  await expect(page.getByText('面向管理层，解释经营数据', { exact: true })).toBeVisible()
  await page.getByLabel('本次对话目标').selectOption(pageId)
  await page.getByLabel('消息', { exact: true }).fill('解释第一页面向管理层的内容')
  await page.getByRole('button', { name: '发送消息', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对上次消息', exact: true })).toBeVisible()
  expect(submissions[0].body).toMatchObject({
    target: { scope: 'page', pageIds: [pageId] },
    basis: { contentRevision: 7, structureRevision: 2, environmentRevision: 3 },
  })
  model.contentRevision = 9
  await page.getByRole('button', { name: '返回文稿列表' }).click()
  await page.getByRole('button', { name: '打开会话', exact: true }).click()
  await expect(page.getByLabel('消息', { exact: true })).toHaveValue('解释第一页面向管理层的内容')
  await page.reload()
  await navigate(page, '我的演示文稿')
  await page.getByRole('button', { name: '打开会话', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对上次消息', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '核对上次消息', exact: true }).click()
  await expect(page.getByText('经营数据应结合实际来源解释。', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeVisible()
  expect(submissions).toHaveLength(2)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`authoring-${width}.png`) })
  }
  await page.getByLabel('消息', { exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeDisabled()
})
