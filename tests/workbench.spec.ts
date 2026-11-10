import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { navigate } from './navigation'
import { draftFixture } from './page-draft-fixture'
import { checkDesktopDialog } from './desktop-dialog'

const now = '2026-10-09T00:00:00Z'
const id = '00000000-0000-4000-8000-000000000001'
const deck = {
  id,
  ownerId: id,
  workspaceId: null,
  title: '接口返回的文稿',
  revision: 1,
  status: 'draft',
  currentVersionId: null,
  templateVersionId: null,
  favorite: false,
  updatedAt: now,
  trashedAt: null,
}
async function fixture(
  page: Page,
  mode: 'items' | 'empty' | 'denied' | 'failure',
  extraActions: string[] = [],
  sourceMode?: 'unknown' | 'committed' | 'conflict' | 'rejected'
) {
  const { workspace } = draftFixture()
  workspace.deck.title = deck.title
  workspace.activeTaskIds = []
  workspace.writeControl.mode = 'editable'
  workspace.writeControl.generationTaskId = null
  const creates: { key: string; body: unknown }[] = []
  const policies: { key: string; etag: string; body: unknown }[] = []
  const messages: Record<string, unknown>[] = []
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path === '/decks' && mode === 'failure') {
      await route.fulfill({
        status: 503,
        json: { code: 'UNAVAILABLE', message: '文稿服务暂不可用' },
      })
      return
    }
    const list = (items: unknown[]) => ({
      items,
      nextCursor: null,
      totalCount: null,
      snapshotAt: now,
    })
    const knowledgeId = '00000000-0000-4000-8000-000000000021'
    const sourceId = '00000000-0000-4000-8000-000000000022'
    const sourceVersionId = '00000000-0000-4000-8000-000000000023'
    if (path === '/decks' && request.method() === 'POST') {
      const body = request.postDataJSON() as { title?: string }
      creates.push({ key: request.headers()['idempotency-key'], body })
      workspace.deck.title = body.title ?? deck.title
      await route.fulfill({
        status: 201,
        json: {
          deck: { ...deck, title: body.title ?? deck.title },
          initializationTaskId: null,
        },
      })
      return
    }
    if (path === `/decks/${id}/source-policies` && request.method() === 'POST') {
      policies.push({
        key: request.headers()['idempotency-key'],
        etag: request.headers()['if-match'],
        body: request.postDataJSON(),
      })
      if (sourceMode === 'rejected' && policies.length === 1)
        return route.fulfill({
          status: 422,
          json: { code: 'SOURCE_VERSION_SELECTION_INVALID', message: '所选资料已停用，请重新选择' },
        })
      if (sourceMode === 'conflict' && policies.length === 1) {
        workspace.sourcePolicy = {
          ...workspace.sourcePolicy,
          revision: 2,
          policy: { ...workspace.sourcePolicy.policy, mode: 'mixed', webSearch: true },
        }
        return route.fulfill({
          status: 412,
          json: { code: 'REVISION_CONFLICT', message: '来源范围已被另一窗口修改' },
        })
      }
      if (sourceMode === 'unknown' && policies.length === 1)
        return route.fulfill({
          status: 503,
          json: { code: 'UNAVAILABLE', message: '来源保存结果尚未确认' },
        })
      workspace.sourcePolicy = {
        ...workspace.sourcePolicy,
        revision: workspace.sourcePolicy.revision + 1,
        policy: request.postDataJSON(),
      }
      if (sourceMode === 'committed' && policies.length === 1)
        return route.fulfill({ status: 503, json: { message: '来源已保存但回执丢失' } })
      return route.fulfill({ status: 201, json: workspace.sourcePolicy })
    }
    if (path === `/decks/${id}/messages` && request.method() === 'POST') {
      messages.push(request.postDataJSON())
      return route.fulfill({
        status: 503,
        json: { code: 'UNAVAILABLE', message: '消息结果待核对' },
      })
    }
    const bodies: Record<string, unknown> = {
      '/me': {
        user: { id, displayName: '工作台测试用户' },
        csrfToken: 'test-csrf',
        personalActions: mode === 'denied' ? [] : ['deck.read', ...extraActions],
        platformActions: [],
        session: {
          createdAt: now,
          idleExpiresAt: now,
          absoluteExpiresAt: now,
          authorizationRevision: 1,
          identityCheckedAt: now,
        },
      },
      '/workspaces': list([]),
      '/decks': list(mode === 'items' ? [deck] : []),
      '/templates': list([]),
      [`/decks/${id}`]: deck,
      [`/decks/${id}/workspace`]: workspace,
      [`/decks/${id}/versions`]: list([]),
      [`/decks/${id}/exports`]: list([]),
      [`/decks/${id}/messages`]: list([]),
      [`/decks/${id}/proposals`]: list([]),
      [`/decks/${id}/source-policy`]: workspace.sourcePolicy,
      '/knowledge-bases': list(
        extraActions.includes('knowledge.read')
          ? [
              {
                id: knowledgeId,
                name: '年度经营知识库',
                description: '工作台测试资料',
                ownerId: id,
                workspaceId: null,
                visibility: 'private',
                revision: 1,
                documentCount: 1,
              },
            ]
          : []
      ),
      [`/knowledge-bases/${knowledgeId}/documents`]: list(
        extraActions.includes('knowledge.read')
          ? [
              {
                id: sourceId,
                knowledgeBaseId: knowledgeId,
                title: '年度经营资料',
                revision: 1,
                status: 'available',
                currentVersionId: sourceVersionId,
                indexGeneration: 0,
                activeTaskId: null,
                enabled: true,
                assetName: '年度经营资料.md',
                pendingVersionId: null,
                permissionVersion: 1,
                deletionRevision: 0,
                excerptPolicy: null,
                cleanupTaskId: null,
              },
            ]
          : []
      ),
      [`/source-documents/${sourceId}/versions`]: list(
        extraActions.includes('knowledge.read')
          ? [
              {
                id: sourceVersionId,
                sourceId,
                version: 1,
                assetId: '00000000-0000-4000-8000-000000000024',
                assetName: '年度经营资料.md',
                state: 'ready',
                active: true,
                taskId: null,
                createdAt: now,
                parserSnapshot: null,
                parseArtifactAssetId: null,
                chunkerVersion: 'test',
                chunkConfigVersion: 1,
                manifestHash: 'a'.repeat(64),
                failure: null,
              },
            ]
          : []
      ),
    }
    await route.fulfill({
      status: bodies[path] ? 200 : 404,
      json: bodies[path] ?? { code: 'NOT_FOUND', message: '无夹具' },
    })
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '今天，想讲一个什么故事？' })).toBeVisible()
  return { creates, policies, messages }
}
test('首页品牌模板直接打开居中导入窗口，关闭返回入口并保留主题', async ({ page }, info) => {
  await fixture(page, 'items', ['template.read', 'template.create', 'asset.create', 'asset.owner'])
  const shortcut = page.getByRole('button', { name: /导入品牌模板/ })
  await expect(shortcut).toBeEnabled()
  await page.getByLabel('演示主题').fill('保留的创作主题')
  await shortcut.click()
  const dialog = page.getByRole('dialog', { name: '导入模板', exact: true })
  await checkDesktopDialog(page, dialog, info, 'workbench-brand-import')
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(shortcut).toBeFocused()
  await expect(page.getByLabel('演示主题')).toHaveValue('保留的创作主题')
  await shortcut.click()
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(shortcut).toBeFocused()
})

