import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import type { Template, TemplateVersion, TemplatePreviewBundle } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { navigate, selectPageSize } from './navigation'
import { draftFixture } from './page-draft-fixture'

const owner = '00000000-0000-4000-8000-000000000001',
  templateId = '00000000-0000-4000-8000-000000000002',
  versionId = '00000000-0000-4000-8000-000000000003',
  secondVersionId = '00000000-0000-4000-8000-000000000004',
  teamId = '00000000-0000-4000-8000-000000000005',
  now = '2026-10-24T00:00:00Z'
const actions = [
  'template.read',
  'template.manage',
  'template.create',
  'asset.create',
  'asset.owner',
  'asset.read',
  'deck.create',
]
const list = (items: unknown[], nextCursor: string | null = null, totalCount = items.length) => ({
  items,
  nextCursor,
  totalCount,
  snapshotAt: now,
})
const accepted = {
  requestId: owner,
  resourceId: templateId,
  taskId: secondVersionId,
  statusUrl: `/api/v1/tasks/${secondVersionId}`,
  resourceUrl: `/api/v1/templates/${templateId}`,
}

async function setActions(page: Page, value: string[]) {
  // 使用真实会话store模拟授权核对结果，不在产品中增加测试入口。
  await page.evaluate(async (next) => {
    const path = '/src/modules/identity/session.ts'
    const { useSession } = await import(path)
    useSession().me.personalActions = next
  }, value)
}
async function screenshots(page: Page, info: TestInfo, name: string, selector?: string) {
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    if (selector)
      await page.locator(selector).screenshot({ path: info.outputPath(`${name}-${width}.png`) })
    else {
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: info.outputPath(`${name}-${width}.png`), fullPage: true })
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
}

