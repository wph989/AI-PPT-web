import { protocolResponse } from './protocol-fixture'
import { setLanguage, captureLanguageLayouts } from './language'
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { publicValidator } from '@aippt/protocol/validate'
import type { ActiveSourceVersionInput } from '@aippt/protocol/types'
import { chooseSelectOption, navigate, openConversation, openDeckExports } from './navigation'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { checkDesktopDialog } from './desktop-dialog'

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = '2026-11-20T00:00:00Z'
const list = (items: unknown[], totalCount: number | null = items.length) => ({
  items,
  nextCursor: null,
  totalCount,
  snapshotAt: now,
})

async function captureDesktop(page: Page, info: TestInfo, name: string) {
  await page.setViewportSize({ width: 1440, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.setViewportSize({ width: 1440, height: 1000 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: info.outputPath(`${name}-1440.png`), fullPage: true })
}

test('个人设置与安全、账号改名、团队启停删除、安全策略与资源检索策略全流程闭环', async ({
  page,
}, info) => {
  const userId = uuid(1)
  const otherUserId = uuid(2)
  const activeTeamId = uuid(3)
  const emptyDisabledTeamId = uuid(4)

  let me = {
    user: { id: userId, displayName: '初始用户' },
    csrfToken: 'crud-csrf',
    personalActions: [
      'deck.read',
      'workspace.read',
      'workspace.manage',
      'workspace.members.manage',
      'workspace.roles.assign',
    ],
    platformActions: [
      'platform.identity.read',
      'platform.identity.manage',
      'platform.users.manage',
      'platform.roles.manage',
      'platform.security.read',
      'platform.security.manage',
      'runtime.read',
      'runtime.manage',
      'platform.manage',
    ],
    session: {
      createdAt: now,
      idleExpiresAt: now,
      absoluteExpiresAt: now,
      authorizationRevision: 1,
      identityCheckedAt: now,
    },
  }

  let teams = [
    {
      id: activeTeamId,
      name: '产品设计团队',
      revision: 1,
      status: 'active' as 'active' | 'disabled',
      actions: ['workspace.read', 'workspace.manage', 'workspace.members.manage'],
    },
    {
      id: emptyDisabledTeamId,
      name: '待清理空团队',
      revision: 2,
      status: 'disabled' as 'active' | 'disabled',
      actions: ['workspace.read', 'workspace.manage'],
    },
  ]

  let users = [
    {
      id: userId,
      displayName: '初始用户',
      status: 'active' as const,
      revision: 1,
      authorizationRevision: 1,
      roleIds: [],
      platformActions: me.platformActions,
    },
    {
      id: otherUserId,
      displayName: '待改名成员',
      status: 'active' as const,
      revision: 3,
      authorizationRevision: 1,
      roleIds: [],
      platformActions: [],
    },
  ]

  let securityPolicy = {
    revision: 1,
    values: {
      loginTransactionSeconds: 600,
      sessionIdleSeconds: 3600,
      sessionAbsoluteSeconds: 86400,
      identityRecheckSeconds: 60,
      downloadTicketSeconds: 300,
      clockToleranceSeconds: 15,
    },
  }

  let resourcePolicy = {
    revision: 1,
    effectiveVersion: 1,
    updatedAt: now,
    values: {
      version: 1,
      hash: 'a'.repeat(64),
      uploadMaxBytes: 52428800,
      uncompressedMaxBytes: 209715200,
      archiveMaxParts: 1000,
      archiveMaxRatio: 100,
      xmlMaxPartBytes: 10485760,
      xmlMaxDepth: 32,
      xmlMaxNodes: 100000,
      parseTimeoutSeconds: 60,
      convertTimeoutSeconds: 120,
      workerMemoryBytes: 536870912,
      ocrDpi: 150,
      ocrMinWordConfidence: 0.6,
      ocrReviewFraction: 0.2,
      chunkTargetCodePoints: 600,
      chunkMaxCodePoints: 1000,
      chunkMinCodePoints: 100,
      chunkOverlapCodePoints: 80,
      embeddingBatchSize: 32,
      lexicalTopK: 20,
      vectorTopK: 20,
      fusionTopK: 30,
      rrfConstant: 60,
      bm25K1: 1.2,
      bm25B: 0.75,
      rerankTopK: 10,
      rerankTimeoutSeconds: 10,
      searchTimeoutSeconds: 15,
      fetchTimeoutSeconds: 10,
      fetchMaxRedirects: 3,
      fetchMaxTextBytes: 2097152,
      fetchMaxImageBytes: 10485760,
      fetchMaxImagePixels: 16000000,
      searchCacheTtlSeconds: 300,
      imageSelectionTtlSeconds: 1800,
    },
  }

  const calls: { method: string; path: string; body: unknown; etag?: string; key?: string }[] = []

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.replace('/api/v1', '')
    const method = req.method()

    if (method !== 'GET') {
      calls.push({
        method,
        path,
        body: req.postData() ? req.postDataJSON() : undefined,
        etag: req.headers()['if-match'],
        key: req.headers()['idempotency-key'],
      })
    }

    if (path === '/me') {
      if (method === 'PATCH') {
        const body = req.postDataJSON() as { displayName: string }
        expect(publicValidator.check('MePatch', body)).toEqual([])
        me = { ...me, user: { ...me.user, displayName: body.displayName } }
      }
      return route.fulfill(protocolResponse({ json: me }))
    }

    if (path === '/me/local-login' && method === 'PUT') {
      expect(publicValidator.check('OwnLocalPasswordInput', req.postDataJSON())).toEqual([])
      const result = { userId: me.user.id, loginName: 'local-user', enabled: true, revision: 2 }
      expect(publicValidator.check('LocalCredentialStatus', result)).toEqual([])
      return route.fulfill(protocolResponse({ json: result }))
    }

    if (path === '/auth/session-revocations' && method === 'POST') {
      const body = req.postDataJSON() as { includeCurrent: boolean; reason: string }
      const result = {
        revokedCount: body.includeCurrent ? 3 : 2,
        currentSessionRevoked: body.includeCurrent,
      }
      expect(publicValidator.check('SessionRevocationResult', result)).toEqual([])
      return route.fulfill(protocolResponse({ status: 201, json: result }))
    }

    if (path === '/workspaces') {
      const includeDisabled = url.searchParams.get('includeDisabled') === 'true'
      const items = includeDisabled ? teams : teams.filter((t) => t.status === 'active')
      return route.fulfill(protocolResponse({ json: list(items) }))
    }

    const teamMatch = path.match(/^\/workspaces\/([^/]+)$/)
    if (teamMatch) {
      const team = teams.find((t) => t.id === teamMatch[1])
      if (!team) {
        return route.fulfill(
          protocolResponse({ status: 404, json: { code: 'NOT_FOUND', message: '团队不存在' } })
        )
      }
      if (method === 'PATCH') {
        expect(req.headers()['if-match']).toBe(`"${team.revision}"`)
        const patch = req.postDataJSON() as { name?: string; status?: 'active' | 'disabled' }
        expect(publicValidator.check('WorkspacePatch', patch)).toEqual([])
        Object.assign(team, patch, { revision: team.revision + 1 })
      }
      if (method === 'DELETE') {
        expect(req.headers()['if-match']).toBe(`"${team.revision}"`)
        teams = teams.filter((t) => t.id !== team.id)
        return route.fulfill(protocolResponse({ status: 204 }))
      }
      return route.fulfill(
        protocolResponse({ json: team, headers: { etag: `"${team.revision}"` } })
      )
    }

    if (path.endsWith('/members')) {
      const tid = path.split('/')[2]
      return route.fulfill(
        protocolResponse({
          json: list(
            tid === activeTeamId
              ? [
                  {
                    userId,
                    displayName: me.user.displayName,
                    workspaceId: activeTeamId,
                    status: 'active',
                    revision: 1,
                    roleIds: [],
                  },
                ]
              : []
          ),
        })
      )
    }

    if (path === '/platform/users') {
      return route.fulfill(protocolResponse({ json: list(users) }))
    }

    const userMatch = path.match(/^\/platform\/users\/([^/]+)$/)
    if (userMatch) {
      const target = users.find((u) => u.id === userMatch[1])!
      if (method === 'PATCH') {
        expect(req.headers()['if-match']).toBe(`"${target.revision}"`)
        const patch = req.postDataJSON() as { displayName?: string }
        expect(publicValidator.check('PlatformUserStatusInput', patch)).toEqual([])
        Object.assign(target, patch, { revision: target.revision + 1 })
      }
      return route.fulfill(
        protocolResponse({ json: target, headers: { etag: `"${target.revision}"` } })
      )
    }

    if (path === '/security-policy') {
      if (method === 'PATCH') {
        expect(req.headers()['if-match']).toBe(`"${securityPolicy.revision}"`)
        const patch = req.postDataJSON() as {
          value: typeof securityPolicy.values
          reason: string
        }
        expect(publicValidator.check('SecurityPolicyInput', patch)).toEqual([])
        securityPolicy = {
          revision: securityPolicy.revision + 1,
          values: { ...patch.value },
        }
      }
      return route.fulfill(
        protocolResponse({
          json: securityPolicy,
          headers: { etag: `"${securityPolicy.revision}"` },
        })
      )
    }

    if (path === '/resource-processing-policy') {
      if (method === 'PATCH') {
        expect(req.headers()['if-match']).toBe(`"${resourcePolicy.revision}"`)
        const patch = req.postDataJSON() as Record<string, number>
        expect(publicValidator.check('ResourceProcessingPolicyPatch', patch)).toEqual([])
        resourcePolicy = {
          revision: resourcePolicy.revision + 1,
          effectiveVersion: resourcePolicy.effectiveVersion + 1,
          updatedAt: now,
          values: {
            ...resourcePolicy.values,
            ...patch,
            version: resourcePolicy.effectiveVersion + 1,
          },
        }
      }
      return route.fulfill(
        protocolResponse({
          json: resourcePolicy,
          headers: { etag: `"${resourcePolicy.revision}"` },
        })
      )
    }

    if (path === '/roles' || path === '/permissions') {
      return route.fulfill(protocolResponse({ json: { items: [], nextCursor: null } }))
    }

    return route.fulfill(protocolResponse({ json: list([]) }))
  })

  await page.goto('/')

  // 1. 个人设置与安全弹窗：修改显示名称、本地密码、退出其他设备
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '个人设置与安全', exact: true }).click()
  const secDialog = page.getByRole('dialog')
  await checkDesktopDialog(page, secDialog, info, 'crud-account-security')
  await page.locator('#application-language').evaluate((element: HTMLSelectElement) => {
    element.value = 'en-US'
    element.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await expect(page.getByRole('dialog', { name: 'Personal settings and security' })).toBeVisible()
  await expect(secDialog.getByLabel('Display name')).toBeVisible()
  await expect(secDialog.getByRole('button', { name: 'Update local password' })).toBeVisible()
  await checkDesktopDialog(
    page,
    page.getByRole('dialog', { name: 'Personal settings and security' }),
    info,
    'crud-account-security-en'
  )
  await page.locator('#application-language').evaluate((element: HTMLSelectElement) => {
    element.value = 'zh-CN'
    element.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await secDialog.getByLabel('显示名称').fill('已改名本人')
  await secDialog.getByRole('button', { name: '保存显示名称', exact: true }).click()
  await expect(secDialog.getByText('显示名称已更新。')).toBeVisible()

  await secDialog.getByLabel('当前密码', { exact: true }).fill('OldPassword-2026!')
  await secDialog.getByLabel('新密码（12–128 位）', { exact: true }).fill('NewPassword-2026!')
  await secDialog.getByLabel('确认新密码', { exact: true }).fill('NewPassword-2026!')
  await secDialog.getByRole('button', { name: '更新本地密码', exact: true }).click()
  await expect(secDialog.getByText('本地密码已修改，其他设备会话已撤销。')).toBeVisible()

  await secDialog.getByRole('button', { name: '退出其他设备', exact: true }).click()
  await expect(secDialog.getByText('已撤销 2 个其他设备会话。')).toBeVisible()
  await secDialog.getByRole('button', { name: '关闭', exact: true }).click()

  // 2. 管理设置：系统账号重命名
  await navigate(page, '管理设置')
  const consoleTabs = page.getByRole('tablist', { name: '组织管理分区' })
  await consoleTabs.getByRole('tab', { name: '系统账号', exact: true }).click()
  await page
    .getByRole('row', { name: /待改名成员/ })
    .getByRole('button', { name: '编辑姓名', exact: true })
    .click()
  const renameDrawer = page.getByRole('dialog', { name: '编辑账号姓名' })
  await renameDrawer.getByLabel('显示姓名').fill('新晋管理员')
  await renameDrawer.getByRole('button', { name: '保存姓名', exact: true }).click()
  await expect(page.getByText('新晋管理员', { exact: true })).toBeVisible()

  // 3. 管理设置：团队启停、禁用团队展示与删除空团队
  await consoleTabs.getByRole('tab', { name: '团队成员', exact: true }).click()
  const teamsPanel = page.getByRole('region', { name: '我的团队', exact: true })
  await expect(teamsPanel.getByText('已停用', { exact: true })).toBeVisible()

  // 先打开已停用空团队 -> 确认成员区禁用提示 -> 执行删除空团队
  await page.getByRole('button', { name: '待清理空团队 查看成员 →' }).click()
  await expect(
    page.getByText(
      '当前团队已停用，停用期间不开放成员与业务协作；可在“团队信息”中重新启用或删除空团队。'
    )
  ).toBeVisible()
  await page.getByRole('button', { name: '团队信息', exact: true }).click()
  await page.getByRole('button', { name: '删除空团队', exact: true }).click()
  await page.getByRole('button', { name: '确认删除空团队', exact: true }).click()
  await expect(page.getByText('待清理空团队')).toHaveCount(0)

  // 打开活跃团队 -> 停用 -> 再重新启用
  await page.getByRole('button', { name: '产品设计团队 查看成员 →' }).click()
  await page.getByRole('button', { name: '团队信息', exact: true }).click()
  await page.getByRole('button', { name: '停用团队', exact: true }).click()
  await expect(page.getByRole('button', { name: '重新启用团队', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '重新启用团队', exact: true }).click()
  await expect(page.getByRole('button', { name: '停用团队', exact: true })).toBeVisible()

  // 4. 管理设置：平台安全策略
  await consoleTabs.getByRole('tab', { name: '安全策略', exact: true }).click()
  const secPolicySection = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: '平台安全策略' }) })
  await secPolicySection.getByLabel('会话闲置超时（秒）').fill('7200')
  await setLanguage(page, 'en-US')
  await expect(page.getByText('Team re-enabled.', { exact: true })).toBeVisible()
  const englishTimeout = page.getByRole('spinbutton', {
    name: 'Session idle timeout (seconds)',
    exact: true,
  })
  await expect(englishTimeout).toHaveValue('7200')
  const description = await englishTimeout.getAttribute('aria-describedby')
  expect(description).toBeTruthy()
  await expect(page.locator(`[id="${description}"]`)).toBeVisible()
  await captureLanguageLayouts(page, info, 'security-policy-en')
  await setLanguage(page, 'zh-CN')
  await secPolicySection.getByLabel('变更原因（必填）').fill('统一延长会话有效期')
  await secPolicySection.getByRole('button', { name: '保存安全策略', exact: true }).click()
  await expect(
    secPolicySection.getByText('平台安全策略已更新，后续会话及复核将应用新阈值。')
  ).toBeVisible()
  await captureDesktop(page, info, 'crud-security-policy')

  // 5. 运行设置：资源与检索策略
  await navigate(page, '运行设置')
  await page
    .getByRole('navigation', { name: '运行设置分区' })
    .getByRole('tab', { name: '资源与检索策略', exact: true })
    .click()
  const resourceSection = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: '资源与检索策略' }) })
  await resourceSection.getByLabel('词法检索 TopK（条）').fill('40')
  await resourceSection.getByLabel('BM25 k1 参数').fill('1.5')
  await resourceSection.getByRole('button', { name: '保存资源与检索策略', exact: true }).click()
  await expect(
    resourceSection.getByText('资源与检索策略已保存，新上传与检索任务将采用最新策略。')
  ).toBeVisible()
  await captureDesktop(page, info, 'crud-resource-policy')

  expect(calls.some((c) => c.path === '/me' && c.method === 'PATCH')).toBe(true)
  expect(calls.some((c) => c.path === '/me/local-login' && c.method === 'PUT')).toBe(true)
  expect(calls.some((c) => c.path === '/auth/session-revocations' && !!c.key)).toBe(true)
  expect(
    calls.some((c) => c.path === `/workspaces/${emptyDisabledTeamId}` && c.method === 'DELETE')
  ).toBe(true)
  expect(calls.some((c) => c.path === '/security-policy' && c.method === 'PATCH')).toBe(true)
  expect(calls.some((c) => c.path === '/resource-processing-policy' && c.method === 'PATCH')).toBe(
    true
  )
})