for (const mode of ['unknown', 'committed', 'conflict', 'rejected'] as const) {
  test(`首页来源${mode}后保留文稿，恢复不会重复建稿或自动覆盖新设置`, async ({ page }) => {
    const f = await fixture(
      page,
      'items',
      [
        'knowledge.read',
        'source.read',
        'asset.read',
        'deck.create',
        'deck.edit',
        'authoring.read',
        'authoring.write',
        'ai.use',
        'task.read',
      ],
      mode
    )
    await page.getByRole('button', { name: /用我的知识创作/ }).click()
    const dialog = page.getByRole('dialog', { name: '添加资料或知识库', exact: true })
    await dialog.getByLabel('知识库').selectOption('00000000-0000-4000-8000-000000000021')
    await dialog.getByLabel('使用整个知识库：年度经营知识库').check()
    await dialog.getByRole('button', { name: '确认选择', exact: true }).click()
    await page.getByLabel('演示主题').fill('可恢复的知识创作')
    await page.getByRole('button', { name: '开始创作', exact: true }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    expect(f.creates).toHaveLength(1)
    expect(f.policies).toHaveLength(1)
    await page.reload()
    await expect(page.getByLabel('演示主题')).toBeDisabled()
    if (mode === 'conflict') {
      await page.getByRole('button', { name: '确认使用所选资料范围', exact: true }).click()
      await expect(page.getByText(/当前范围：0 个知识库、0 个资料版本；允许联网来源/)).toBeVisible()
      expect(f.policies).toHaveLength(1)
      await page.getByRole('button', { name: '确认使用所选资料范围', exact: true }).click()
      await expect.poll(() => f.policies.length).toBe(2)
      expect(f.policies[1].etag).toBe('"2"')
      expect(f.policies[1].key).not.toBe(f.policies[0].key)
    } else if (mode === 'rejected') {
      await page.getByRole('button', { name: /^＋ 添加资料或知识库/ }).click()
      await dialog.getByRole('button', { name: '移除知识库', exact: true }).click()
      await dialog.getByRole('button', { name: '确认选择', exact: true }).click()
      await page.getByRole('button', { name: '核对原创作请求', exact: true }).click()
      expect(f.policies).toHaveLength(1)
    } else if (mode === 'unknown') {
      await page.getByRole('button', { name: '核对原创作请求', exact: true }).click()
      await expect.poll(() => f.policies.length).toBe(2)
      expect(f.policies[1]).toEqual(f.policies[0])
    } else {
      await page.getByRole('button', { name: '核对原创作请求', exact: true }).click()
    }
    await expect(page.getByRole('heading', { name: '可恢复的知识创作' })).toBeVisible()
    expect(f.creates).toHaveLength(1)
    expect(f.messages).toHaveLength(0)
    if (mode === 'committed') expect(f.policies).toHaveLength(1)
  })
}

test('首页资料读取失败可重试，没有编辑权限时不创建带资料文稿', async ({ page }) => {
  const f = await fixture(page, 'items', [
    'knowledge.read',
    'source.read',
    'asset.read',
    'deck.create',
    'authoring.read',
    'authoring.write',
    'ai.use',
    'task.read',
  ])
  let reads = 0
  await page.route('**/api/v1/knowledge-bases?**', async (route) => {
    if (++reads === 1)
      return route.fulfill({
        status: 503,
        json: { code: 'UNAVAILABLE', message: '知识库暂不可用' },
      })
    await route.fallback()
  })
  await page.getByRole('button', { name: /用我的知识创作/ }).click()
  const dialog = page.getByRole('dialog', { name: '添加资料或知识库', exact: true })
  await expect(dialog.getByRole('alert')).toContainText('知识库暂不可用')
  await dialog.getByRole('button', { name: '刷新知识库', exact: true }).click()
  await dialog.getByLabel('知识库').selectOption('00000000-0000-4000-8000-000000000021')
  await dialog.getByLabel('使用整个知识库：年度经营知识库').check()
  await dialog.getByRole('button', { name: '确认选择', exact: true }).click()
  await page.getByLabel('演示主题').fill('无编辑权限的主题')
  await expect(page.getByRole('button', { name: '开始创作', exact: true })).toBeDisabled()
  expect(f.creates).toHaveLength(0)
  await page.getByRole('button', { name: /^＋ 添加资料或知识库/ }).click()
  await dialog.getByRole('button', { name: '移除知识库', exact: true }).click()
  await dialog.getByRole('button', { name: '确认选择', exact: true }).click()
  await expect(page.getByRole('button', { name: '开始创作', exact: true })).toBeEnabled()
})

test('首页资料及整库范围随主题保存，刷新保留选择，发送时使用确切原件', async ({ page }, info) => {
  const f = await fixture(page, 'items', [
    'knowledge.read',
    'source.read',
    'asset.read',
    'deck.create',
    'deck.edit',
    'authoring.read',
    'authoring.write',
    'ai.use',
    'task.read',
  ])
  const add = page.getByRole('button', { name: /^＋ 添加资料或知识库/ })
  await expect(add).toBeEnabled()
  await add.click()
  const dialog = page.getByRole('dialog', { name: '添加资料或知识库', exact: true })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('知识库').selectOption('00000000-0000-4000-8000-000000000021')
  await dialog.getByLabel('使用整个知识库：年度经营知识库').check()
  await dialog.getByRole('button', { name: '选择原件版本', exact: true }).click()
  await dialog.getByRole('button', { name: '附加此版本', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '移除附件', exact: true })).toBeVisible()
  await checkDesktopDialog(page, dialog, info, 'workbench-source-selection')
  await dialog.getByRole('button', { name: '确认选择', exact: true }).click()
  await expect(add).toBeFocused()
  await expect(add).toContainText('已选 2')
  await page.getByLabel('演示主题').fill('年度经营复盘')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.screenshot({ path: info.outputPath(`workbench-selected-sources-${width}.png`) })
  }
  await page.reload()
  await expect(add).toContainText('已选 2')
  await expect(page.getByLabel('演示主题')).toHaveValue('年度经营复盘')
  await page.getByRole('button', { name: '开始创作', exact: true }).click()
  await expect(page.getByRole('heading', { name: '年度经营复盘' })).toBeVisible()
  const saved = await page.evaluate(
    (key) => JSON.parse(sessionStorage.getItem(key)!),
    `aippt:conversation:${id}:${id}`
  )
  expect(saved.attachments).toHaveLength(1)
  expect(f.policies).toHaveLength(1)
  expect(f.policies[0].etag).toBe('"1"')
  expect(f.policies[0].body).toMatchObject({
    knowledgeBaseIds: ['00000000-0000-4000-8000-000000000021'],
    sourceVersionIds: ['00000000-0000-4000-8000-000000000023'],
    webSearch: false,
    imageSearch: false,
  })
  expect(f.messages).toHaveLength(0)
  await page.getByRole('button', { name: '发送消息', exact: true }).click()
  await expect.poll(() => f.messages.length).toBe(1)
  expect(f.messages[0].attachmentIds).toEqual(['00000000-0000-4000-8000-000000000024'])
})

