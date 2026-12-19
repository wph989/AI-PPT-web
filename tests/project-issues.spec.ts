import { fixtureRecoveryKey, protocolResponse, unloadFixturePage } from './protocol-fixture'
import { expect, test, type Page, type Route } from '@playwright/test'
import { publicValidator } from '@aippt/protocol/validate'
import { chooseSelectOption, navigate } from './navigation'

test.afterEach(unloadFixturePage)

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = '2026-10-21T00:00:00Z'
const list = (items: unknown[], nextCursor: string | null = null) => ({
  items,
  nextCursor,
  totalCount: null,
  snapshotAt: now,
})
const knowledge = {
  id: id(2),
  ownerId: id(1),
  workspaceId: null,
  visibility: 'private',
  name: '经营知识库',
  description: '原有说明不能丢失',
  revision: 1,
  documentCount: 1,
}
const source = {
  id: id(3),
  knowledgeBaseId: id(2),
  title: '年度资料',
  revision: 1,
  status: 'available',
  currentVersionId: id(4),
  indexGeneration: 0,
  activeTaskId: null,
  enabled: true,
  assetName: '年度.md',
  fileType: 'md',
  permissionVersion: 1,
  deletionRevision: 0,
  excerptPolicy: null,
  cleanupTaskId: null,
}
const template = {
  id: id(10),
  name: '品牌模板',
  ownerId: id(1),
  workspaceId: null,
  visibility: 'private',
  status: 'published',
  publishedVersionId: id(11),
  revision: 1,
}
const version = (n: number) => ({
  id: id(n),
  templateId: template.id,
  revision: 1,
  sourceAssetId: id(12),
  status: 'published',
  mapping: null,
  validationId: null,
  blockingIssueCount: 0,
  parserSnapshot: null,
  capabilityReport: null,
  contentSha256: null,
  fontManifestHash: null,
  mappingHash: null,
  generationReadiness: { state: 'ready', packageHash: 'a'.repeat(64), issues: [] },
})
const rule = {
  id: id(7),
  name: '含业务指令的定时任务',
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
    deckId: id(8),
    target: { scope: 'deck' },
    sourcePolicyMode: 'current_at_trigger',
  },
  nextPlannedAt: '2026-10-22T01:00:00Z',
  calculation: {
    algorithmVersion: 'calendar-cron-v1',
    parserVersion: 'cron-parser@5.10.1',
    timezoneDataVersion: '2025b',
    effectiveFrom: now,
    scanCursorAt: now,
    nextLocalTime: '2026-10-22T09:00:00',
  },
}
async function fixture(
  page: Page,
  actions: string[],
  handle: (route: Route, path: string, url: URL) => Promise<boolean>
) {
  // 基础夹具先过公开协议，避免协议失败掩盖真实交互断言。
  expect(publicValidator.check('KnowledgeBase', knowledge)).toEqual([])
  expect(publicValidator.check('SourceDocument', source)).toEqual([])
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname.replace('/api/v1', '')
    if (await handle(route, path, url)) return
    const data =
      path === '/me'
        ? {
            user: { id: id(1), displayName: '回归账号' },
            csrfToken: 'test',
            personalActions: actions,
            platformActions: [],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          }
        : path === '/knowledge-bases'
          ? list([knowledge])
          : path === `/knowledge-bases/${knowledge.id}`
            ? knowledge
            : path.endsWith('/indexes')
              ? { ...list([]), activeGeneration: null }
              : path.endsWith('/documents')
                ? list([source])
                : path === '/templates'
                  ? list([template])
                  : list([])
    await route.fulfill(protocolResponse({ json: data, headers: { etag: '"1"' } }))
  })
  await page.goto('/')
}
async function sources(page: Page) {
  await navigate(page, '我的知识库')
  const panel = page.getByRole('region', { name: '经营知识库', exact: true })
  await expect(panel.locator('#sources-title')).toBeVisible()
  return panel
}

test('知识库目录读取与创建、资料读取分开说明，空库不给无权账号创建指引', async ({ page }, info) => {
  let empty = false,
    sourceReads = 0
  await fixture(page, ['knowledge.read'], async (route, path) => {
    if (path.includes('source-documents') || path.endsWith('/documents')) sourceReads++
    if (path !== '/knowledge-bases') return false
    await route.fulfill(protocolResponse({ json: list(empty ? [] : [knowledge]) }))
    return true
  })
  await navigate(page, '我的知识库')
  await expect(page.getByText('当前范围可查看知识库，新建需要知识库创建权限。')).toBeVisible()
  await expect(page.getByText('查看库内资料还需要资料读取权限。')).toBeVisible()
  await expect(page.getByText('需要资料读取权限才能查看资料', { exact: true })).toBeVisible()
  await expect(page.locator('#sources-title')).toHaveCount(0)
  empty = true
  await page.getByRole('button', { name: '刷新列表', exact: true }).click()
  await expect(page.getByText('当前范围暂无知识库。', { exact: true })).toBeVisible()
  await expect(page.getByText('当前范围暂无知识库，可以新建知识库整理资料。')).toHaveCount(0)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`knowledge-limited-${width}.png`),
      fullPage: true,
    })
  }
  expect(sourceReads).toBe(0)
})

test('资料只读、下载限制和无解析产物可见，键盘仍可查看版本且空库不引导上传', async ({
  page,
}, info) => {
  let empty = false,
    writes = 0
  const version = {
    id: id(4),
    sourceId: id(3),
    version: 1,
    assetId: id(5),
    assetName: 'annual_revenue_costs_2026_finance_confirmed_'.repeat(4) + '.md',
    state: 'ready',
    active: true,
    taskId: null,
    createdAt: now,
    parserSnapshot: null,
    parseArtifactAssetId: null,
    chunkerVersion: 'v1',
    chunkConfigVersion: 1,
    manifestHash: 'a'.repeat(64),
    failure: null,
  }
  expect(publicValidator.check('SourceVersion', version)).toEqual([])
  await fixture(page, ['knowledge.read', 'source.read'], async (route, path) => {
    if (route.request().method() !== 'GET') writes++
    if (path.endsWith('/documents')) {
      await route.fulfill(protocolResponse({ json: list(empty ? [] : [source]) }))
      return true
    }
    if (path.endsWith('/versions')) {
      await route.fulfill(protocolResponse({ json: list([version]) }))
      return true
    }
    return false
  })
  const panel = await sources(page)
  await expect(
    panel.getByText('当前知识库的资料为只读，添加、替换、重命名、启停和删除需要资料管理授权。')
  ).toBeVisible()
  await expect(panel.getByRole('button', { name: '重命名', exact: true })).toBeDisabled()
  const versions = panel.getByRole('button', { name: '查看版本', exact: true })
  await versions.focus()
  await page.keyboard.press('Enter')
  const sheet = page.getByRole('dialog', { name: source.title })
  await expect(sheet.getByRole('heading', { name: /原件版本/ })).toBeFocused()
  await expect(
    sheet.getByText('当前账号可查看版本与就绪版本的解析片段，下载原件和解析产物需要资产下载权限。')
  ).toBeVisible()
  await sheet.getByText('版本操作', { exact: true }).click()
  await expect(sheet.getByRole('button', { name: '下载原件', exact: true })).toBeDisabled()
  await expect(sheet.getByText('此版本暂无可下载的解析产物。')).toBeVisible()
  await expect(sheet.getByRole('button', { name: '预览解析片段', exact: true })).toBeEnabled()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    const versionPanel = sheet.getByRole('region', { name: /原件版本/ })
    expect(await versionPanel.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`source-readonly-${width}.png`), fullPage: true })
  }
  await sheet.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(versions).toBeFocused()
  empty = true
  await panel.getByRole('button', { name: '刷新资料', exact: true }).click()
  await expect(panel.getByText('当前知识库暂无资料。', { exact: true })).toBeVisible()
  await expect(panel.getByText('暂无资料，上传原件后开始整理。')).toHaveCount(0)
  expect(writes).toBe(0)
})