async function fixture(page: Page, readonly = false) {
  const template: Template = {
    id: templateId,
    name: '经营分析品牌模板',
    ownerId: owner,
    workspaceId: null,
    visibility: 'private',
    revision: 1,
    status: 'draft',
    publishedVersionId: null,
  }
  const version: TemplateVersion = {
    id: versionId,
    templateId,
    revision: 1,
    sourceAssetId: owner,
    status: 'draft',
    mapping: {
      layouts: [0, 1].map((index) => ({
        layoutId: `00000000-0000-4000-8000-00000000001${index}`,
        confirmed: true,
        slots: [
          {
            objectId: `00000000-0000-4000-8000-00000000002${index}`,
            semantic: index ? 'body' : 'title',
            fixed: false,
            maxCharacters: index ? 160 : 40,
            minFontSizePt: index ? 18 : 28,
            overflowActions: ['split_page', 'warn'],
          },
        ],
      })),
    },
    validationId: null,
    blockingIssueCount: 1,
    contentSha256: 'a'.repeat(64),
    fontManifestHash: null,
    mappingHash: 'b'.repeat(64),
    capabilityReport: null,
    parserSnapshot: {
      parserId: 'pptx-package-graph',
      parserVersion: '1',
      adapterVersion: 'template-parse-v1',
      inputSha256: 'a'.repeat(64),
      configVersion: 1,
      configHash: 'b'.repeat(64),
      artifactAssetId: null,
      languageDataDigest: null,
      warnings: [],
    },
    generationReadiness: {
      state: 'blocked',
      packageHash: null,
      issues: [
        {
          code: 'UNSUPPORTED_OBJECT',
          localKey: null,
          field: 'preview',
          message: '需要实际预览与容量核验',
        },
      ],
    },
  }
  const f = {
    template,
    version,
    entries: [
      template,
      ...[
        '季度经营汇报与年度战略执行情况复盘及业务增长分析品牌通用模板',
        '项目进展',
        '产品介绍',
        '业务复盘',
        '行动计划',
      ].map((name, index) => ({
        ...template,
        id: `00000000-0000-4000-8000-00000000003${index}`,
        name,
      })),
    ],
    requests: [] as URL[],
    writes: [] as { path: string; key?: string; etag?: string; body: unknown }[],
    failures: [] as number[],
    mode: 'normal' as 'normal' | 'empty' | 'failure' | 'denied',
    templateReads: 0,
    versionReads: 0,
  }
  expect(publicValidator.check('TemplateVersion', version)).toEqual([])
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname.replace('/api/v1', '')
    if (['POST', 'PATCH'].includes(req.method())) {
      f.writes.push({
        path,
        key: req.headers()['idempotency-key'],
        etag: req.headers()['if-match'],
        body: req.postDataJSON(),
      })
      const failure = f.failures.shift()
      if (failure)
        return route.fulfill(
          protocolResponse({
            status: failure,
            json: { code: 'TEMPORARY', message: `操作待核对 ${failure}` },
          })
        )
      if (path.endsWith('/mapping')) {
        f.version = { ...f.version, revision: f.version.revision + 1, mapping: req.postDataJSON() }
        return route.fulfill(protocolResponse({ json: f.version }))
      }
      if (path.endsWith('/publication')) {
        f.version = { ...f.version, revision: f.version.revision + 1, status: 'published' }
        f.template = {
          ...f.template,
          revision: f.template.revision + 1,
          status: 'published',
          publishedVersionId: versionId,
        }
        f.entries[0] = f.template
        return route.fulfill(protocolResponse({ json: f.version }))
      }
      if (path.endsWith('/sharing')) {
        f.template = { ...f.template, ...req.postDataJSON(), revision: f.template.revision + 1 }
        f.entries = []
        return route.fulfill(protocolResponse({ json: f.template }))
      }
      if (path.endsWith('/deactivation')) {
        f.template = { ...f.template, status: 'inactive', revision: f.template.revision + 1 }
        f.entries[0] = f.template
        return route.fulfill(protocolResponse({ json: f.template }))
      }
      return route.fulfill(protocolResponse({ status: 202, json: accepted }))
    }
    if (path === '/me')
      return route.fulfill(
        protocolResponse({
          json: {
            user: { id: owner, displayName: '模板核验用户' },
            csrfToken: 'test',
            personalActions: readonly ? ['template.read'] : actions,
            platformActions: [],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          },
        })
      )
    const workspace = { id: teamId, name: '品牌团队', revision: 1, actions }
    if (path === '/workspaces') return route.fulfill(protocolResponse({ json: list([workspace]) }))
    if (path === `/workspaces/${teamId}`)
      return route.fulfill(protocolResponse({ json: workspace }))
    if (path === '/templates') {
      f.requests.push(url)
      if (f.mode === 'failure' || f.mode === 'denied')
        return route.fulfill(
          protocolResponse({
            status: f.mode === 'denied' ? 403 : 503,
            json: { code: 'UNAVAILABLE', message: '模板目录暂不可用' },
          })
        )
      const query = url.searchParams.get('query') ?? ''
      const entries =
        f.mode === 'empty' ? [] : f.entries.filter((item) => item.name.includes(query))
      return route.fulfill(
        protocolResponse({
          json: list(
            url.searchParams.has('cursor') ? [{ ...f.template, name: '第二页模板' }] : entries,
            entries.length && !url.searchParams.has('cursor') ? 'next-template-page' : null,
            query || !entries.length ? entries.length : 21
          ),
        })
      )
    }
    if (path === `/templates/${templateId}`) {
      f.templateReads++
      return route.fulfill(
        protocolResponse({ json: f.template, headers: { etag: `"${f.template.revision}"` } })
      )
    }
    if (path === `/templates/${templateId}/versions`) {
      if (url.searchParams.get('limit') !== '1') f.versionReads++
      return route.fulfill(
        protocolResponse({
          json: list(
            url.searchParams.has('cursor') ? [{ ...f.version, id: secondVersionId }] : [f.version],
            url.searchParams.has('cursor') ? null : 'next-version'
          ),
        })
      )
    }
    if (path === `/template-versions/${versionId}`)
      return route.fulfill(protocolResponse({ json: f.version }))
    if (path.endsWith('/preview'))
      return route.fulfill(protocolResponse({ status: 404, json: { message: '无封面证据' } }))
    return route.fulfill(protocolResponse({ json: list([]) }))
  })
  await page.goto('/')
  await navigate(page, '模板与布局')
  await expect(page.getByRole('heading', { name: template.name, exact: true })).toBeVisible()
  return f
}
async function openReport(page: Page) {
  await page.getByRole('button', { name: '查看版本', exact: true }).first().click()
  await page.getByRole('button', { name: '查看报告与布局', exact: true }).click()
  await expect(page.getByRole('heading', { name: '版本解析与验证', exact: true })).toBeFocused()
}