test('退出清理工作台主题与资料选择，重新进入不恢复上个账号草稿', async ({ page }) => {
  await fixture(page, 'items', ['knowledge.read', 'source.read', 'asset.read'])
  await page.getByLabel('演示主题').fill('退出前的私有主题')
  await page.getByRole('button', { name: /用我的知识创作/ }).click()
  const picker = page.getByRole('dialog', { name: '添加资料或知识库', exact: true })
  await picker
    .getByLabel('知识库', { exact: true })
    .selectOption('00000000-0000-4000-8000-000000000021')
  await picker.getByLabel('使用整个知识库：年度经营知识库').check()
  await picker.getByRole('button', { name: '确认选择', exact: true }).click()
  await expect
    .poll(() => page.evaluate((id) => sessionStorage.getItem(`aippt:workbench-draft:${id}`), id))
    .not.toBeNull()
  await page.route('**/api/v1/auth/logout', (route) =>
    route.fulfill({ json: { localSessionRevoked: true, endSessionUrl: null } })
  )
  await page.getByRole('button', { name: '退出登录', exact: true }).click()
  await expect
    .poll(() => page.evaluate((id) => sessionStorage.getItem(`aippt:workbench-draft:${id}`), id))
    .toBeNull()
  await page.reload()
  await expect(page.getByLabel('演示主题')).toHaveValue('')
  await expect(page.getByRole('button', { name: /^＋ 添加资料或知识库/ })).not.toContainText('已选')
})