test('知识库放弃提示不能绕过在途和未知保存的关闭保护', async ({ page }, info) => {
  let pendingPatch: Route | undefined,
    current = { ...knowledge }
  await fixture(page, ['knowledge.read', 'knowledge.manage'], async (route, path) => {
    if (path !== `/knowledge-bases/${knowledge.id}`) return false
    if (route.request().method() === 'PATCH') {
      pendingPatch = route
      current = { ...current, ...route.request().postDataJSON(), revision: 2 }
    } else
      await route.fulfill(
        protocolResponse({ json: current, headers: { etag: `"${current.revision}"` } })
      )
    return true
  })
  await navigate(page, '我的知识库')
  const edit = page.getByRole('button', { name: '编辑知识库', exact: true })
  await edit.click()
  const dialog = page.getByRole('dialog', { name: '知识库详情' })
  await dialog.getByLabel('知识库名称', { exact: true }).fill('核对原保存后的名称')
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '放弃草稿并关闭' })).toBeVisible()
  await dialog.getByRole('button', { name: '保存知识库', exact: true }).click()
  await expect.poll(() => !!pendingPatch).toBe(true)
  await expect(dialog.getByRole('button', { name: '放弃草稿并关闭' })).toHaveCount(0)
  await dialog.press('Escape')
  await expect(dialog).toBeVisible()
  await pendingPatch!.fulfill(protocolResponse({ status: 503, json: { message: '保存回执丢失' } }))
  await expect(dialog.getByRole('alert')).toContainText('保存尚未确认')
  await expect(dialog.getByRole('button', { name: '关闭', exact: true })).toBeDisabled()
  await dialog.press('Escape')
  await expect(dialog).toBeVisible()
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`knowledge-unknown-save-${width}.png`) })
  }
  await dialog.getByRole('button', { name: '核对知识库保存结果' }).click()
  await expect(dialog.getByRole('status')).toContainText('已核对知识库保存结果')
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(edit).toBeFocused()
  await edit.click()
  await dialog.getByLabel('知识库名称', { exact: true }).fill('普通未保存草稿')
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await dialog.getByRole('button', { name: '放弃草稿并关闭' }).click()
  await expect(dialog).toHaveCount(0)
})

test('片段在途切换版本会读取新版本，旧响应不能释放新请求加载锁', async ({ page }, info) => {
  const sourceVersion = (n: number) => ({
    id: id(n),
    sourceId: source.id,
    version: n === 4 ? 1 : 2,
    assetId: id(5),
    assetName: '年度.md',
    state: 'ready',
    active: n !== 4,
    taskId: null,
    createdAt: now,
    parserSnapshot: null,
    parseArtifactAssetId: null,
    chunkerVersion: 'v1',
    chunkConfigVersion: 1,
    manifestHash: 'a'.repeat(64),
    failure: null,
  })
  const chunk = (n: number) => ({
    id: `chunk-${n}`,
    versionId: id(n),
    text: n === 4 ? '过期版本的正文' : '新版本的正文',
    page: 1,
    section: '经营',
    ocrConfidence: null,
    needsReview: false,
    location: {
      kind: 'paragraph',
      page: 1,
      section: '经营',
      sourcePart: '年度.md',
      structuralId: 'p1',
      startOffset: 0,
      endOffset: 7,
      bboxPt: null,
    },
    contentSha256: 'a'.repeat(64),
    generation: 1,
    chunkerVersion: 'v1',
    unitContext: '',
    mediaAssetId: null,
  })
  const held: Route[] = []
  await fixture(page, ['knowledge.read', 'source.read'], async (route, path) => {
    if (path === `/source-documents/${source.id}/versions`)
      await route.fulfill(protocolResponse({ json: list([sourceVersion(4), sourceVersion(81)]) }))
    else if (path.endsWith('/chunks')) held.push(route)
    else return false
    return true
  })
  const panel = await sources(page)
  await panel.getByRole('button', { name: '查看版本', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: source.title })
  const previews = sheet.getByRole('button', { name: '预览解析片段', exact: true })
  await previews.nth(0).click()
  await expect.poll(() => held.length).toBe(1)
  await previews.nth(1).click()
  await expect.poll(() => held.length).toBe(2)
  const preview = sheet.getByRole('region', { name: '解析片段预览' })
  const oldFinished = page.waitForEvent('requestfinished', {
    predicate: (request) => request === held[0]!.request(),
  })
  await held[0]!.fulfill(protocolResponse({ json: list([chunk(4)]) }))
  // 等旧响应处理完再检查，不能只验证响应发送前的瞬时加载状态。
  await oldFinished
  await page.evaluate(() => new Promise(requestAnimationFrame))
  await expect(preview).toHaveAttribute('aria-busy', 'true')
  await expect(preview.getByText('过期版本的正文', { exact: true })).toHaveCount(0)
  await held[1]!.fulfill(protocolResponse({ json: list([chunk(81)]) }))
  await expect(preview).toHaveAttribute('aria-busy', 'false')
  await expect(preview.getByText('新版本的正文', { exact: true })).toBeVisible()
  await expect(preview.getByRole('heading', { level: 3 })).toBeFocused()
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    await preview.scrollIntoViewIfNeeded()
    await page.screenshot({ path: info.outputPath(`source-version-switch-${width}.png`) })
  }
  await preview.getByRole('button', { name: '关闭片段预览' }).click()
  await sheet.getByRole('button', { name: '关闭', exact: true }).click()
  // 页面按key重建可绕过组件的watch分支，另复用同一实例验证其版本更新契约。
  await page.evaluate(
    async ({ sourceId, first, second }) => {
      const vuePath = '/node_modules/.vite/deps/vue.js'
      const componentPath = '/src/modules/knowledge/SourceChunkPreview.vue'
      const { createApp, h, ref } = await import(vuePath)
      const { default: Component } = await import(componentPath)
      const host = document.createElement('div')
      host.className = 'chunk-reuse'
      document.body.append(host)
      const version = ref(first)
      createApp({
        render: () =>
          h('div', [
            h(
              'button',
              {
                onClick: () => {
                  version.value = second
                },
              },
              '复用实例切换版本'
            ),
            h(Component, { sourceId, version: version.value, workspaceId: null }),
          ]),
      }).mount(host)
    },
    { sourceId: source.id, first: sourceVersion(4), second: sourceVersion(81) }
  )
  await expect.poll(() => held.length).toBe(3)
  await page.getByRole('button', { name: '复用实例切换版本' }).evaluate((button) => button.click())
  await expect.poll(() => held.length).toBe(4)
  await held[2]!.fulfill(protocolResponse({ json: list([chunk(4)]) }))
  await held[3]!.fulfill(protocolResponse({ json: list([chunk(81)]) }))
  const reused = page.locator('.chunk-reuse').getByRole('region', { name: '解析片段预览' })
  await expect(reused).toHaveAttribute('aria-busy', 'false')
  await expect(reused.getByText('新版本的正文', { exact: true })).toBeVisible()
  await expect(reused.getByText('过期版本的正文', { exact: true })).toHaveCount(0)
})