test('工作台批量回收恢复清理与清空回收站、定时清边界删除、导出取消与过往质检回看', async ({
  page,
}, info) => {
  const { workspace } = draftFixture()
  const ownerId = draftIds.deck
  const deckAId = draftIds.deck
  const deckBId = uuid(12)
  const deckCId = uuid(13)
  const scheduleId = uuid(20)
  const exportTaskId = uuid(30)
  const checkHistoryId = uuid(40)

  let decks = [
    { ...workspace.deck, id: deckAId, title: '年度复盘文稿', status: 'draft' as const },
    { ...workspace.deck, id: deckBId, title: '产品发布规划', status: 'completed' as const },
    {
      ...workspace.deck,
      id: deckCId,
      title: '历史旧稿',
      status: 'trashed' as const,
      trashedAt: now,
      purgeAfter: '2026-12-20T00:00:00Z',
    },
  ]

  let schedules = [
    {
      id: scheduleId,
      name: '每周期质检定时',
      kind: 'cron' as const,
      cron: '0 9 * * 1',
      startsAt: '2026-11-01T00:00:00Z' as string | undefined,
      endsAt: '2026-12-31T00:00:00Z' as string | undefined,
      timezone: 'Asia/Shanghai',
      enabled: true,
      overlapPolicy: 'skip' as const,
      misfirePolicy: 'skip' as const,
      dstPolicy: 'once_skip_missing' as const,
      payload: {
        capability: 'quality.check' as const,
        deckId: deckAId,
        target: { scope: 'deck' as const },
        sourcePolicyMode: 'current_at_trigger' as const,
      },
      revision: 2,
      nextPlannedAt: null,
      calculation: {
        algorithmVersion: 'v1',
        parserVersion: 'v1',
        timezoneDataVersion: '2026a',
        effectiveFrom: now,
        scanCursorAt: now,
        nextLocalTime: null,
      },
    },
  ]

  let exportRun = {
    id: exportTaskId,
    taskId: exportTaskId,
    revision: 1,
    state: 'waiting_browser' as 'waiting_browser' | 'canceled',
    phase: 'await_browser_file' as const,
    inputSnapshot: null,
    manifest: null,
    downloadEligible: false,
    error: null,
    isHistorical: true,
    source: { deckVersionId: draftIds.task },
  }

  let exportTask = {
    id: exportTaskId,
    workspaceId: null,
    ownerId,
    deckId: deckAId,
    capability: 'deck.export',
    state: 'waiting' as 'waiting' | 'cancelled',
    revision: 1,
    planVersion: 1,
    attemptNumber: 1,
    progress: {
      phase: 'await_browser_file',
      completedUnits: 0,
      totalUnits: 1,
      message: '等待浏览器',
      pageProgress: null,
    },
    waitReason: null,
    checkpoint: null,
    allowedActions: ['cancel'],
    resultResourceUrl: null,
    eventCursor: 'export-1',
    error: null,
    createdAt: now,
    updatedAt: now,
    controlEpoch: 0,
    runtimeEpoch: 0,
    handlerVersion: 'export-v1',
    inputSchemaVersion: 1,
    waitEpisode: null,
    stepsUrl: `/api/v1/tasks/${exportTaskId}/steps`,
    scope: 'personal',
    result: null,
    controlReceipts: [],
  }

  const historyQuality = {
    id: checkHistoryId,
    taskId: checkHistoryId,
    deckVersionId: draftIds.task,
    status: 'completed' as const,
    stale: false,
    findingCount: 1,
    blockingCount: 0,
    contentRevision: workspace.documentModel.contentRevision,
    sourcePolicyVersion: workspace.sourcePolicy.revision,
    checkerVersion: 'quality-check-v1',
    target: { scope: 'deck' as const },
    completedChecks: ['consistency' as const],
    failedChecks: [],
    error: null,
    createdAt: now,
    findings: [
      {
        id: uuid(41),
        revision: 1,
        kind: 'consistency',
        inputVersionId: draftIds.task,
        detectorVersion: 'quality-check-v1',
        evidenceCitationIds: [],
        suggestion: '核对历史数据口径',
        severity: 'warning' as const,
        target: { scope: 'deck' as const },
        message: '过往检查发现的口径差异',
        basis: { contentRevision: workspace.documentModel.contentRevision, elementRevisions: [] },
        sourcePolicyVersion: workspace.sourcePolicy.revision,
        claimKind: 'semantic_suggestion' as const,
      },
    ],
  }

  const calls: { method: string; path: string; body: unknown }[] = []

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.replace('/api/v1', '')
    const method = req.method()

    if (method !== 'GET') {
      calls.push({ method, path, body: req.postData() ? req.postDataJSON() : undefined })
    }

    if (path === '/me') {
      return route.fulfill(
        protocolResponse({
          json: {
            user: { id: ownerId, displayName: '工作台测试用户' },
            csrfToken: 'crud-csrf',
            personalActions: [
              'deck.read',
              'deck.manage',
              'deck.delete',
              'authoring.read',
              'quality.read',
              'quality.run',
              'export.read',
              'export.create',
              'task.read',
              'task.control',
              'schedule.read',
              'schedule.manage',
            ],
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
    }

    if (path === '/decks' && method === 'GET') {
      const filter = url.searchParams.get('status')
      const filtered = decks.filter((d) => (filter ? d.status === filter : d.status !== 'trashed'))
      return route.fulfill(protocolResponse({ json: list(filtered) }))
    }

    if (path === '/decks/batch-trash' && method === 'POST') {
      const body = req.postDataJSON() as { deckIds: string[] }
      for (const did of body.deckIds) {
        const d = decks.find((x) => x.id === did)
        if (d) {
          d.status = 'trashed'
          d.trashedAt = now
        }
      }
      return route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: uuid(51),
            items: body.deckIds.map((deckId) => ({ deckId, status: 'updated', taskId: null })),
          },
        })
      )
    }

    if (path === '/decks/batch-restore' && method === 'POST') {
      const body = req.postDataJSON() as { deckIds: string[] }
      for (const did of body.deckIds) {
        const d = decks.find((x) => x.id === did)
        if (d) {
          d.status = 'draft'
          d.trashedAt = null
        }
      }
      return route.fulfill(
        protocolResponse({
          json: {
            requestId: uuid(52),
            items: body.deckIds.map((deckId) => ({ deckId, status: 'updated', taskId: null })),
          },
        })
      )
    }

    if (path === '/decks/batch-purge' && method === 'POST') {
      expect(req.headers()['idempotency-key']).toMatch(/^[a-f0-9-]{36}$/)
      const body = req.postDataJSON() as { mode: 'selected' | 'all_trashed'; deckIds?: string[] }
      const targetIds =
        body.mode === 'all_trashed'
          ? decks.filter((d) => d.status === 'trashed').map((d) => d.id)
          : (body.deckIds ?? [])
      decks = decks.filter((d) => !targetIds.includes(d.id))
      return route.fulfill(
        protocolResponse({
          json: {
            requestId: uuid(53),
            items: targetIds.map((deckId) => ({ deckId, status: 'accepted', taskId: uuid(54) })),
          },
        })
      )
    }

    if (path === `/decks/${deckAId}/workspace`) {
      workspace.deck.currentVersionId = draftIds.task
      return route.fulfill(protocolResponse({ json: workspace }))
    }

    if (path === `/decks/${deckAId}/exports`) {
      return route.fulfill(protocolResponse({ json: list([exportRun]) }))
    }

    if (path === `/tasks/${exportTaskId}` && method === 'GET') {
      return route.fulfill(
        protocolResponse({ json: exportTask, headers: { etag: `"${exportTask.revision}"` } })
      )
    }

    if (path === `/tasks/${exportTaskId}/controls` && method === 'POST') {
      expect(req.headers()['if-match']).toBe(`"${exportTask.revision}"`)
      const cmd = req.postDataJSON() as { commandId: string; action: 'cancel' }
      exportTask = { ...exportTask, state: 'cancelled', revision: exportTask.revision + 1 }
      exportRun = { ...exportRun, state: 'canceled' }
      const result = {
        id: cmd.commandId,
        taskId: exportTaskId,
        action: cmd.action,
        status: 'completed',
        taskState: 'cancelled',
        taskRevision: exportTask.revision,
        reason: null,
      }
      expect(publicValidator.check('TaskCommand', result)).toEqual([])
      return route.fulfill(
        protocolResponse({
          status: 202,
          json: result,
        })
      )
    }

    if (path === `/decks/${deckAId}/quality-checks` && method === 'GET') {
      return route.fulfill(protocolResponse({ json: list([historyQuality]) }))
    }

    if (path === `/quality-checks/${checkHistoryId}` && method === 'GET') {
      return route.fulfill(protocolResponse({ json: historyQuality }))
    }

    if (path === '/schedules' && method === 'GET') {
      return route.fulfill(protocolResponse({ json: list(schedules) }))
    }

    if (path === `/schedules/${scheduleId}`) {
      if (method === 'PATCH') {
        expect(req.headers()['if-match']).toBe(`"${schedules[0].revision}"`)
        const patch = req.postDataJSON() as Record<string, unknown>
        expect(publicValidator.check('SchedulePatch', patch)).toEqual([])
        schedules[0] = {
          ...schedules[0],
          startsAt: patch.startsAt === null ? undefined : schedules[0].startsAt,
          endsAt: patch.endsAt === null ? undefined : schedules[0].endsAt,
          revision: schedules[0].revision + 1,
        }
        return route.fulfill(
          protocolResponse({
            json: schedules[0],
            headers: { etag: `"${schedules[0].revision}"` },
          })
        )
      }
      if (method === 'DELETE') {
        expect(req.headers()['if-match']).toBe(`"${schedules[0].revision}"`)
        schedules = []
        return route.fulfill(protocolResponse({ status: 204 }))
      }
      return route.fulfill(
        protocolResponse({
          json: schedules[0],
          headers: { etag: `"${schedules[0].revision}"` },
        })
      )
    }

    if (path.endsWith('/events')) {
      return route.fulfill(
        protocolResponse({ contentType: 'text/event-stream', body: ': fixture\n\n' })
      )
    }

    if (path === '/roles' || path === '/permissions') {
      return route.fulfill(protocolResponse({ json: { items: [], nextCursor: null } }))
    }

    return route.fulfill(protocolResponse({ json: list([]) }))
  })

  await page.goto('/')
  await navigate(page, '我的演示文稿')

  // 1. 批量勾选并移入回收站
  await page.getByLabel('选择文稿：年度复盘文稿').check()
  await page.getByLabel('选择文稿：产品发布规划').check()
  await captureDesktop(page, info, 'crud-workbench-batch')
  await page.getByRole('button', { name: '批量移入回收站', exact: true }).click()
  const trashDialog = page.getByRole('dialog', { name: '批量移入回收站' })
  await trashDialog.getByRole('button', { name: '确认移入回收站', exact: true }).click()
  await expect(trashDialog.getByText('已处理 2 项')).toBeVisible()
  await trashDialog.getByRole('button', { name: '完成', exact: true }).click()

  // 2. 切换回收站筛选 -> 批量恢复1个 -> 批量永久删除1个 -> 清空回收站
  await chooseSelectOption(page, page, '按状态筛选文稿', '回收站')
  await page.getByLabel('选择文稿：年度复盘文稿').check()
  await page.getByRole('button', { name: '批量恢复', exact: true }).click()
  const restoreDialog = page.getByRole('dialog', { name: '批量恢复文稿' })
  await restoreDialog.getByRole('button', { name: '确认批量恢复', exact: true }).click()
  await expect(restoreDialog.getByText('已处理 1 项')).toBeVisible()
  await restoreDialog.getByRole('button', { name: '完成', exact: true }).click()

  await page.getByLabel('选择文稿：产品发布规划').check()
  await page.getByRole('button', { name: '批量永久删除', exact: true }).click()
  const purgeSelDialog = page.getByRole('dialog', { name: '批量永久删除文稿' })
  await purgeSelDialog.getByLabel('我确认永久删除这些回收站文稿，并理解删除后无法恢复。').check()
  await purgeSelDialog.getByRole('button', { name: '确认永久删除', exact: true }).click()
  await purgeSelDialog.getByRole('button', { name: '完成', exact: true }).click()

  await page.getByRole('button', { name: '清空回收站', exact: true }).click()
  const purgeAllDialog = page.getByRole('dialog', { name: '清空回收站' })
  await purgeAllDialog.getByLabel('我确认永久删除这些回收站文稿，并理解删除后无法恢复。').check()
  await purgeAllDialog.getByRole('button', { name: '确认清空回收站', exact: true }).click()
  await expect(purgeAllDialog.getByText('已处理 1 项')).toBeVisible()
  await purgeAllDialog.getByRole('button', { name: '完成', exact: true }).click()

  // 切回活跃文稿，测试导出取消
  await chooseSelectOption(page, page, '按状态筛选文稿', '全部状态')
  await openDeckExports(page)
  const exportDialog = page.getByRole('dialog', { name: '导出历史' })
  await exportDialog.getByRole('button', { name: '取消导出', exact: true }).click()
  await expect(exportDialog.getByText('已取消', { exact: true })).toBeVisible()
  await exportDialog.getByRole('button', { name: '关闭', exact: true }).click()

  // 3. 定时任务：清空生效边界 & 删除定时任务
  await navigate(page, '定时任务')
  await page.getByRole('button', { name: /每周期质检定时/ }).click()
  const schedDialog = page.getByRole('dialog', { name: '编辑定时任务' })
  await schedDialog.getByRole('button', { name: '清空开始时间', exact: true }).click()
  await schedDialog.getByRole('button', { name: '清空结束时间', exact: true }).click()
  await schedDialog.getByRole('button', { name: '保存定时规则', exact: true }).click()
  await expect(schedDialog.getByText('已保存', { exact: false })).toBeVisible()

  await schedDialog.getByRole('button', { name: '删除定时任务', exact: true }).click()
  await schedDialog.getByRole('button', { name: '确认删除此定时任务', exact: true }).click()
  await expect(page.getByText('每周期质检定时')).toHaveCount(0)

  // 4. 创作工作区：查看过往质检记录与结果
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('button', { name: '内容检查', exact: true }).click()
  const qDialog = page.getByRole('dialog', { name: '检查已保存版本', exact: true })
  await expect(qDialog.getByText('过往检查记录')).toBeVisible()
  await qDialog.getByRole('button', { name: '查看结果', exact: true }).click()
  await expect(qDialog.getByText('过往检查发现的口径差异')).toBeVisible()
  await qDialog.getByRole('button', { name: '发起新的检查', exact: true }).click()
  await expect(qDialog.getByRole('button', { name: '开始检查', exact: true })).toBeVisible()

  const schedPatch = calls.find(
    (c) => c.path === `/schedules/${scheduleId}` && c.method === 'PATCH'
  )
  expect(schedPatch?.body).toMatchObject({ startsAt: null, endsAt: null })
  expect(calls.some((c) => c.path === `/schedules/${scheduleId}` && c.method === 'DELETE')).toBe(
    true
  )
  expect(calls.some((c) => c.path === `/tasks/${exportTaskId}/controls`)).toBe(true)
})