test('首页空库新建、上传未知后刷新恢复、解析后选择版本可完整交接', async ({
  page,
  baseURL,
}, info) => {
  const f = await fixture(page, 'items', [
    'knowledge.read',
    'knowledge.create',
    'source.read',
    'source.manage',
    'asset.read',
    'asset.create',
    'asset.owner',
    'deck.create',
    'deck.edit',
    'authoring.read',
    'authoring.write',
    'ai.use',
    'task.read',
  ])
  const kb = '00000000-0000-4000-8000-000000000021'
  const asset = '00000000-0000-4000-8000-000000000024'
  const source = '00000000-0000-4000-8000-000000000022'
  const original = Buffer.from('# 年度经营\n收入100万元。')
  let created = false,
    completed = false,
    registered = false,
    uploadCreates = 0
  const registrations: { key: string; body: unknown }[] = []
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: now,
  })
  const knowledge = {
    id: kb,
    name: '年度经营知识库',
    ownerId: id,
    workspaceId: null,
    visibility: 'private',
    revision: 1,
    documentCount: registered ? 1 : 0,
  }
  await page.route('**/workbench-part', async (route) => {
    expect(route.request().postDataBuffer()).toEqual(original)
    await route.fulfill({ status: 200, headers: { etag: '"part"' } })
  })
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname.replace('/api/v1', '')
    if (path === '/knowledge-bases') {
      if (req.method() === 'POST') {
        expect(req.postDataJSON()).toEqual({
          name: knowledge.name,
          visibility: 'private',
          workspaceId: null,
        })
        expect(req.headers()['idempotency-key']).toBeTruthy()
        created = true
        return route.fulfill({ status: 201, json: knowledge })
      }
      return route.fulfill({ json: list(created ? [knowledge] : []) })
    }
    if (path === '/uploads' || path === `/uploads/${asset}`) {
      if (req.method() === 'POST') uploadCreates++
      return route.fulfill({
        json: {
          id: asset,
          purpose: 'source',
          status: completed ? 'ready' : 'uploading',
          expiresAt: now,
          revision: completed ? 2 : 1,
          taskId: asset,
          failure: null,
          configVersion: 1,
          pagePreview: null,
          assetId: completed ? asset : null,
          actualSha256: completed ? createHash('sha256').update(original).digest('hex') : null,
          parts: completed
            ? []
            : [
                {
                  partNumber: 1,
                  offsetBytes: 0,
                  lengthBytes: original.length,
                  url: `${baseURL}/workbench-part`,
                },
              ],
        },
      })
    }
    if (path === `/uploads/${asset}/completion`) {
      completed = true
      return route.fulfill({
        status: 202,
        json: {
          requestId: asset,
          resourceId: asset,
          taskId: asset,
          statusUrl: `/api/v1/uploads/${asset}`,
          resourceUrl: `/api/v1/assets/${asset}`,
        },
      })
    }
    if (path === `/knowledge-bases/${kb}/documents`) {
      if (req.method() === 'POST') {
        registrations.push({ key: req.headers()['idempotency-key'], body: req.postDataJSON() })
        if (registrations.length === 1)
          return route.fulfill({ status: 503, json: { message: '资料登记结果待核对' } })
        expect(registrations[1]).toEqual(registrations[0])
        registered = true
        return route.fulfill({
          status: 202,
          json: {
            requestId: source,
            resourceId: source,
            taskId: source,
            statusUrl: `/api/v1/source-documents/${source}`,
            resourceUrl: `/api/v1/source-documents/${source}`,
          },
        })
      }
      if (!registered) return route.fulfill({ json: list([]) })
    }
    await route.fallback()
  })
  const add = page.getByRole('button', { name: /^＋ 添加资料或知识库/ })
  await add.click()
  const picker = page.getByRole('dialog', { name: '添加资料或知识库', exact: true })
  await expect(picker.getByText('还没有可选择的个人知识库', { exact: false })).toBeVisible()
  const create = picker.getByRole('button', { name: '新建个人知识库', exact: true })
  await create.click()
  const editor = page.getByRole('dialog', { name: '新建知识库', exact: true })
  await editor.getByLabel('知识库名称', { exact: true }).fill(knowledge.name)
  await checkDesktopDialog(page, editor, info, 'workbench-create-knowledge')
  await editor.getByRole('button', { name: '创建知识库', exact: true }).click()
  await expect(editor).not.toBeVisible()
  await expect(create).toBeFocused()
  await picker.getByLabel('知识库', { exact: true }).selectOption(kb)
  await picker.getByRole('button', { name: '上传与管理资料', exact: true }).click()
  const panel = picker.getByRole('region', { name: '年度经营知识库 · 资料', exact: true })
  await expect(panel.getByRole('button', { name: '返回知识库', exact: true })).toBeEnabled()
  await picker.getByRole('button', { name: '确认选择', exact: true }).click()
  await add.click()
  expect((await picker.boundingBox())!.width).toBe(760)
  await picker.getByLabel('知识库', { exact: true }).selectOption(kb)
  await picker.getByRole('button', { name: '上传与管理资料', exact: true }).click()
  await panel.getByRole('button', { name: '＋ 添加文档', exact: true }).click()
  await panel.getByLabel('原件文件', { exact: true }).setInputFiles({
    name: '年度经营资料.md',
    mimeType: 'text/markdown',
    buffer: original,
  })
  await checkDesktopDialog(page, picker, info, 'workbench-upload-source')
  await panel.getByRole('button', { name: '上传资料', exact: true }).click()
  await expect(panel.getByText('资料登记结果待核对', { exact: true })).toBeVisible()
  await expect(picker.getByRole('button', { name: '确认选择', exact: true })).toBeDisabled()
  await expect(picker.getByRole('button', { name: '关闭', exact: true })).toBeDisabled()
  await expect(picker.getByLabel('知识库', { exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(picker).toBeVisible()
  await page.reload()
  await add.click()
  await picker.getByLabel('知识库', { exact: true }).selectOption(kb)
  await picker.getByRole('button', { name: '上传与管理资料', exact: true }).click()
  await expect(panel.getByText('已恢复原件与原请求，请核对上次请求继续。')).toBeVisible()
  await panel.getByRole('button', { name: '核对上次请求', exact: true }).click()
  await expect(picker.getByRole('button', { name: '确认选择', exact: true })).toBeEnabled()
  expect(uploadCreates).toBe(1)
  expect(registrations).toHaveLength(2)
  await panel.getByRole('button', { name: '返回知识库', exact: true }).click()
  await picker.getByRole('button', { name: '选择原件版本', exact: true }).click()
  await picker.getByRole('button', { name: '附加此版本', exact: true }).click()
  await picker.getByRole('button', { name: '确认选择', exact: true }).click()
  await page.getByLabel('演示主题').fill('基于新上传原件创作')
  await page.getByRole('button', { name: '开始创作', exact: true }).click()
  await expect(page.getByRole('heading', { name: '基于新上传原件创作' })).toBeVisible()
  expect(f.policies).toHaveLength(1)
  expect(f.messages).toHaveLength(0)
})

test('工作台新建及最近文稿各类弹窗均使用模态，菜单支持收起和焦点返回', async ({ page }, info) => {
  await fixture(page, 'items', [
    'deck.create',
    'deck.manage',
    'deck.copy',
    'deck.delete',
    'task.read',
    'export.read',
  ])
  const create = page.getByRole('button', { name: '＋ 新建演示文稿', exact: true })
  await create.click()
  await checkDesktopDialog(page, page.getByRole('dialog'), info, 'workbench-create')
  await page.keyboard.press('Escape')
  await expect(create).toBeFocused()
  const summary = page.locator('.recent-grid summary')
  await summary.click()
  await page.getByRole('button', { name: '重命名', exact: true }).focus()
  await page.keyboard.press('Escape')
  await expect(summary).toBeFocused()
  await expect(page.locator('.deck-menu')).not.toHaveAttribute('open')
  await summary.click()
  await page.getByRole('heading', { name: '最近的演示文稿' }).click()
  await expect(page.locator('.deck-menu')).not.toHaveAttribute('open')
  for (const name of ['重命名', '收藏', '归档', '历史版本', '复制', '移入回收站', '导出历史']) {
    await summary.click()
    await page.getByRole('button', { name, exact: true }).click()
    const dialog = page.getByRole('dialog', { name, exact: true })
    await expect(dialog.getByRole('button', { name: '关闭', exact: true })).toBeEnabled()
    await checkDesktopDialog(page, dialog, info, `workbench-${name}`)
    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible()
    await expect(summary).toBeFocused()
  }
})

test('最近文稿搜索、清空与失败重试均可从首页操作', async ({ page }) => {
  await fixture(page, 'failure')
  await page.route('**/api/v1/decks?**', (route) =>
    route.fulfill({
      json: {
        items: new URL(route.request().url()).searchParams.has('q') ? [] : [deck],
        nextCursor: null,
        totalCount: 1,
        snapshotAt: now,
      },
    })
  )
  await page.getByRole('button', { name: '重新读取文稿', exact: true }).click()
  await expect(page.getByRole('heading', { name: deck.title })).toBeVisible()
  await page.getByLabel('搜索文稿').fill('不存在的名称')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.getByText('没有匹配的演示文稿', { exact: true })).toBeVisible()
  await page.getByLabel('搜索文稿').fill('')
  await page.getByLabel('搜索文稿').press('Enter')
  await expect(page.getByRole('heading', { name: deck.title })).toBeVisible()
})