test('首次知识库读取失败重试初始化说明，已有草稿保留，撤权清除内容', async ({ page }) => {
  let reads = 0,
    denied = false
  await fixture(page, ['knowledge.read', 'knowledge.manage'], async (route, path) => {
    if (path !== `/knowledge-bases/${knowledge.id}`) return false
    if (++reads === 1 || denied) {
      await route.fulfill(
        protocolResponse({
          status: denied ? 403 : 503,
          json: { message: denied ? '访问撤销' : '首次读取失败' },
        })
      )
      return true
    }
    await route.fulfill(protocolResponse({ json: knowledge, headers: { etag: '"1"' } }))
    return true
  })
  await navigate(page, '我的知识库')
  await page.getByRole('button', { name: '编辑知识库', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('首次读取失败')
  const retry = page.getByRole('button', { name: '读取当前知识库并保留草稿' })
  await retry.click()
  await expect(page.getByLabel('知识库说明', { exact: true })).toHaveValue(knowledge.description)
  await expect(page.getByLabel('知识库名称', { exact: true })).toHaveAttribute('maxlength', '120')
  await page.getByLabel('知识库名称', { exact: true }).fill('用户草稿')
  await page.getByLabel('知识库说明', { exact: true }).fill('')
  await page.getByRole('button', { name: '保存知识库', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('不支持清空已有知识库说明')
  await page.getByLabel('知识库说明', { exact: true }).fill(knowledge.description)
  await retry.click()
  await expect(page.getByLabel('知识库名称', { exact: true })).toHaveValue('用户草稿')
  denied = true
  await retry.click()
  await expect(page.getByLabel('知识库说明', { exact: true })).toHaveValue('')
  await expect(page.getByLabel('知识库名称', { exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '保存知识库', exact: true })).toHaveCount(0)
})

test('未知知识库创建刷新后恢复原正文和原键，退出清理恢复记录', async ({ page }) => {
  const keys: string[] = [],
    bodies: unknown[] = []
  await fixture(page, ['knowledge.read', 'knowledge.create'], async (route, path) => {
    if (path === '/auth/logout') {
      await route.fulfill(
        protocolResponse({ json: { localSessionRevoked: true, endSessionUrl: null } })
      )
      return true
    }
    if (path !== '/knowledge-bases' || route.request().method() !== 'POST') return false
    keys.push(route.request().headers()['idempotency-key']!)
    bodies.push(route.request().postDataJSON())
    await route.fulfill(protocolResponse({ status: 503, json: { message: '创建回执丢失' } }))
    return true
  })
  await navigate(page, '我的知识库')
  await page.getByRole('button', { name: '＋ 新建知识库', exact: true }).click()
  await page.getByLabel('知识库名称', { exact: true }).fill('唯一创建')
  await page.getByLabel('知识库说明', { exact: true }).fill('必须保留的说明')
  await page.getByRole('button', { name: '创建知识库', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对知识库保存结果' })).toBeVisible()
  await page.reload()
  await navigate(page, '我的知识库')
  await page.getByRole('button', { name: '＋ 新建知识库', exact: true }).click()
  await expect(page.getByLabel('知识库说明', { exact: true })).toHaveValue('必须保留的说明')
  await expect(page.getByRole('button', { name: '创建知识库', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '核对知识库保存结果' }).click()
  await expect.poll(() => keys.length).toBe(2)
  expect(keys[1]).toBe(keys[0])
  expect(bodies[1]).toEqual(bodies[0])
  // 未知创建保持模态关闭保护；刷新退出编辑后仍保留原请求，登出必须清理这份记录。
  await page.reload()
  await expect(page.getByRole('heading', { name: '知识库', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
  await expect
    .poll(() =>
      page.evaluate(
        (storageKey) => Object.keys(sessionStorage).filter((k) => k.startsWith(storageKey)),
        fixtureRecoveryKey('aippt:knowledge-create:')
      )
    )
    .toEqual([])
})

test('知识库创建HTTP408保留原键，刷新后核对只接受同一份创建', async ({ page }) => {
  const requests: { key: string | undefined; body: unknown }[] = []
  await fixture(page, ['knowledge.read', 'knowledge.create'], async (route, path) => {
    if (path !== '/knowledge-bases' || route.request().method() !== 'POST') return false
    expect(publicValidator.check('KnowledgeInput', route.request().postDataJSON())).toEqual([])
    requests.push({
      key: route.request().headers()['idempotency-key'],
      body: route.request().postDataJSON(),
    })
    await route.fulfill(
      protocolResponse(
        requests.length === 1
          ? { status: 408, json: { code: 'REQUEST_TIMEOUT', message: '创建回执超时' } }
          : {
              status: 201,
              json: { ...knowledge, description: '', ...(requests[0]!.body as object) },
              headers: { etag: '"1"' },
            }
      )
    )
    return true
  })
  await navigate(page, '我的知识库')
  await page.getByRole('button', { name: '＋ 新建知识库', exact: true }).click()
  await page.getByLabel('知识库名称', { exact: true }).fill('超时只创建一份')
  await page.getByRole('button', { name: '创建知识库', exact: true }).click()
  await expect(page.getByRole('button', { name: '创建知识库', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '核对知识库保存结果' })).toBeVisible()
  await page.reload()
  await navigate(page, '我的知识库')
  await page.getByRole('button', { name: '＋ 新建知识库', exact: true }).click()
  await expect(page.getByLabel('知识库名称', { exact: true })).toHaveValue('超时只创建一份')
  await page.getByRole('button', { name: '核对知识库保存结果' }).click()
  await expect(page.getByRole('dialog', { name: '新建知识库' })).toHaveCount(0)
  expect(requests).toHaveLength(2)
  expect(requests[0]!.key).toBeTruthy()
  expect(requests[1]).toEqual(requests[0])
})

test('检索首次策略冲突解除表单锁定，HTTP408核对保留原键和原策略', async ({ page }) => {
  const deck = {
    id: id(8),
    ownerId: id(1),
    workspaceId: null,
    title: '来源策略会变化的文稿',
    revision: 1,
    status: 'draft',
    currentVersionId: null,
    templateVersionId: null,
    favorite: false,
    updatedAt: now,
    trashedAt: null,
  }
  let policyVersion = 1,
    policyReads = 0
  const requests: { key: string | undefined; body: unknown }[] = []
  await fixture(
    page,
    ['knowledge.read', 'source.read', 'source.search', 'deck.read'],
    async (route, path) => {
      if (path === '/decks') {
        await route.fulfill(protocolResponse({ json: list([deck]) }))
        return true
      }
      if (path === `/decks/${deck.id}/source-policy`) {
        policyReads++
        await route.fulfill(
          protocolResponse({
            json: {
              deckId: deck.id,
              version: policyVersion,
              revision: policyVersion,
              affectedCitationCount: 0,
              policy: {
                mode: 'selected_only',
                knowledgeBaseIds: [knowledge.id],
                sourceVersionIds: [],
                webSearch: false,
                imageSearch: false,
                knowledgeBaseImages: false,
                priority: ['knowledge'],
              },
            },
          })
        )
        return true
      }
      if (path !== '/searches') return false
      requests.push({
        key: route.request().headers()['idempotency-key'],
        body: route.request().postDataJSON(),
      })
      if (requests.length === 1) {
        policyVersion = 2
        await route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'SOURCE_POLICY_CHANGED', message: '来源策略已变化，请重新读取' },
          })
        )
      } else if (requests.length === 3) {
        await route.fulfill(
          protocolResponse({
            status: 412,
            json: { code: 'SOURCE_POLICY_CHANGED', message: '原检索结果仍需核对' },
          })
        )
      } else {
        await route.fulfill(
          protocolResponse({
            status: 408,
            json: { code: 'REQUEST_TIMEOUT', message: '检索回执超时' },
          })
        )
      }
      return true
    }
  )
  const panel = await sources(page)
  await panel.getByRole('tab', { name: '检索测试', exact: true }).click()
  const trial = panel.getByRole('region', { name: '来源检索试用' })
  await chooseSelectOption(page, trial, '检索文稿', deck.title)
  await trial.getByLabel('检索关键词', { exact: true }).fill('收入')
  await trial.getByRole('button', { name: '试用检索', exact: true }).click()
  await expect(trial.getByRole('alert')).toContainText('来源策略已变化')
  await expect(trial.getByLabel('检索关键词', { exact: true })).toBeEnabled()
  await expect(trial.getByRole('button', { name: '核对原检索请求' })).toHaveCount(0)
  await trial.getByRole('button', { name: '试用检索', exact: true }).click()
  await expect(trial.getByRole('alert')).toContainText('检索回执超时')
  await expect(trial.getByLabel('检索关键词', { exact: true })).toBeDisabled()
  await expect(panel.getByRole('button', { name: '查看知识库设置', exact: true })).toBeDisabled()
  await expect(page.getByLabel('知识库范围', { exact: true })).toBeDisabled()
  await panel.getByRole('tab', { name: '文档', exact: true }).click()
  await panel.getByRole('tab', { name: '检索测试', exact: true }).click()
  await expect(trial.getByRole('button', { name: '核对原检索请求' })).toBeVisible()
  expect(requests[1]!.key).not.toBe(requests[0]!.key)
  expect((requests[1]!.body as { sourcePolicyVersion: number }).sourcePolicyVersion).toBe(2)
  await trial.getByRole('button', { name: '核对原检索请求' }).click()
  await expect.poll(() => requests.length).toBe(3)
  expect(requests[2]).toEqual(requests[1])
  await expect(trial.getByRole('alert')).toContainText('原检索结果仍需核对')
  await expect(trial.getByLabel('检索关键词', { exact: true })).toBeDisabled()
  await trial.getByRole('button', { name: '核对原检索请求' }).click()
  await expect.poll(() => requests.length).toBe(4)
  expect(requests[3]).toEqual(requests[1])
  expect(policyReads).toBe(2)
})

test('切换资料及关闭版本列表清除原解析片段，迟到版本响应不串入新资料', async ({ page }) => {
  const other = { ...source, id: id(80), title: '另一份资料', currentVersionId: id(81) }
  const sourceVersion = (sourceId: string, versionId: string) => ({
    id: versionId,
    sourceId,
    version: 1,
    assetId: id(5),
    assetName: '年度.md',
    state: 'ready',
    active: true,
    taskId: null,
    createdAt: now,
    parserSnapshot: null,
    parseArtifactAssetId: null,
    chunkerVersion: 'v1',
    chunkConfigVersion: 1,
    manifestHash: 'a'.repeat(64),
    failure: null,
  })
  let delayOther = false,
    pendingRoute: Route | undefined
  await fixture(page, ['knowledge.read', 'source.read'], async (route, path) => {
    if (path.endsWith('/documents')) {
      await route.fulfill(protocolResponse({ json: list([source, other]) }))
    } else if (path === `/source-documents/${source.id}/versions`) {
      await route.fulfill(
        protocolResponse({ json: list([sourceVersion(source.id, source.currentVersionId)]) })
      )
    } else if (path === `/source-documents/${other.id}/versions`) {
      if (delayOther) pendingRoute = route
      else
        await route.fulfill(
          protocolResponse({ json: list([sourceVersion(other.id, other.currentVersionId)]) })
        )
    } else if (path.endsWith('/chunks')) {
      await route.fulfill(
        protocolResponse({
          json: list([
            {
              id: 'original-chunk',
              versionId: source.currentVersionId,
              text: '仅属于第一份资料的正文',
              page: 1,
              section: '第一份资料',
              ocrConfidence: null,
              needsReview: false,
              location: {
                kind: 'paragraph',
                page: 1,
                section: '第一份资料',
                sourcePart: '年度.md',
                structuralId: 'p1',
                startOffset: 0,
                endOffset: 12,
                bboxPt: null,
              },
              contentSha256: 'a'.repeat(64),
              generation: 1,
              chunkerVersion: 'v1',
              unitContext: '',
              mediaAssetId: null,
            },
          ]),
        })
      )
    } else return false
    return true
  })
  const panel = await sources(page)
  const first = panel.getByRole('row').filter({ hasText: source.title })
  const second = panel.getByRole('row').filter({ hasText: other.title })
  await first.getByRole('button', { name: '查看版本', exact: true }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: '预览解析片段' }).click()
  await expect(sheet.getByText('仅属于第一份资料的正文', { exact: true })).toBeVisible()
  delayOther = true
  await sheet.getByRole('button', { name: '关闭', exact: true }).click()
  await second.getByRole('button', { name: '查看版本', exact: true }).click()
  await expect.poll(() => !!pendingRoute).toBe(true)
  await expect(sheet.getByRole('region', { name: '解析片段预览' })).toHaveCount(0)
  await sheet.getByRole('button', { name: '关闭', exact: true }).click()
  await pendingRoute!.fulfill(
    protocolResponse({ json: list([sourceVersion(other.id, other.currentVersionId)]) })
  )
  await expect(first.getByRole('button', { name: '查看版本', exact: true })).toBeEnabled()
  await first.getByRole('button', { name: '查看版本', exact: true }).click()
  await expect(sheet.getByRole('region', { name: '解析片段预览' })).toHaveCount(0)
  await expect(sheet.getByRole('row').filter({ hasText: '第 1 版' })).toHaveCount(1)
  await sheet.getByRole('button', { name: '预览解析片段' }).click()
  await expect(sheet.getByText('仅属于第一份资料的正文', { exact: true })).toBeVisible()
  await sheet.getByRole('button', { name: '关闭', exact: true }).click()
  await first.getByRole('button', { name: '查看版本', exact: true }).click()
  await expect(sheet.getByRole('region', { name: '解析片段预览' })).toHaveCount(0)
})

test('资料条件变化失败清空快照，状态和类型传到接口，索引管理不依赖上传', async ({ page }) => {
  let last = new URLSearchParams(),
    modelRead = false
  await fixture(
    page,
    ['knowledge.read', 'knowledge.manage', 'source.read', 'asset.read'],
    async (route, path, url) => {
      if (path === '/ai/features/embedding') {
        modelRead = true
        await route.fulfill(protocolResponse({ status: 403, json: { message: '模型未授权' } }))
        return true
      }
      if (!path.endsWith('/documents')) return false
      last = url.searchParams
      if (last.get('query'))
        await route.fulfill(protocolResponse({ status: 503, json: { message: '筛选失败' } }))
      else
        await route.fulfill(
          protocolResponse({
            json: list(
              [{ ...source, title: last.has('cursor') ? '第二页资料' : '第一页资料' }],
              last.has('cursor') ? null : 'next'
            ),
          })
        )
      return true
    }
  )
  const panel = await sources(page)
  // 索引与可用模型在第一次打开页签时才读取。
  expect(modelRead).toBe(false)
  await panel.getByRole('tab', { name: '索引与模型', exact: true }).click()
  await expect.poll(() => modelRead).toBe(true)
  await expect(panel.getByRole('button', { name: '完整重建索引' })).toBeVisible()
  await panel.getByRole('tab', { name: '文档', exact: true }).click()
  await panel.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(panel.getByText('第二页资料', { exact: true })).toBeVisible()
  await panel.getByLabel('搜索资料', { exact: true }).fill(' 年度 ')
  await chooseSelectOption(page, panel, '资料状态', '解析失败')
  await chooseSelectOption(page, panel, '文件类型', 'PDF')
  await panel.getByRole('button', { name: '查询资料', exact: true }).click()
  await expect(panel.getByText('第二页资料', { exact: true })).toHaveCount(0)
  expect(last.get('query')).toBe('年度')
  expect(last.get('state')).toBe('failed')
  expect(last.get('fileType')).toBe('pdf')
  expect(last.has('cursor')).toBe(false)
  const pager = panel.locator('.cursor-pager:has(#sourcedocuments-page-size)')
  await expect(panel.getByText('筛选失败', { exact: true })).toBeVisible()
  await expect(pager).toHaveCount(0)
  await panel.getByLabel('搜索资料', { exact: true }).focus()
  await panel.getByRole('button', { name: '清空输入', exact: true }).click()
  await expect(panel.getByText('第一页资料', { exact: true })).toBeVisible()
  await expect(pager.locator('.cursor-pager-summary')).toContainText('第 1 页')
  expect(last.get('query')).toBe('')
  expect(last.get('state')).toBe('failed')
  expect(last.get('fileType')).toBe('pdf')
  await panel.getByRole('button', { name: '清除筛选', exact: true }).click()
  await expect.poll(() => last.has('state') || last.has('fileType')).toBe(false)
})

test('模板和定时首次故障不显示空库，定时撤权清除旧列表及分页', async ({ page }, info) => {
  let status = 503
  await fixture(
    page,
    ['template.read', 'schedule.read', 'schedule.manage', 'deck.read'],
    async (route, path) => {
      if (path === '/templates') {
        await route.fulfill(protocolResponse({ status: 503, json: { message: '模板故障' } }))
        return true
      }
      if (path === '/schedules') {
        await route.fulfill(
          protocolResponse(
            status === 200
              ? { json: list([rule], 'next') }
              : { status, json: { message: '定时故障' } }
          )
        )
        return true
      }
      return false
    }
  )
  await navigate(page, '模板与布局')
  await expect(page.getByText('当前暂无可用模板。', { exact: true })).toHaveCount(0)
  await navigate(page, '定时任务')
  const panel = page.getByRole('region', { name: '定时任务', exact: true })
  await expect(panel.getByText('定时故障', { exact: true })).toBeVisible()
  await expect(
    panel.getByText('暂无定时任务。选择文稿，安排定期生成或内容检查。', { exact: true })
  ).toHaveCount(0)
  status = 200
  await panel.getByRole('button', { name: '刷新列表', exact: true }).click()
  await expect(panel.getByText(rule.name, { exact: true })).toBeVisible()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`schedule-issues-${width}.png`), fullPage: true })
  }
  status = 403
  await panel.getByRole('button', { name: '刷新列表', exact: true }).click()
  await expect(panel.getByText(rule.name, { exact: true })).toHaveCount(0)
  await expect(panel.locator('.cursor-pager')).toHaveCount(0)
})

test('模板21个版本可达，分页及卡片切换保持身份，停用原ETag核对，草稿原键重放', async ({
  page,
}, info) => {
  let current = { ...template },
    writes = 0,
    draftKey = '',
    drafts = 0
  await fixture(page, ['template.read', 'template.manage'], async (route, path, url) => {
    if (path === `/templates/${template.id}`) {
      await route.fulfill(
        protocolResponse({ json: current, headers: { etag: `"${current.revision}"` } })
      )
      return true
    }
    if (path === `/templates/${template.id}/deactivation`) {
      expect(route.request().headers()['if-match']).toBe('"1"')
      writes++
      current = { ...current, status: 'inactive', revision: 2 }
      await route.abort()
      return true
    }
    if (path === `/templates/${template.id}/versions`) {
      if (route.request().method() === 'POST') {
        drafts++
        const key = route.request().headers()['idempotency-key']!
        if (!draftKey) draftKey = key
        expect(key).toBe(draftKey)
        if (drafts === 1) await route.abort()
        else
          await route.fulfill(
            protocolResponse({
              status: 202,
              json: {
                requestId: id(90),
                resourceId: id(91),
                taskId: id(90),
                statusUrl: `/api/v1/tasks/${id(90)}`,
                resourceUrl: `/api/v1/template-versions/${id(91)}`,
              },
            })
          )
      } else
        await route.fulfill(
          protocolResponse({
            json: list(
              url.searchParams.has('cursor')
                ? [version(40)]
                : Array.from({ length: 20 }, (_, i) => version(20 + i)),
              url.searchParams.has('cursor') ? null : 'next-versions'
            ),
          })
        )
      return true
    }
    if (path === '/templates') {
      await route.fulfill(
        protocolResponse({
          json: list([current], url.searchParams.has('cursor') ? null : 'next-template'),
        })
      )
      return true
    }
    return false
  })
  await navigate(page, '模板与布局')
  await expect(page.getByRole('combobox', { name: '每页条数', exact: true }).last()).toHaveText(
    '10 条'
  )
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(page.getByText(/第 2 页/)).toBeVisible()
  await page.getByRole('button', { name: '上一页', exact: true }).click()
  await page.getByRole('button', { name: '卡片', exact: true }).click()
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  await page.getByRole('button', { name: '加载更多模板版本' }).click()
  const lastVersion = page.getByRole('row').filter({ hasText: id(40) })
  const versionTrigger = lastVersion.getByRole('button', { name: '版本编号', exact: true })
  await versionTrigger.click()
  await expect(versionTrigger).toHaveAttribute('aria-expanded', 'true')
  await expect(lastVersion).toContainText(id(40))
  await page.getByText('共享与模板管理', { exact: true }).click()
  await page.getByRole('button', { name: '从发布版建立新草稿' }).click()
  await page.getByRole('button', { name: '核对原模板操作' }).click()
  await expect.poll(() => drafts).toBe(2)
  await page.getByRole('button', { name: '停用模板', exact: true }).click()
  await page.getByRole('button', { name: '核对原模板操作' }).click()
  await expect(page.getByRole('button', { name: '停用模板', exact: true })).toBeDisabled()
  expect(writes).toBe(1)
  await page.getByRole('button', { name: '返回模板列表', exact: true }).click()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(
      (await page.locator('.catalog-cards article').first().boundingBox())!.width
    ).toBeLessThan(500)
    await page.screenshot({ path: info.outputPath(`template-issues-${width}.png`), fullPage: true })
  }
})