test('缓存返回团队模板核对权限，撤权只读且失败重试保留版本工作区', async ({ page }, info) => {
  const f = await fixture(page)
  let currentActions = [
    ...actions,
    'workspace.read',
    'workspace.manage',
    'workspace.members.manage',
    'workspace.roles.assign',
  ]
  let teamReads = 0
  let failed = false
  await page.route(`**/api/v1/workspaces/${teamId}`, async (route) => {
    teamReads++
    if (failed)
      return route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'UNAVAILABLE', message: '团队权限暂不可读，请重试。' },
        })
      )
    await route.fulfill(
      protocolResponse({
        json: { id: teamId, name: '品牌团队', revision: 1, actions: currentActions },
      })
    )
  })
  f.template = { ...f.template, workspaceId: teamId, visibility: 'workspace' }
  f.entries = [f.template]
  await page.getByLabel('模板范围').selectOption(teamId)
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  await page.getByText('共享与模板管理', { exact: true }).click()
  await expect(page.getByRole('button', { name: '停用模板', exact: true })).toBeEnabled()
  const initialReads = teamReads
  await navigate(page, '创作工作台')
  currentActions = ['workspace.read', 'template.read']
  await navigate(page, '模板与布局')
  await expect(page.getByRole('button', { name: '停用模板', exact: true })).toBeDisabled()
  await expect(
    page.getByRole('heading', { name: `${f.template.name} · 版本`, exact: true })
  ).toBeVisible()
  expect(teamReads).toBeGreaterThan(initialReads)
  expect(f.writes).toHaveLength(0)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`template-readonly-${width}.png`),
      fullPage: true,
    })
  }
  await navigate(page, '创作工作台')
  failed = true
  await navigate(page, '模板与布局')
  const retry = page.getByRole('button', { name: '重新核对权限', exact: true })
  await expect(retry).toBeVisible()
  await expect(page.locator('.template-catalog-content')).toBeHidden()
  await expect(page.locator('.template-catalog-content')).toHaveAttribute('inert', '')
  await expect(page.getByRole('button', { name: '停用模板', exact: true })).toBeHidden()
  await page.screenshot({
    path: info.outputPath('template-permission-retry-2560.png'),
    fullPage: true,
  })
  failed = false
  await retry.focus()
  await retry.press('Enter')
  await expect(
    page.getByRole('heading', { name: `${f.template.name} · 版本`, exact: true })
  ).toBeVisible()
  await expect(page.getByRole('button', { name: '停用模板', exact: true })).toBeDisabled()
  expect(f.writes).toHaveLength(0)
})