test('工作台加载状态、示例焦点及两个导航快捷入口清楚可达', async ({ page }, info) => {
  await fixture(page, 'empty')
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/decks?**', async (route) => {
    await pending
    await route.fulfill({ json: { items: [], nextCursor: null, totalCount: 0, snapshotAt: now } })
  })
  await page.reload()
  await expect(page.getByText('正在读取文稿…', { exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('workbench-loading.png'), fullPage: true })
  release()
  await expect(page.getByText('还没有演示文稿', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '品牌策略', exact: true }).click()
  await expect(page.getByLabel('演示主题')).toBeFocused()
  await expect(page.getByLabel('演示主题')).toHaveValue('品牌策略')
  await expect(
    page.getByRole('button', { name: '＋ 添加资料或知识库', exact: true })
  ).toBeDisabled()
  await expect(
    page.getByText('选择资料需要知识库、资料和资产读取权限。', { exact: false })
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /导入品牌模板/ })).toBeDisabled()
  await page.getByRole('button', { name: /从模板开始/ }).click()
  await expect(page.getByRole('heading', { name: '模板与布局', exact: true })).toBeVisible()
  await navigate(page, '创作工作台')
  await expect(page.getByRole('button', { name: /用我的知识创作/ })).toBeDisabled()
})
test('P01桌面工作台默认入口、真实摘要与P10设计层级', async ({ page }, info) => {
  await fixture(page, 'items')
  await expect(page.getByRole('heading', { name: deck.title })).toBeVisible()
  await expect(page.getByRole('button', { name: '开始创作' })).toBeDisabled()
  await expect(page.getByText('季度经营分析', { exact: true })).toHaveCount(0)
  // 首页将创作输入和真实文稿前移，首屏不再放置装饰性的幻灯片示意。
  await expect(page.getByRole('textbox', { name: '演示主题' })).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: info.outputPath('workbench.png'),
    fullPage: true,
  })
  await navigate(page, '我的演示文稿')
  await expect(page.getByLabel('搜索文稿')).toBeVisible()
  await expect(page.getByRole('navigation', { name: '文稿状态' })).toBeVisible()
  for (const name of ['回收站', '待处理'])
    await expect(
      page.getByRole('navigation', { name: '文稿状态' }).getByRole('button', { name, exact: true })
    ).toBeEnabled()
  await expect(
    page
      .getByRole('navigation', { name: '文稿状态' })
      .getByRole('button', { name: '已完成', exact: true })
  ).toBeEnabled()
  await page.getByText('归档与回收说明', { exact: true }).click()
  await expect(
    page.getByText(
      '历史版本与正式导出长期保留，归档不清理；移入回收站后可恢复，永久删除前需要确认。'
    )
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: '文稿筛选与管理' })).toBeVisible()
  await page.getByRole('button', { name: '列表', exact: true }).click()
  await expect(page.locator('.deck-grid')).toHaveClass(/as-list/)
  await page.getByRole('button', { name: '卡片', exact: true }).click()
  await expect(page.getByText('总数待统计')).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: info.outputPath('library.png'),
    fullPage: true,
  })
  await navigate(page, '模板与布局')
  await expect(page.getByRole('heading', { name: '模板与布局', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
test('最近文稿封面支持键盘打开，未授权时保持禁用', async ({ page }) => {
  await fixture(page, 'items')
  const cover = page.getByRole('button', { name: `打开文稿：${deck.title}`, exact: true })
  await expect(cover).toBeDisabled()
  await fixture(page, 'items', ['authoring.read'])
  const { workspace } = draftFixture()
  workspace.deck.title = deck.title
  await page.route(`**/api/v1/decks/${id}/workspace`, (route) => route.fulfill({ json: workspace }))
  await page.route(`**/api/v1/decks/${id}/messages?*`, (route) =>
    route.fulfill({
      json: { items: [], nextCursor: null, totalCount: 0, snapshotAt: now },
    })
  )
  await cover.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: deck.title })).toBeVisible()
  await expect(page.getByRole('button', { name: '返回文稿列表', exact: true })).toBeVisible()
  await navigate(page, '创作工作台')
  const title = page.getByRole('button', { name: deck.title, exact: true })
  await title.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: deck.title })).toBeVisible()
})