test('逐文件上传拒绝非法原件后继续Markdown长扩展名，同名不覆盖并逐项反馈', async ({
  page,
}, info) => {
  const inputs: unknown[] = []
  await fixture(
    page,
    ['knowledge.read', 'source.read', 'source.manage', 'asset.create', 'asset.owner', 'asset.read'],
    async (route, path) => {
      if (path === '/uploads') {
        const input = route.request().postDataJSON()
        inputs.push(input)
        expect(input.mimeType).toBe('text/markdown')
        await route.fulfill(
          protocolResponse({
            json: {
              id: id(50 + inputs.length),
              status: 'ready',
              expiresAt: now,
              parts: [],
              assetId: id(50 + inputs.length),
              purpose: 'source',
              revision: 1,
              taskId: null,
              failure: null,
              configVersion: 1,
              actualSha256: input.sha256,
              pagePreview: null,
            },
          })
        )
        return true
      }
      if (path.endsWith('/documents') && route.request().method() === 'POST') {
        await route.fulfill(
          protocolResponse({
            status: 202,
            json: {
              requestId: id(70),
              resourceId: id(71),
              taskId: id(70),
              statusUrl: `/api/v1/tasks/${id(70)}`,
              resourceUrl: `/api/v1/source-documents/${id(71)}`,
            },
          })
        )
        return true
      }
      return false
    }
  )
  const panel = await sources(page)
  await panel.getByRole('button', { name: '＋ 添加文档', exact: true }).click()
  const uploadDialog = page.getByRole('dialog', { name: '添加文档', exact: true })
  await uploadDialog.getByLabel('原件文件').setInputFiles([
    { name: '坏文件.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('invalid') },
    { name: '同名.MARKDOWN', mimeType: 'text/markdown', buffer: Buffer.from('# 合法资料') },
    { name: '同名.MARKDOWN', mimeType: 'text/markdown', buffer: Buffer.from('# 另一份') },
  ])
  await uploadDialog.getByRole('button', { name: '上传资料', exact: true }).click()
  const results = uploadDialog.getByRole('list', { name: '逐文件上传结果' })
  await expect(results.getByText(/不支持的原件格式/)).toBeVisible()
  await expect(results.getByText(/解析已受理/)).toHaveCount(2)
  expect(inputs).toHaveLength(2)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`source-queue-${width}.png`), fullPage: true })
  }
})