test('布局映射并置真实PPTist预览，槽位高亮随布局切换', async ({ page }, info) => {
  const f = await fixture(page)
  const samples = f.version.mapping!.layouts.map((layout) => {
    const { workspace, envelope } = draftFixture()
    const model = workspace.documentModel
    model.pages = [envelope.draft.semanticPage]
    model.slideOrder = [model.pages[0].slideId]
    model.pages[0].layoutRef = {
      templateVersionId: versionId,
      layoutId: layout.layoutId,
      masterId: null,
      themeId: null,
    }
    model.pages[0].elements[0].originRef = {
      sourcePartGraphRef: null,
      sourceObjectRef: null,
      templateRef: model.pages[0].layoutRef,
      placeholderRef: layout.slots[0].objectId,
    }
    return {
      sampleId: crypto.randomUUID(),
      prototypeId: model.pages[0].slideId,
      kind: 'original' as const,
      model,
    }
  })
  const bundle: TemplatePreviewBundle = {
    templateVersionId: versionId,
    revision: 1,
    inputHash: 'a'.repeat(64),
    packageHash: 'b'.repeat(64),
    bundleHash: 'c'.repeat(64),
    samples,
  }
  expect(publicValidator.check('TemplatePreviewBundle', bundle)).toEqual([])
  await page.route(`**/template-versions/${versionId}/preview`, (route) =>
    route.fulfill(protocolResponse({ json: bundle }))
  )
  await openReport(page)
  await page.getByRole('button', { name: '在画面中查看槽位 1' }).click()
  await expect(page.getByText('已高亮所选槽位', { exact: true })).toBeVisible()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    const stage = (await page.locator('.mapping-preview .preview-stage').boundingBox())!
    const target = (await page.locator('.slot-highlight').boundingBox())!
    expect(target.x - stage.x).toBeCloseTo((stage.width * 10) / 720, 0)
    expect(target.width).toBeCloseTo((stage.width * 180) / 720, 0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page
      .locator('.mapping-workspace')
      .screenshot({ path: info.outputPath(`mapping-preview-${width}.png`) })
  }
  await page.getByRole('combobox', { name: '当前布局', exact: true }).selectOption('1')
  await page.getByRole('button', { name: '在画面中查看槽位 1' }).click()
  await expect(page.getByText('已高亮所选槽位', { exact: true })).toBeVisible()
  expect(f.writes).toHaveLength(0)
})

test('P07目录卡片、列表、长标题、搜索清除及游标分页', async ({ page }, info) => {
  const f = await fixture(page)
  await expect(page.locator('.catalog-cards article')).toHaveCount(6)
  await screenshots(page, info, 'p07-catalog')
  await expect(page.locator('.unavailable-filters')).toHaveCount(0)
  await page.getByRole('button', { name: '查看版本', exact: true }).first().focus()
  await page.keyboard.press('Enter')
  const region = page.getByRole('region', { name: '经营分析品牌模板 · 版本' })
  await expect(region.getByRole('heading', { level: 1 })).toBeFocused()
  await region.getByRole('button', { name: '返回模板列表', exact: true }).click()
  await expect(page.getByRole('button', { name: '查看版本', exact: true }).first()).toBeFocused()
  await page.getByRole('button', { name: '列表', exact: true }).click()
  // 检查实际点击区域的间距，防止共享表格迁移后多个独立操作贴成一组按钮。
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    const actions = page.locator('.resource-table tbody tr').first().getByRole('cell').last()
    const preview = await actions.getByRole('button', { name: '在线预览' }).boundingBox()
    const versions = await actions.getByRole('button', { name: '查看版本' }).boundingBox()
    expect(preview).not.toBeNull()
    expect(versions).not.toBeNull()
    expect(versions!.x - preview!.x - preview!.width).toBeGreaterThanOrEqual(8)
  }
  await screenshots(page, info, 'p07-list')
  await page.getByRole('textbox', { name: '搜索模板', exact: true }).fill('  季度  ')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await expect(page.locator('.design-table tbody tr')).toHaveCount(1)
  expect(f.requests.at(-1)!.searchParams.get('query')).toBe('季度')
  await page.getByRole('button', { name: '清除', exact: true }).click()
  await expect(page.locator('.design-table tbody tr')).toHaveCount(6)
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(page.getByRole('button', { name: '第二页模板', exact: true })).toBeVisible()
  await expect(page.locator('.cursor-pager')).toContainText('第 2 页')
  expect(f.requests.at(-1)!.searchParams.get('cursor')).toBe('next-template-page')
  await page.getByRole('button', { name: '上一页', exact: true }).click()
  await expect(page.locator('.design-table tbody tr')).toHaveCount(6)
  for (const limit of ['20', '50', '10']) {
    await selectPageSize(page, limit)
    await expect(page.locator('.design-table tbody tr')).toHaveCount(6)
    expect(f.requests.at(-1)!.searchParams.get('limit')).toBe(limit)
    expect(f.requests.at(-1)!.searchParams.has('cursor')).toBe(false)
  }
})