test('P01三张真实封面、长标题与菜单在三档桌面不重叠', async ({ page }, info) => {
  await fixture(page, 'items', ['authoring.read', 'deck.manage'])
  const cards = [
    deck,
    {
      ...deck,
      id: '00000000-0000-4000-8000-000000000011',
      title: '年度品牌增长策略与市场机会分析'.repeat(8),
    },
    {
      ...deck,
      id: '00000000-0000-4000-8000-000000000012',
      title: '产品发布与团队行动计划',
      favorite: true,
    },
  ]
  await page.route('**/api/v1/decks?**', (route) =>
    route.fulfill({ json: { items: cards, totalCount: 3, nextCursor: null, snapshotAt: now } })
  )
  await page.route('**/api/v1/decks/*/workspace', (route) => {
    const current = cards.find((card) => route.request().url().includes(card.id))!
    const { workspace, envelope } = draftFixture()
    workspace.deck = { ...workspace.deck, ...current, status: 'draft' }
    workspace.documentModel.deckId = current.id
    workspace.documentModel.pages = [envelope.draft.semanticPage]
    workspace.documentModel.slideOrder = [envelope.draft.semanticPage.slideId]
    return route.fulfill({ json: workspace })
  })
  await page.reload()
  await expect(page.locator('.recent-grid .proposal-canvas')).toHaveCount(3)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(page.locator('.cover-page-count')).toHaveText(['1 页', '1 页', '1 页'])
    await page.screenshot({
      path: info.outputPath(`workbench-complete-${width}.png`),
      fullPage: true,
    })
    await page.locator('.recent-grid summary').nth(1).click()
    await expect(page.locator('.deck-menu[open]')).toHaveCount(1)
    await page.locator('.recent-grid summary').nth(2).click()
    await expect(page.locator('.deck-menu[open]')).toHaveCount(1)
    const menu = page.locator('.deck-menu[open] .deck-menu-items')
    const bounds = (await menu.boundingBox())!
    expect(bounds.x).toBeGreaterThanOrEqual(216)
    expect(bounds.x + bounds.width).toBeLessThan(width)
    expect(bounds.y).toBeGreaterThanOrEqual(70)
    await page.screenshot({ path: info.outputPath(`workbench-menu-${width}.png`), fullPage: true })
    await page.keyboard.press('Escape')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})