test('解析预览读取确切版本并定位，检索试用区分空结果、降级、失败及撤权', async ({ page }, info) => {
  const sourceVersion = {
    id: id(4),
    sourceId: id(3),
    version: 1,
    assetId: id(5),
    assetName: '年度.md',
    state: 'ready',
    active: true,
    taskId: null,
    createdAt: now,
    parserSnapshot: null,
    parseArtifactAssetId: null,
    chunkerVersion: 'v1',
    chunkConfigVersion: 1,
    manifestHash: 'a'.repeat(64),
    failure: null,
  }
  const deck = {
    id: id(8),
    ownerId: id(1),
    workspaceId: null,
    title: '年度文稿',
    revision: 1,
    status: 'draft',
    currentVersionId: null,
    templateVersionId: null,
    favorite: false,
    updatedAt: now,
    trashedAt: null,
  }
  const location = {
    kind: 'paragraph',
    page: 3,
    section: '经营分析',
    sourcePart: '年度.md',
    structuralId: 'p1',
    startOffset: 0,
    endOffset: 6,
    bboxPt: null,
  }
  const chunk = {
    id: 'chunk-1',
    versionId: id(4),
    text: '收入100万元',
    page: 3,
    section: '经营分析',
    ocrConfidence: 0.7,
    needsReview: true,
    location,
    contentSha256: 'a'.repeat(64),
    generation: 1,
    chunkerVersion: 'v1',
    unitContext: '万元',
    mediaAssetId: null,
  }
  const policy = {
    deckId: id(8),
    version: 1,
    revision: 1,
    affectedCitationCount: 0,
    policy: {
      mode: 'selected_only',
      knowledgeBaseIds: [knowledge.id],
      sourceVersionIds: [],
      webSearch: false,
      imageSearch: false,
      knowledgeBaseImages: false,
      priority: ['knowledge'],
    },
  }
  let outcome = 'empty',
    denied = false,
    chunkDenied = false,
    searchCalls = 0,
    searchKind: 'knowledge' | 'web' = 'knowledge'
  expect(publicValidator.check('SourceChunk', chunk)).toEqual([])
  await fixture(
    page,
    ['knowledge.read', 'source.read', 'source.search', 'deck.read'],
    async (route, path) => {
      if (path === `/source-documents/${id(3)}/versions`) {
        await route.fulfill(protocolResponse({ json: list([sourceVersion]) }))
        return true
      }
      if (path === `/source-documents/${id(3)}/versions/${id(4)}/chunks`) {
        await route.fulfill(
          protocolResponse(
            chunkDenied
              ? { status: 403, json: { message: '片段访问已撤销' } }
              : { json: list([chunk]) }
          )
        )
        return true
      }
      if (path === '/decks') {
        await route.fulfill(protocolResponse({ json: list([deck]) }))
        return true
      }
      if (path === `/decks/${id(8)}/source-policy`) {
        await route.fulfill(protocolResponse({ json: policy }))
        return true
      }
      if (path === '/searches') {
        searchCalls++
        expect(route.request().postDataJSON()).toMatchObject({
          deckId: id(8),
          query: '收入',
          kind: searchKind,
          sourcePolicyVersion: 1,
          limit: 10,
        })
        await route.fulfill(
          protocolResponse({
            status: 202,
            json: {
              requestId: id(60),
              resourceId: id(60),
              taskId: id(60),
              statusUrl: `/api/v1/tasks/${id(60)}`,
              resourceUrl: `/api/v1/searches/${id(60)}`,
            },
          })
        )
        return true
      }
      if (path === `/searches/${id(60)}`) {
        const result = {
          id: id(60),
          taskId: id(60),
          status:
            outcome === 'unavailable' ? 'failed' : outcome === 'matched' ? 'partial' : 'completed',
          sourcePolicyVersion: 1,
          hits:
            outcome === 'matched'
              ? [
                  {
                    id: id(61),
                    kind: searchKind === 'web' ? 'web' : 'source',
                    title: searchKind === 'web' ? '公开统计资料' : '年度报告',
                    excerpt: searchKind === 'web' ? '公开来源显示收入持续增长' : '收入100万元',
                    ...(searchKind === 'web'
                      ? { url: 'https://example.org/facts', location: '正文' }
                      : {
                          sourceVersionId: id(4),
                          location: '第3页 · 经营分析',
                        }),
                    sourceChunkId: searchKind === 'web' ? null : 'chunk-1',
                    generation: searchKind === 'web' ? null : 1,
                    licenseStatus: 'unknown',
                    locationDetail: location,
                    licenseSnapshot: null,
                    autoUseEligible: false,
                    retrievalStages: [searchKind === 'web' ? 'web' : 'lexical'],
                    providerRequestId: null,
                    fetchedAt: now,
                    permissionVersion: 1,
                  },
                ]
              : [],
          warnings: [],
          degradedStages: outcome === 'matched' ? ['vector'] : [],
          aiInvocationIds: [],
          executionSnapshot: {
            deckId: id(8),
            permissionVersion: 1,
            retrieverVersion: 'v1',
            configVersion: 1,
            configHash: 'a'.repeat(64),
            indexIds: [],
            sourceVersionIds: [id(4)],
            modelSnapshots: [],
          },
          outcome,
          failure:
            outcome === 'unavailable'
              ? {
                  stage: 'lexical',
                  code: 'SEARCH_FAILED',
                  retryable: true,
                  message: '检索服务失败',
                }
              : null,
        }
        expect(publicValidator.check('SearchResult', result)).toEqual([])
        await route.fulfill(
          protocolResponse(
            denied ? { status: 403, json: { message: '检索授权已撤销' } } : { json: result }
          )
        )
        return true
      }
      return false
    }
  )
  const panel = await sources(page)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.evaluate(() => window.scrollTo(0, 0))
    const nav = await page.getByRole('navigation', { name: '主工作区' }).boundingBox()
    const heading = await panel.locator('.source-workspace-heading').boundingBox()
    const content = await panel.locator('.source-workspace-content').boundingBox()
    expect(nav && heading && content).toBeTruthy()
    expect(nav!.x + nav!.width).toBeLessThan(heading!.x)
    expect(heading!.y + heading!.height).toBeLessThan(content!.y)
    expect(Math.abs(heading!.x - content!.x)).toBeLessThanOrEqual(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`knowledge-workspace-${width}.png`) })
    await expect(panel.locator('.source-workspace-heading')).toContainText(knowledge.description)
    await expect(panel.getByRole('tab', { name: '文档', exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  }
  await panel.getByRole('button', { name: '查看版本', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: source.title })
  await sheet.getByRole('button', { name: '预览解析片段' }).click()
  const preview = sheet.getByRole('region', { name: '解析片段预览' })
  await expect(preview.getByText('收入100万元', { exact: true })).toBeVisible()
  await expect(preview.getByRole('heading', { name: '第 3 页 · 经营分析' })).toBeVisible()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`source-chunks-${width}.png`), fullPage: true })
  }
  chunkDenied = true
  await preview.getByRole('button', { name: '关闭片段预览' }).click()
  await sheet.getByRole('button', { name: '预览解析片段' }).click()
  // 撤权后版本区连同片段预览一起收起，原因留在工作区顶部。
  await expect(preview).toHaveCount(0)
  await expect(panel.getByRole('alert')).toContainText('访问已撤销')
  await expect(panel.getByText('收入100万元', { exact: true })).toHaveCount(0)
  // 撤权会收起资料工作区；恢复读取后重新加载资料，检索页签才会回来。
  chunkDenied = false
  await panel.getByRole('tab', { name: '文档', exact: true }).click()
  await panel.getByRole('button', { name: '刷新资料', exact: true }).click()
  await expect(panel.getByRole('alert')).toHaveCount(0)
  await panel.getByRole('tab', { name: '检索测试', exact: true }).click()
  const trial = panel.getByRole('region', { name: '来源检索试用' })
  await chooseSelectOption(page, trial, '检索文稿', '年度文稿')
  await trial.getByLabel('检索关键词', { exact: true }).fill(' 收入 ')
  await trial.getByRole('button', { name: '试用检索' }).click()
  await expect(trial.getByText('当前来源没有匹配内容。', { exact: true })).toBeVisible()
  await trial.getByRole('button', { name: '重新检索' }).click()
  outcome = 'matched'
  await trial.getByRole('button', { name: '试用检索' }).click()
  await expect(trial.getByText('收入100万元', { exact: true })).toBeVisible()
  await expect(trial.getByText(/部分检索阶段降级/)).toBeVisible()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`source-preview-search-${width}.png`),
      fullPage: true,
    })
  }
  denied = true
  await trial.getByRole('button', { name: '刷新检索结果' }).click()
  await expect(trial.getByRole('alert')).toContainText('检索授权已撤销')
  await expect(trial.getByText('收入100万元', { exact: true })).toHaveCount(0)
  denied = false
  outcome = 'unavailable'
  await trial.getByRole('button', { name: '刷新检索结果' }).click()
  await expect(trial.getByRole('alert')).toContainText('检索服务失败')
  expect(searchCalls).toBe(2)
  // 网页事实检索沿同一来源策略入口受控开放，并展示可核对的网页来源元数据。
  denied = false
  outcome = 'matched'
  searchKind = 'web'
  policy.policy.mode = 'mixed'
  policy.policy.webSearch = true
  await trial.getByRole('button', { name: '重新检索' }).click()
  await chooseSelectOption(page, trial, '检索文稿', '年度文稿')
  await chooseSelectOption(page, trial, '检索渠道', '网页事实资料')
  await trial.getByRole('button', { name: '试用检索' }).click()
  await expect(trial.getByText('公开统计资料', { exact: true })).toBeVisible()
  await expect(trial.getByRole('link', { name: '打开网页来源' })).toHaveAttribute(
    'href',
    'https://example.org/facts'
  )
  await expect(trial.getByText(/许可 未知/)).toBeVisible()
})