test('知识库跨范围迁移、资料单行删除、版本设当前与删除、团队来源与附件、模板导入/改名/激活/删版删模板', async ({
  page,
}, info) => {
  const { workspace, task } = draftFixture()
  workspace.writeControl = {
    mode: 'editable',
    controlEpoch: 0,
    generationTaskId: null,
    revision: 1,
  }
  const ownerId = draftIds.deck
  const deckId = draftIds.deck
  const teamId = uuid(60)
  const kbId = uuid(61)
  const sourceId = uuid(62)
  const v1Id = uuid(63)
  const v2Id = uuid(64)
  const tplId = uuid(65)
  const tplV1Id = uuid(66)
  const tplV2Id = uuid(67)
  const delTaskId = uuid(68)
  const msgTaskId = uuid(69)
  const tplCatAId = uuid(96)
  const tplCatBId = uuid(97)
  let tplCatBConflictOnce = true

  const teamActions = [
    'workspace.read',
    'workspace.manage',
    'knowledge.read',
    'knowledge.create',
    'knowledge.manage',
    'source.read',
    'source.manage',
    'template.read',
    'template.create',
    'template.manage',
    'asset.create',
    'asset.owner',
    'asset.read',
  ]

  let kb = {
    id: kbId,
    name: '战略规划资料库',
    description: '个人转团队示例',
    ownerId,
    workspaceId: null as string | null,
    visibility: 'private' as 'private' | 'workspace',
    revision: 1,
    documentCount: 1,
    enabledDocumentCount: 1,
  }

  let source = {
    id: sourceId,
    knowledgeBaseId: kbId,
    title: '财务白皮书',
    revision: 1,
    status: 'available' as const,
    currentVersionId: v1Id,
    indexGeneration: 0,
    activeTaskId: null,
    enabled: true,
    assetName: 'whitepaper.pdf',
    updatedAt: now,
    pendingVersionId: null,
    failedStage: null,
    failureCode: null,
    permissionVersion: 1,
    deletionRevision: 0,
    excerptPolicy: null,
    cleanupTaskId: null,
  }

  let sourceVersions = [
    {
      id: v1Id,
      sourceId,
      version: 1,
      assetId: uuid(70),
      assetName: 'whitepaper-v1.pdf',
      state: 'ready' as const,
      active: true,
      taskId: delTaskId,
      createdAt: now,
      parserSnapshot: null,
      parseArtifactAssetId: uuid(70),
      chunkerVersion: 'v1',
      chunkConfigVersion: 1,
      manifestHash: 'a'.repeat(64),
      failure: null,
    },
    {
      id: v2Id,
      sourceId,
      version: 2,
      assetId: uuid(71),
      assetName: 'whitepaper-v2.pdf',
      state: 'ready' as const,
      active: false,
      taskId: delTaskId,
      createdAt: now,
      parserSnapshot: null,
      parseArtifactAssetId: uuid(71),
      chunkerVersion: 'v1',
      chunkConfigVersion: 1,
      manifestHash: 'b'.repeat(64),
      failure: null,
    },
  ]

  let templates = [
    {
      id: tplId,
      name: '团队标准模板',
      ownerId,
      workspaceId: teamId,
      visibility: 'workspace' as const,
      revision: 1,
      status: 'draft' as 'draft' | 'inactive' | 'published',
      publishedVersionId: null,
      catalogMetadata: { purpose: '季度汇报', style: '极简' },
    },
    {
      id: tplCatAId,
      name: '目录直删模板A',
      ownerId,
      workspaceId: teamId,
      visibility: 'workspace' as const,
      revision: 1,
      status: 'published' as 'draft' | 'inactive' | 'published',
      publishedVersionId: tplV1Id,
      catalogMetadata: { purpose: '产品发布', style: '深色商务' },
    },
    {
      id: tplCatBId,
      name: '列表直删模板B',
      ownerId,
      workspaceId: teamId,
      visibility: 'workspace' as const,
      revision: 1,
      status: 'inactive' as 'draft' | 'inactive' | 'published',
      publishedVersionId: null,
      catalogMetadata: { purpose: '内部复盘', style: '简约' },
    },
  ]

  let tplVersions = [
    {
      id: tplV1Id,
      templateId: tplId,
      revision: 1,
      sourceAssetId: ownerId,
      status: 'draft' as const,
      mapping: null,
      validationId: null,
      blockingIssueCount: 0,
      parserSnapshot: null,
      capabilityReport: null,
      contentSha256: null,
      fontManifestHash: null,
      mappingHash: null,
      generationReadiness: { state: 'blocked' as const, packageHash: null, issues: [] },
    },
    {
      id: tplV2Id,
      templateId: tplId,
      revision: 2,
      sourceAssetId: ownerId,
      status: 'draft' as const,
      mapping: null,
      validationId: null,
      blockingIssueCount: 0,
      parserSnapshot: null,
      capabilityReport: null,
      contentSha256: null,
      fontManifestHash: null,
      mappingHash: null,
      generationReadiness: { state: 'blocked' as const, packageHash: null, issues: [] },
    },
  ]

  const calls: { method: string; path: string; workspaceHeader?: string; body: unknown }[] = []

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.replace('/api/v1', '')
    const method = req.method()

    if (method !== 'GET') {
      calls.push({
        method,
        path,
        workspaceHeader: req.headers()['x-workspace-id'],
        body: req.postData() ? req.postDataJSON() : undefined,
      })
    }

    if (path === '/me') {
      return route.fulfill(
        protocolResponse({
          json: {
            user: { id: ownerId, displayName: '知识模板测试员' },
            csrfToken: 'crud-csrf',
            personalActions: [
              'deck.read',
              'deck.edit',
              'authoring.read',
              'authoring.write',
              'ai.use',
              'knowledge.read',
              'knowledge.create',
              'knowledge.manage',
              'source.read',
              'source.manage',
              'template.read',
              'template.create',
              'template.manage',
              'asset.create',
              'asset.owner',
              'asset.read',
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
          },
        })
      )
    }

    if (path === '/workspaces') {
      return route.fulfill(
        protocolResponse({
          json: list([
            { id: teamId, name: '品牌团队', revision: 1, status: 'active', actions: teamActions },
          ]),
        })
      )
    }

    if (path === `/workspaces/${teamId}`) {
      return route.fulfill(
        protocolResponse({
          json: {
            id: teamId,
            name: '品牌团队',
            revision: 1,
            status: 'active',
            actions: teamActions,
          },
        })
      )
    }

    if (path === '/knowledge-bases') {
      const wsParam = req.headers()['x-workspace-id'] || url.searchParams.get('workspaceId')
      const matches = wsParam
        ? kb.workspaceId === wsParam
          ? [kb]
          : []
        : kb.visibility === 'private'
          ? [kb]
          : []
      return route.fulfill(protocolResponse({ json: list(matches) }))
    }

    if (path === `/knowledge-bases/${kbId}`) {
      if (method === 'PATCH') {
        expect(req.headers()['if-match']).toBe(`"${kb.revision}"`)
        const patch = req.postDataJSON() as {
          visibility?: 'private' | 'workspace'
          workspaceId?: string | null
        }
        kb = { ...kb, ...patch, revision: kb.revision + 1 }
      }
      return route.fulfill(protocolResponse({ json: kb, headers: { etag: `"${kb.revision}"` } }))
    }

    if (path === `/knowledge-bases/${kbId}/documents`) {
      return route.fulfill(protocolResponse({ json: list([source]) }))
    }

    if (path === `/source-documents/${sourceId}`) {
      if (method === 'DELETE') {
        expect(req.headers()['if-match']).toBe(`"${source.revision}"`)
        expect(req.postDataJSON()).toEqual({ excerptPolicy: 'remove_excerpts' })
        const receipt = {
          requestId: uuid(81),
          resourceId: sourceId,
          taskId: delTaskId,
          statusUrl: `/api/v1/tasks/${delTaskId}`,
          resourceUrl: `/api/v1/source-documents/${sourceId}`,
          affectedCitationCount: 2,
        }
        expect(publicValidator.check('SourceDeletionAccepted', receipt)).toEqual([])
        return route.fulfill(protocolResponse({ status: 202, json: receipt }))
      }
      return route.fulfill(
        protocolResponse({ json: source, headers: { etag: `"${source.revision}"` } })
      )
    }

    if (path === `/source-documents/${sourceId}/active-version` && method === 'PUT') {
      expect(req.headers()['if-match']).toBe(`"${source.revision}"`)
      const body = req.postDataJSON() as ActiveSourceVersionInput
      expect(publicValidator.check('ActiveSourceVersionInput', body)).toEqual([])
      source = { ...source, currentVersionId: body.versionId, revision: source.revision + 1 }
      sourceVersions = sourceVersions.map((v) => ({ ...v, active: v.id === body.versionId }))
      return route.fulfill(
        protocolResponse({ json: source, headers: { etag: `"${source.revision}"` } })
      )
    }

    if (path === `/source-documents/${sourceId}/versions`) {
      return route.fulfill(protocolResponse({ json: list(sourceVersions) }))
    }

    const svDeleteMatch = path.match(new RegExp(`^/source-documents/${sourceId}/versions/([^/]+)$`))
    if (svDeleteMatch && method === 'DELETE') {
      expect(req.headers()['if-match']).toBe(`"${source.revision}"`)
      sourceVersions = sourceVersions.filter((v) => v.id !== svDeleteMatch[1])
      return route.fulfill(protocolResponse({ status: 204 }))
    }

    if (path === '/decks') {
      return route.fulfill(protocolResponse({ json: list([workspace.deck]) }))
    }

    if (path === `/decks/${deckId}/workspace`) {
      return route.fulfill(protocolResponse({ json: workspace }))
    }

    if (path === `/decks/${deckId}/brief` || path === `/decks/${deckId}/outline`) {
      return route.fulfill(
        protocolResponse({ status: 404, json: { code: 'RESOURCE_NOT_FOUND', message: '尚未生成' } })
      )
    }

    if (path === `/decks/${deckId}/messages` && method === 'GET') {
      return route.fulfill(protocolResponse({ json: { items: [], nextCursor: null } }))
    }

    if (path === `/decks/${deckId}/proposals`) {
      return route.fulfill(protocolResponse({ json: { items: [], nextCursor: null } }))
    }

    if (path === `/decks/${deckId}/source-policy` && method === 'GET') {
      return route.fulfill(
        protocolResponse({
          json: workspace.sourcePolicy,
          headers: { etag: `"${workspace.sourcePolicy.revision}"` },
        })
      )
    }

    if (path === `/tasks/${msgTaskId}` && method === 'GET') {
      return route.fulfill(
        protocolResponse({
          json: {
            ...task,
            id: msgTaskId,
            state: 'succeeded',
            waitReason: null,
            progress: {
              phase: 'completed',
              completedUnits: 1,
              totalUnits: 1,
              message: '处理完成',
              pageProgress: null,
            },
          },
          headers: { etag: `"${task.revision}"` },
        })
      )
    }

    if (path === `/decks/${deckId}/source-policies` && method === 'POST') {
      workspace.sourcePolicy = {
        ...workspace.sourcePolicy,
        revision: workspace.sourcePolicy.revision + 1,
        policy: req.postDataJSON(),
      }
      return route.fulfill(protocolResponse({ status: 201, json: workspace.sourcePolicy }))
    }

    if (path === `/decks/${deckId}/messages` && method === 'POST') {
      return route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: uuid(82),
            resourceId: uuid(82),
            messageId: uuid(82),
            taskId: msgTaskId,
            statusUrl: `/api/v1/tasks/${msgTaskId}`,
            resourceUrl: `/api/v1/messages/${uuid(82)}`,
          },
        })
      )
    }

    if (path === '/templates') {
      const scope = req.headers()['x-workspace-id'] || url.searchParams.get('workspaceId')
      return route.fulfill(protocolResponse({ json: list(scope === teamId ? templates : []) }))
    }

    const tplMatch = path.match(/^\/templates\/([^/]+)$/)
    if (tplMatch) {
      const targetIdx = templates.findIndex((t) => t.id === tplMatch[1])
      if (targetIdx === -1) {
        return route.fulfill(
          protocolResponse({
            status: 404,
            json: { code: 'RESOURCE_NOT_FOUND', message: '模板不存在' },
          })
        )
      }
      const target = templates[targetIdx]
      if (method === 'PATCH') {
        expect(req.headers()['if-match']).toBe(`"${target.revision}"`)
        const body = req.postDataJSON() as { name: string }
        templates[targetIdx] = { ...target, name: body.name, revision: target.revision + 1 }
      }
      if (method === 'DELETE') {
        expect(req.headers()['if-match']).toBe(`"${target.revision}"`)
        if (target.id === tplCatBId && tplCatBConflictOnce) {
          tplCatBConflictOnce = false
          templates[targetIdx] = { ...target, revision: target.revision + 1 }
          return route.fulfill(
            protocolResponse({
              status: 412,
              json: { code: 'PRECONDITION_FAILED', message: '模板版本已变更' },
            })
          )
        }
        templates = templates.filter((t) => t.id !== target.id)
        return route.fulfill(protocolResponse({ status: 204 }))
      }
      return route.fulfill(
        protocolResponse({
          json: templates[targetIdx],
          headers: { etag: `"${templates[targetIdx].revision}"` },
        })
      )
    }

    if (path === `/templates/${tplId}/deactivation` && method === 'POST') {
      templates[0] = { ...templates[0], status: 'inactive', revision: templates[0].revision + 1 }
      return route.fulfill(
        protocolResponse({ json: templates[0], headers: { etag: `"${templates[0].revision}"` } })
      )
    }

    if (path === `/templates/${tplId}/activation` && method === 'POST') {
      templates[0] = { ...templates[0], status: 'draft', revision: templates[0].revision + 1 }
      return route.fulfill(
        protocolResponse({ json: templates[0], headers: { etag: `"${templates[0].revision}"` } })
      )
    }

    if (path === `/templates/${tplId}/versions`) {
      return route.fulfill(protocolResponse({ json: list(tplVersions) }))
    }

    const tvMatch = path.match(/^\/template-versions\/([^/]+)$/)
    if (tvMatch) {
      const tv = tplVersions.find((v) => v.id === tvMatch[1])
      if (method === 'DELETE' && tv) {
        expect(req.headers()['if-match']).toBe(`"${tv.revision}"`)
        tplVersions = tplVersions.filter((v) => v.id !== tv.id)
        return route.fulfill(protocolResponse({ status: 204 }))
      }
      if (tv) {
        return route.fulfill(protocolResponse({ json: tv, headers: { etag: `"${tv.revision}"` } }))
      }
    }

    if (path.endsWith('/preview')) {
      return route.fulfill(protocolResponse({ status: 404, json: { message: '无封面' } }))
    }

    if (path.endsWith('/events')) {
      return route.fulfill(
        protocolResponse({ contentType: 'text/event-stream', body: ': fixture\n\n' })
      )
    }

    if (path === '/roles' || path === '/permissions') {
      return route.fulfill(protocolResponse({ json: { items: [], nextCursor: null } }))
    }

    return route.fulfill(protocolResponse({ json: list([]) }))
  })

  await page.goto('/')

  // 1. 知识库跨范围迁移：个人 -> 品牌团队
  await navigate(page, '我的知识库')
  await page.getByRole('button', { name: '编辑知识库', exact: true }).click()
  const kbDialog = page.getByRole('dialog', { name: '知识库详情' })
  await chooseSelectOption(page, kbDialog, '共享范围', '品牌团队')
  await kbDialog.getByRole('button', { name: '保存知识库', exact: true }).click()
  await chooseSelectOption(page, page, '知识库范围', '品牌团队')
  await expect(page.getByRole('button', { name: '战略规划资料库' })).toBeVisible()

  // 2. 资料版本设当前 + 删除 spare 版本 + 单行删除资料（受影响引用统计）
  await page.getByRole('button', { name: '查看资料', exact: true }).click()
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  const verPanel = page.getByRole('region', { name: '财务白皮书 · 原件版本' })
  await verPanel
    .getByRole('row', { name: /whitepaper-v2\.pdf/ })
    .getByText('版本操作', { exact: true })
    .click()
  await verPanel
    .getByRole('row', { name: /whitepaper-v2\.pdf/ })
    .getByRole('button', { name: '设为当前版本', exact: true })
    .click()
  await expect(
    verPanel
      .getByRole('row', { name: /whitepaper-v2\.pdf/ })
      .getByRole('cell', { name: '已就绪 · 当前有效版', exact: true })
  ).toBeVisible()
  await verPanel
    .getByRole('row', { name: /whitepaper-v1\.pdf/ })
    .getByText('版本操作', { exact: true })
    .click()
  await verPanel
    .getByRole('row', { name: /whitepaper-v1\.pdf/ })
    .getByRole('button', { name: '删除版本', exact: true })
    .click()
  await verPanel.getByRole('button', { name: '确认删除版本', exact: true }).click()
  await expect(verPanel.getByText('whitepaper-v1.pdf')).toHaveCount(0)

  await page.getByRole('button', { name: '关闭版本列表', exact: true }).click()
  await page.getByRole('button', { name: '删除', exact: true }).click()
  const srcDelDialog = page.getByRole('dialog', { name: '删除资料' })
  await srcDelDialog.getByLabel('我确认删除此资料，并在既有引用处移除摘录内容').check()
  await srcDelDialog.getByRole('button', { name: '确认删除资料', exact: true }).click()
  await expect(srcDelDialog.getByText('已受理删除任务（受影响已有引用 2 条）')).toBeVisible()
  await srcDelDialog.getByRole('button', { name: '完成', exact: true }).click()

  // 3. 创作中选团队固定资料版本到来源范围 + 选团队资料版本作为消息附件
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('button', { name: '选择知识库', exact: true }).click()
  const policyDrawer = page.getByRole('dialog', { name: '选择创作知识库', exact: true })
  await chooseSelectOption(page, policyDrawer, '浏览范围', '品牌团队')
  await policyDrawer.getByRole('button', { name: '选择固定版本', exact: true }).click()
  await policyDrawer.getByRole('button', { name: '选定版本', exact: true }).click()
  await policyDrawer.getByLabel(/第 2 版 · whitepaper-v2\.pdf/).check()
  await policyDrawer.getByRole('button', { name: '保存来源范围', exact: true }).click()
  await expect(policyDrawer).toBeHidden()

  await page.getByText('消息附件', { exact: true }).click()
  await chooseSelectOption(page, page, '知识库范围', '团队：品牌团队')
  await chooseSelectOption(page, page, '知识库', '战略规划资料库')
  await page.getByRole('button', { name: '选择原件版本', exact: true }).click()
  await page.getByRole('button', { name: '附加此版本', exact: true }).click()
  await page.getByLabel('消息', { exact: true }).fill('参考财务白皮书团队版')
  await page.getByRole('button', { name: '发送消息', exact: true }).click()
  await expect.poll(() => calls.some((c) => c.path === `/decks/${deckId}/messages`)).toBe(true)

  // 4. 模板：团队导入按钮开启、卡片与列表直接删模板（含412冲突恢复与多视口截图）、版本区改名/启停/删版删模板
  await navigate(page, '模板与布局')
  await chooseSelectOption(page, page, '模板范围', '品牌团队')
  await expect(page.getByRole('button', { name: '＋ 导入模板', exact: true })).toBeEnabled()
  await expect(page.locator('.catalog-cards article')).toHaveCount(3)

  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ] as const) {
    await page.setViewportSize({ width, height })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`crud-templates-catalog-${width}x${height}.png`),
      fullPage: true,
    })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })

  // 4a. 卡片视图直接点击“删除”
  const cardA = page.locator('.catalog-cards article').filter({ hasText: '目录直删模板A' })
  await cardA.getByRole('button', { name: /的更多操作$/ }).click()
  await page.getByRole('menuitem', { name: '删除', exact: true }).click()
  const tplDeleteDialog = page.getByRole('dialog', { name: '删除模板', exact: true })
  await expect(tplDeleteDialog.getByText('目录直删模板A')).toBeVisible()
  await checkDesktopDialog(page, tplDeleteDialog, info, 'crud-template-delete-dialog')
  await tplDeleteDialog.getByRole('button', { name: '确认删除模板', exact: true }).click()
  await expect(tplDeleteDialog).toBeHidden()
  await expect(page.getByText('模板已删除。', { exact: true })).toBeVisible()
  await expect(page.getByText('目录直删模板A')).toHaveCount(0)

  // 4b. 列表视图直接点击“删除”（先遇 412 冲突，刷新状态后再确认删除）
  await page.getByRole('button', { name: '列表', exact: true }).click()
  await page.screenshot({
    path: info.outputPath('crud-templates-list-1440x1000.png'),
    fullPage: true,
  })
  const rowB = page.getByRole('row', { name: /列表直删模板B/ })
  await rowB.getByRole('button', { name: '删除', exact: true }).click()
  const tplListDeleteDialog = page.getByRole('dialog', { name: '删除模板', exact: true })
  await tplListDeleteDialog.getByRole('button', { name: '确认删除模板', exact: true }).click()
  await expect(
    tplListDeleteDialog.getByText('模板状态已被其他操作更新，请点击“刷新状态”核对后再删除。')
  ).toBeVisible()
  await tplListDeleteDialog.getByRole('button', { name: '刷新状态', exact: true }).click()
  await tplListDeleteDialog.getByRole('button', { name: '确认删除模板', exact: true }).click()
  await expect(tplListDeleteDialog).toBeHidden()
  await expect(page.getByText('列表直删模板B')).toHaveCount(0)

  // 4c. 版本区管理：改名、停用、重激活、删除未发布版本、删除模板
  await page.getByRole('button', { name: '查看版本', exact: true }).click()
  await page.getByText('共享与模板管理', { exact: true }).click()
  await page.getByLabel('模板名称', { exact: true }).fill('团队品牌规范新版')
  await page.getByRole('button', { name: '修改模板名称', exact: true }).click()
  await page.getByRole('button', { name: '停用模板', exact: true }).click()
  await page.getByRole('button', { name: '重新启用模板', exact: true }).click()

  await page.getByRole('button', { name: '查看报告与布局', exact: true }).first().click()
  await page.getByRole('button', { name: '删除此版本', exact: true }).click()
  await page.getByRole('button', { name: '确认删除此版本', exact: true }).click()

  await page.getByRole('button', { name: '删除模板', exact: true }).click()
  await page.getByRole('button', { name: '确认删除模板', exact: true }).click()
  await expect(page.getByText('团队品牌规范新版')).toHaveCount(0)

  const policyCall = calls.find((c) => c.path === `/decks/${deckId}/source-policies`)
  expect(policyCall?.workspaceHeader).toBe(teamId)
  expect(policyCall?.body).toMatchObject({ sourceVersionIds: [v2Id] })
  const msgCall = calls.find((c) => c.path === `/decks/${deckId}/messages`)
  expect(msgCall?.workspaceHeader).toBe(teamId)
})