for (const mode of ['empty', 'denied', 'failure'] as const) {
  test(`工作台区分${mode}状态，不用示例替代资源`, async ({ page }, info) => {
    let deckReads = 0
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/v1/decks') deckReads++
    })
    await fixture(page, mode)
    await expect(
      page.getByText(
        mode === 'empty'
          ? '还没有演示文稿'
          : mode === 'denied'
            ? '当前账号没有个人文稿读取权限。'
            : '文稿服务暂不可用，请刷新重试。',
        { exact: true }
      )
    ).toBeVisible()
    if (mode === 'denied') expect(deckReads).toBe(0)
    await page.screenshot({ path: info.outputPath(`workbench-${mode}.png`), fullPage: true })
  })
}

test('工作台长异常弹窗内部滚动，关闭入口持续可见且不放宽未知结果保护', async ({ page }, info) => {
  await fixture(page, 'items', ['deck.manage'])
  await page.route(`**/api/v1/decks/${id}`, (route) =>
    route.fulfill({
      status: 503,
      json: { code: 'UNAVAILABLE', message: '文稿暂不可用，请稍后核对。'.repeat(160) },
    })
  )
  await page.locator('.recent-grid summary').click()
  await page.getByRole('button', { name: '重命名', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '重命名', exact: true })
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(dialog.getByLabel('新名称')).toBeDisabled()
  await checkDesktopDialog(page, dialog, info, 'workbench-long-error')
  await dialog.evaluate((node) => {
    node.scrollTop = node.scrollHeight
  })
  await expect(dialog.getByRole('button', { name: '关闭', exact: true })).toBeInViewport()
  await expect(dialog.getByRole('button', { name: '核对当前状态', exact: true })).toBeInViewport()
  await page.screenshot({ path: info.outputPath('workbench-long-error-bottom.png') })
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(page.locator('.recent-grid summary')).toBeFocused()
})