test('资料关联任务不在首批列表也能查看确切详情，已清理任务明确提示', async ({ page }) => {
  let gone = false
  const task = {
    id: id(70),
    ownerId: id(1),
    workspaceId: null,
    deckId: null,
    capability: 'source.parse',
    state: 'running',
    revision: 1,
    planVersion: 1,
    attemptNumber: 1,
    progress: {
      phase: 'parse',
      completedUnits: 0,
      totalUnits: 1,
      message: '正在解析年度资料',
      pageProgress: null,
    },
    waitReason: null,
    checkpoint: null,
    allowedActions: [],
    resultResourceUrl: null,
    eventCursor: 'cursor',
    error: null,
    createdAt: now,
    updatedAt: now,
    controlEpoch: 0,
    runtimeEpoch: 0,
    handlerVersion: 'v1',
    inputSchemaVersion: 1,
    waitEpisode: null,
    stepsUrl: `/api/v1/tasks/${id(70)}/steps`,
    scope: 'personal',
    result: null,
    controlReceipts: [],
  }
  expect(publicValidator.check('Task', task)).toEqual([])
  await fixture(page, ['knowledge.read', 'source.read', 'task.read'], async (route, path) => {
    if (path.endsWith('/documents')) {
      await route.fulfill(protocolResponse({ json: list([{ ...source, activeTaskId: id(70) }]) }))
      return true
    }
    if (path === `/tasks/${id(70)}`) {
      await route.fulfill(
        protocolResponse(gone ? { status: 404, json: { message: '任务已清理' } } : { json: task })
      )
      return true
    }
    if (path.endsWith('/events')) {
      await route.fulfill(protocolResponse({ contentType: 'text/event-stream', body: '' }))
      return true
    }
    return false
  })
  const panel = await sources(page)
  await panel.getByRole('button', { name: '查看解析任务' }).click()
  const taskDialog = page.getByRole('dialog', { name: '关联任务详情' })
  // 诊断按需展开，关联任务的身份和尝试信息仍可通过原生键盘入口核对。
  await taskDialog.getByText('执行诊断与检查点', { exact: true }).click()
  await expect(taskDialog.getByText('当前任务尝试', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: '关闭任务详情' }).click()
  await expect(panel.getByRole('button', { name: '查看解析任务' })).toBeFocused()
  gone = true
  await panel.getByRole('button', { name: '查看解析任务' }).click()
  await expect(panel.getByText('关联任务已清理或不可访问', { exact: true })).toBeVisible()
})