test('P09逐布局编辑、重新确认、草稿保护、加载更多及修订冲突', async ({ page }, info) => {
  const f = await fixture(page)
  await openReport(page)
  await page.getByLabel('最大字数', { exact: true }).fill('48')
  await expect(page.getByLabel('确认布局 1 的槽位语义')).not.toBeChecked()
  await expect(page.locator('.template-scope-field select')).toBeDisabled()
  await expect(page.getByRole('button', { name: '返回模板列表', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '验证当前版本', exact: true })).toBeDisabled()
  await page.getByRole('combobox', { name: '当前布局', exact: true }).selectOption('1')
  await expect(page.getByLabel('最大字数', { exact: true })).toHaveValue('160')
  await page.getByLabel('固定内容', { exact: true }).check()
  await expect(page.getByLabel('确认布局 2 的槽位语义')).not.toBeChecked()
  await page.getByRole('button', { name: '加载更多模板版本', exact: true }).click()
  await expect(page.locator(`[data-version-id="${secondVersionId}"]`)).toBeVisible()
  await expect(page.getByLabel('固定内容', { exact: true })).toBeChecked()
  await page.getByRole('button', { name: '刷新状态', exact: true }).click()
  await expect(page.getByLabel('固定内容', { exact: true })).toBeChecked()
  await navigate(page, '创作工作台')
  await navigate(page, '模板与布局')
  await expect(page.getByLabel('固定内容', { exact: true })).toBeChecked()
  await expect(page.getByRole('button', { name: '返回模板列表', exact: true })).toBeDisabled()
  await screenshots(page, info, 'p09-layout', '.version-details')
  await page.getByRole('combobox', { name: '当前布局', exact: true }).selectOption('0')
  await expect(page.getByLabel('最大字数', { exact: true })).toHaveValue('48')
  f.version = { ...f.version, revision: 2 }
  await page.getByRole('button', { name: '刷新状态', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: '服务端版本已变化' })).toBeVisible()
  await expect(page.getByRole('button', { name: '保存布局确认', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '放弃未保存修改', exact: true }).click()
  await expect(page.getByLabel('最大字数', { exact: true })).toHaveValue('40')
  await page.getByLabel('槽位 1 用途').selectOption('body')
  await page
    .getByRole('group', { name: '槽位 1 溢出策略', exact: true })
    .getByLabel('改写', { exact: true })
    .check()
  await expect(page.getByLabel('确认布局 1 的槽位语义')).not.toBeChecked()
  await page.getByLabel('确认布局 1 的槽位语义').check()
  await page.getByRole('button', { name: '保存布局确认', exact: true }).click()
  await expect(page.getByText('布局确认已保存，请重新验证。', { exact: true })).toBeVisible()
  expect(f.writes.at(-1)!.etag).toBe('"2"')
  expect(f.writes.at(-1)!.body).toMatchObject({
    layouts: [
      {
        confirmed: true,
        slots: [{ semantic: 'body', overflowActions: ['split_page', 'warn', 'rewrite'] }],
      },
      { confirmed: true },
    ],
  })
  await expect(page.getByRole('button', { name: '放弃未保存修改', exact: true })).toHaveCount(0)
})