test('文稿目录翻页保留搜索，上页复用游标，修改筛选回到首页', async ({ page }) => {
  await fixture(page, 'empty')
  const requests: string[] = []
  await page.route('**/api/v1/decks?**', async (route) => {
    const url = new URL(route.request().url())
    requests.push(url.search)
    const second = url.searchParams.has('cursor')
    await route.fulfill({
      json: {
        items: [{ ...deck, title: second ? '第二页文稿' : '第一页文稿' }],
        nextCursor: second ? null : 'opaque-next',
        totalCount: null,
        snapshotAt: now,
      },
    })
  })
  await navigate(page, '我的演示文稿')
  await expect(page.getByRole('heading', { name: '第一页文稿' })).toBeVisible()
  await page.getByLabel('搜索文稿').fill('季度')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.getByRole('heading', { name: '第一页文稿' })).toBeVisible()
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(page.getByRole('heading', { name: '第二页文稿' })).toBeVisible()
  expect(new URLSearchParams(requests.at(-1)).get('q')).toBe('季度')
  expect(new URLSearchParams(requests.at(-1)).get('cursor')).toBe('opaque-next')
  await page.getByRole('button', { name: '上一页', exact: true }).click()
  await expect(page.getByRole('heading', { name: '第一页文稿' })).toBeVisible()
  expect(new URLSearchParams(requests.at(-1)).has('cursor')).toBe(false)
  await page.getByRole('combobox').selectOption('20')
  await expect(page.getByRole('heading', { name: '第一页文稿' })).toBeVisible()
  expect(new URLSearchParams(requests.at(-1)).get('limit')).toBe('20')
  expect(new URLSearchParams(requests.at(-1)).get('q')).toBe('季度')
})

// 宽屏按比例留白，内容继续增长；防止退回固定宽度或贴边铺满。
test('桌面内容按比例留白，页眉对齐且分页控件不折行', async ({ page }, info) => {
  await fixture(page, 'items')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    for (const view of ['创作工作台', '我的演示文稿', '模板与布局', '我的知识库']) {
      await navigate(page, view)
      const layout = await page
        .locator('#workspace-content > section:visible')
        .evaluate((element) => {
          const bounds = element.getBoundingClientRect()
          const topbar = document.querySelector('.workspace-topbar')!
          return {
            left: bounds.left,
            right: bounds.right,
            padding: Number.parseFloat(getComputedStyle(element).paddingLeft),
            topbarHeight: topbar.getBoundingClientRect().height,
            topbarPadding: Number.parseFloat(getComputedStyle(topbar).paddingLeft),
          }
        })
      expect(layout.left).toBe(216)
      expect(layout.right).toBe(width)
      expect(layout.padding).toBeCloseTo((width - 216) * 0.05, 1)
      expect(layout.topbarPadding).toBe(layout.padding)
      expect(layout.topbarHeight).toBe(70)
      expect(
        await page
          .getByRole('heading', { level: 1 })
          .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))
      ).toBeGreaterThanOrEqual(29)
      expect(
        await page
          .locator('.sidebar-brand')
          .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))
      ).toBe(25)
      if (view === '创作工作台') {
        const hero = await page.locator('.creation-hero').boundingBox()
        expect(hero!.width).toBeCloseTo((width - 216) * 0.9, 0)
        await page.screenshot({
          path: info.outputPath('workbench-' + width + '.png'),
          fullPage: true,
        })
      }
      if (view === '我的演示文稿') {
        const pager = page.locator('.design-pager label')
        await expect(pager).toBeVisible()
        const dimensions = await pager.evaluate((element) => ({
          height: element.getBoundingClientRect().height,
          selectHeight: element.querySelector('select')!.getBoundingClientRect().height,
        }))
        expect(dimensions.height).toBe(dimensions.selectHeight)
        await page.screenshot({
          path: info.outputPath('library-' + width + '.png'),
          fullPage: true,
        })
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
    }
  }
})