test('知识库目录分页保留身份、说明及管理入口', async ({ page }, info) => {
  const queries: URLSearchParams[] = []
  await fixture(
    page,
    ['knowledge.read', 'knowledge.manage', 'source.read'],
    async (route, path, url) => {
      if (path !== '/knowledge-bases') return false
      queries.push(url.searchParams)
      await route.fulfill(
        protocolResponse({
          json: list(
            [
              {
                ...knowledge,
                name: url.searchParams.has('cursor') ? '下一页知识库' : knowledge.name,
              },
            ],
            url.searchParams.has('cursor') ? null : 'next'
          ),
        })
      )
      return true
    }
  )
  await navigate(page, '我的知识库')
  const catalog = page.locator('.knowledge-studio aside')
  await expect(catalog.getByRole('combobox', { name: '每页条数', exact: true })).toHaveText('10 条')
  await catalog.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(catalog.getByText('下一页知识库', { exact: true })).toBeVisible()
  await catalog.getByRole('button', { name: '上一页', exact: true }).click()
  await chooseSelectOption(page, catalog, '每页条数', '50 条')
  await expect.poll(() => queries[queries.length - 1]?.get('limit')).toBe('50')
  await expect(page.getByRole('heading', { name: knowledge.name, exact: true })).toBeVisible()
  await expect(page.getByText(knowledge.description, { exact: true })).toBeVisible()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect((await catalog.boundingBox())!.width).toBeLessThan(500)
    await page.screenshot({ path: info.outputPath(`knowledge-cards-${width}.png`), fullPage: true })
  }
  const menu = page.getByRole('button', { name: /的更多操作$/ }).first()
  await menu.focus()
  await menu.press('Enter')
  await page.getByRole('menuitem', { name: '编辑知识库', exact: true }).press('Enter')
  await expect(page.getByLabel('知识库名称', { exact: true })).toHaveValue(knowledge.name)
})