test('P09权限不变的会话刷新保留布局草稿、焦点及未知保存原请求', async ({ page }, info) => {
  const f = await fixture(page)
  await openReport(page)
  const refreshSession = () =>
    page.evaluate(async () => {
      const modulePath = '/src/modules/identity/session.ts'
      const { useSession } = await import(modulePath)
      await useSession().restore()
    })
  await page.getByLabel('最大字数', { exact: true }).fill('123')
  await refreshSession()
  await expect(page.getByLabel('最大字数', { exact: true })).toHaveValue('123')
  await expect(page.getByLabel('最大字数', { exact: true })).toBeFocused()
  await expect(page.getByRole('button', { name: '返回模板列表', exact: true })).toBeDisabled()
  await screenshots(page, info, 'p09-session-draft', '.version-details')
  await page.getByLabel('确认布局 1 的槽位语义').check()
  f.failures.push(503)
  await page.getByRole('button', { name: '保存布局确认', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对上次操作', exact: true })).toBeEnabled()
  await refreshSession()
  await expect(page.getByRole('button', { name: '核对上次操作', exact: true })).toBeEnabled()
  await expect(page.getByLabel('最大字数', { exact: true })).toHaveValue('123')
  expect(f.writes).toHaveLength(1)
  await page.getByRole('button', { name: '核对上次操作', exact: true }).click()
  await expect(page.getByText('布局确认已保存，请重新验证。', { exact: true })).toBeVisible()
  expect(f.writes).toHaveLength(2)
  expect(f.writes[1]).toEqual(f.writes[0])
})

test('P09只读用户可逐布局查看用途、容量、固定内容及溢出规则', async ({ page }, info) => {
  const f = await fixture(page, true)
  await openReport(page)
  await expect(page.getByLabel('最大字数', { exact: true })).toBeDisabled()
  await expect(page.getByLabel('最大字数', { exact: true })).toHaveValue('40')
  await expect(page.getByText(/溢出策略：拆页、提示溢出/)).toBeVisible()
  await page.getByRole('combobox', { name: '当前布局', exact: true }).selectOption('1')
  await expect(page.getByLabel('最大字数', { exact: true })).toHaveValue('160')
  await expect(page.getByRole('button', { name: '保存布局确认', exact: true })).toHaveCount(0)
  await screenshots(page, info, 'p09-readonly', '.version-details')
  expect(f.writes).toHaveLength(0)
})

for (const status of [408, 429]) {
  test(`P08验证HTTP ${status}及后续拒绝保留原键、正文与ETag`, async ({ page }) => {
    const f = await fixture(page)
    await openReport(page)
    f.failures = [status, 422]
    await page.getByRole('button', { name: '验证当前版本', exact: true }).click()
    await expect(page.getByRole('alert').filter({ hasText: '尚未确认' })).toBeVisible()
    await page.getByRole('button', { name: '核对上次操作', exact: true }).click()
    await expect.poll(() => f.writes.length).toBe(2)
    await expect(page.getByRole('button', { name: '返回模板列表', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: '核对上次操作', exact: true }).click()
    await expect(page.getByText(/验证已受理，任务/)).toBeVisible()
    expect(f.writes[1]).toEqual(f.writes[0])
    expect(f.writes[2]).toEqual(f.writes[0])
    expect(f.writes[0]!.etag).toBe('"1"')
  })
}

test('P28发布后读取权威模板状态，停用与新草稿未知请求保持原身份', async ({ page }, info) => {
  const f = await fixture(page)
  f.version = {
    ...f.version,
    status: 'validated',
    validationId: owner,
    blockingIssueCount: 0,
    generationReadiness: { state: 'ready', packageHash: 'c'.repeat(64), issues: [] },
  }
  await openReport(page)
  await expect(page.getByRole('button', { name: '使用此版本创作', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '发布版本', exact: true }).click()
  await expect(page.getByRole('button', { name: '使用此版本创作', exact: true })).toBeEnabled()
  expect(f.templateReads).toBeGreaterThan(0)
  await screenshots(page, info, 'p28-published', '.resource-editor')
  await page.getByText('共享与模板管理', { exact: true }).click()
  f.failures = [429, 412]
  await page.getByRole('button', { name: '从发布版建立新草稿', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对原模板操作', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '验证当前版本', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '核对原模板操作', exact: true }).click()
  await expect.poll(() => f.writes.length).toBe(3)
  await page.getByRole('button', { name: '核对原模板操作', exact: true }).click()
  await expect(page.getByText('新草稿已受理，请刷新版本查看。', { exact: true })).toBeVisible()
  await expect.poll(() => f.versionReads).toBe(2)
  expect(f.writes[2]).toEqual(f.writes[1])
  expect(f.writes[3]).toEqual(f.writes[1])
  expect(f.writes[1]!.body).toEqual({ sourceVersionId: versionId })
  f.failures = [408]
  await page.getByRole('button', { name: '停用模板', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对原模板操作', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '核对原模板操作', exact: true }).click()
  await expect.poll(() => f.writes.length).toBe(6)
  await expect(page.getByText('模板管理操作已保存。', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '停用模板', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '使用此版本创作', exact: true })).toBeDisabled()
  expect(f.writes.at(-1)).toEqual(f.writes.at(-2))
})

test('P07共享成功移出原范围并可在目标团队继续查看', async ({ page }, info) => {
  const f = await fixture(page)
  await page.getByRole('button', { name: '查看版本', exact: true }).first().click()
  await page.getByText('共享与模板管理', { exact: true }).click()
  await page.getByRole('combobox', { name: '共享范围', exact: true }).selectOption(teamId)
  await screenshots(page, info, 'p28-sharing', '.resource-editor')
  await page.getByRole('button', { name: '保存共享范围', exact: true }).click()
  await expect(page.getByRole('region', { name: '经营分析品牌模板 · 版本' })).toHaveCount(0)
  await expect(page.getByText('当前暂无可用模板。', { exact: true })).toBeVisible()
  expect(f.writes[0]!.body).toEqual({ visibility: 'workspace', workspaceId: teamId })
  f.entries = [f.template]
  await page.getByRole('combobox', { name: '模板范围', exact: true }).selectOption(teamId)
  await expect(page.getByRole('heading', { name: '经营分析品牌模板', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '查看版本', exact: true }).first().click()
  await expect(page.getByRole('region', { name: '经营分析品牌模板 · 版本' })).toBeVisible()
})

test('P07加载、失败快照、查询空、资源空和无权限分别呈现', async ({ page }, info) => {
  const f = await fixture(page)
  f.mode = 'failure'
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: '上次成功读取的快照' })).toBeVisible()
  await expect(page.locator('.cursor-pager')).toContainText('第 1 页')
  await expect(page.locator('.catalog-cards article')).toHaveCount(6)
  f.mode = 'normal'
  await page.getByRole('textbox', { name: '搜索模板', exact: true }).fill('无匹配')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await expect(page.getByText('没有匹配的模板，请调整查询。', { exact: true })).toBeVisible()
  f.mode = 'empty'
  await page.getByRole('button', { name: '清除', exact: true }).click()
  await expect(page.getByText('当前暂无可用模板。', { exact: true })).toBeVisible()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/templates?**', async (route) => {
    await gate
    await route.fallback()
  })
  await page.getByRole('button', { name: '刷新列表', exact: true }).click()
  await expect(page.getByText('正在读取模板…', { exact: true })).toBeVisible()
  f.mode = 'denied'
  release()
  await expect(page.getByText('当前范围没有读取模板的权限。', { exact: true })).toBeVisible()
  await screenshots(page, info, 'p07-denied')
  expect(f.writes).toHaveLength(0)
})

test('P07撤权清除私有版本、拒绝迟到列表，管理读取中撤权不发送写入', async ({ page }) => {
  const f = await fixture(page)
  await openReport(page)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(`**/api/v1/templates/${templateId}`, async (route) => {
    await gate
    await route.fallback()
  })
  const reading = page.waitForRequest(
    (req) => new URL(req.url()).pathname === `/api/v1/templates/${templateId}`
  )
  await page.getByText('共享与模板管理', { exact: true }).click()
  await page.getByRole('button', { name: '停用模板', exact: true }).click()
  await reading
  await setActions(page, ['template.read'])
  await expect(page.locator('.resource-editor')).toHaveCount(0)
  release()
  await expect(page.locator('.catalog-cards article')).toHaveCount(6)
  expect(f.writes).toHaveLength(0)
  let releaseList!: () => void
  const listGate = new Promise<void>((resolve) => {
    releaseList = resolve
  })
  await page.route('**/api/v1/templates?**', async (route) => {
    await listGate
    await route.fallback()
  })
  const listing = page.waitForRequest((req) => req.url().includes('/templates?'))
  await page.getByRole('button', { name: '刷新列表', exact: true }).click()
  await listing
  await setActions(page, [])
  await expect(page.locator('.catalog-cards article')).toHaveCount(0)
  releaseList()
  await expect(page.getByText('当前范围没有读取模板的权限。', { exact: true })).toBeVisible()
  await expect(page.locator('.catalog-cards article')).toHaveCount(0)
  await setActions(page, actions)
  await expect(page.locator('.catalog-cards article')).toHaveCount(6)
})