test('模板共享使用当前ETag，未知回执读目标范围核对，只读者禁用管理入口', async ({ page }) => {
  const workspace = {
    id: id(80),
    name: '品牌团队',
    revision: 1,
    actions: ['template.read', 'template.manage'],
  }
  let current = { ...template },
    writes = 0,
    owner = true
  await fixture(page, ['template.read', 'template.manage'], async (route, path) => {
    if (path === '/workspaces') {
      await route.fulfill(protocolResponse({ json: list([workspace]) }))
      return true
    }
    if (path === `/workspaces/${workspace.id}`) {
      await route.fulfill(protocolResponse({ json: workspace }))
      return true
    }
    if (path === '/templates') {
      await route.fulfill(
        protocolResponse({ json: list([{ ...current, ownerId: owner ? id(1) : id(99) }]) })
      )
      return true
    }
    if (path === `/templates/${template.id}`) {
      await route.fulfill(
        protocolResponse(
          current.workspaceId && route.request().headers()['x-workspace-id'] !== current.workspaceId
            ? { status: 403, json: { message: '资源已迁移到团队' } }
            : { json: current, headers: { etag: `"${current.revision}"` } }
        )
      )
      return true
    }
    if (path === `/templates/${template.id}/versions`) {
      await route.fulfill(protocolResponse({ json: list([version(11)]) }))
      return true
    }
    if (path === `/templates/${template.id}/sharing`) {
      expect(route.request().headers()['if-match']).toBe('"1"')
      expect(route.request().postDataJSON()).toEqual({
        visibility: 'workspace',
        workspaceId: workspace.id,
      })
      current = { ...current, ...route.request().postDataJSON(), revision: 2 }
      writes++
      await route.abort()
      return true
    }
    return false
  })
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  await page.getByText('共享与模板管理', { exact: true }).click()
  await chooseSelectOption(page, page, '共享范围', '品牌团队')
  await page.getByRole('button', { name: '保存共享范围' }).click()
  await page.getByRole('button', { name: '核对原模板操作' }).click()
  expect(writes).toBe(1)
  await expect(page.getByRole('region', { name: '模板生命周期管理' })).toHaveCount(0)
  owner = false
  await page.reload()
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  await page.getByText('共享与模板管理', { exact: true }).click()
  for (const name of ['保存共享范围', '停用模板', '从发布版建立新草稿'])
    await expect(page.getByRole('button', { name, exact: true })).toBeDisabled()
})
