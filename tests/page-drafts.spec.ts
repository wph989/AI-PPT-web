import { unloadFixturePage, fixtureRecoveryKey, protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { publicValidator } from '@aippt/protocol/validate'
import { navigate, openConversation } from './navigation'
import { draftFixture, draftIds, draftNow, hash, updateDraftHashes } from './page-draft-fixture'

test.afterEach(unloadFixturePage)

async function recoveryCount(page: Page) {
  return page.evaluate(async (databaseName) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      return await new Promise<number>((resolve, reject) => {
        const request = db.transaction('previews').objectStore('previews').count()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    } finally {
      db.close()
    }
  }, fixtureRecoveryKey('aippt-page-preview-recovery'))
}

async function routeDraft(
  page: Page,
  fixture = draftFixture(),
  diagnostic?: (request: { key: string; body: unknown }) => number,
  workspaceId?: string
) {
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: null,
    snapshotAt: draftNow,
  })
  for (const [schema, value] of [
    ['PageDraftEnvelope', fixture.envelope],
    ['WorkspaceSnapshot', fixture.workspace],
    ['Task', fixture.task],
  ] as const)
    expect(publicValidator.check(schema, value)).toEqual([])
  const requests: { key: string; body: unknown }[] = []
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === `/decks/${draftIds.deck}/plans/${fixture.task.planVersion}`) {
      if (route.request().headers()['x-workspace-id'] !== workspaceId)
        return route.fulfill(
          protocolResponse({
            status: 404,
            json: { code: 'RESOURCE_NOT_FOUND', message: '目标范围不匹配' },
          })
        )
      return route.fulfill(
        protocolResponse({
          json: {
            deckId: draftIds.deck,
            taskId: draftIds.task,
            instructionId: draftIds.step,
            planVersion: fixture.task.planVersion,
            status: 'active',
            steps: [],
            preservedPageIds: [],
            pendingDecisions: [],
            createdAt: draftNow,
          },
        })
      )
    }
    if (path.endsWith('/page-draft') || path.endsWith('/conversion-diagnostics'))
      expect(route.request().headers()['x-workspace-id']).toBe(workspaceId)
    if (path.endsWith('/conversion-diagnostics')) {
      const request = {
        key: route.request().headers()['idempotency-key'],
        body: route.request().postDataJSON(),
      }
      requests.push(request)
      const status = diagnostic?.(request) ?? 202
      await route.fulfill(
        protocolResponse({
          status,
          json:
            status === 202
              ? {
                  ...fixture.envelope.receipt,
                  draftHash: (request.body as { draftHash: string }).draftHash,
                  state: 'conversion_failed',
                }
              : { code: 'UNAVAILABLE', message: '反馈结果尚未确认' },
        })
      )
      return
    }
    const data =
      path === '/me'
        ? {
            user: { id: draftIds.deck, displayName: '页面草稿用户' },
            csrfToken: 'test',
            personalActions: [
              'deck.read',
              'deck.edit',
              'authoring.read',
              'authoring.write',
              'ai.use',
              'task.read',
              'asset.create',
              'asset.owner',
              'asset.read',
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
          ? list(
              workspaceId
                ? [{ id: workspaceId, name: '草稿资源团队', revision: 1, actions: ['ai.use'] }]
                : []
            )
          : path === '/decks'
            ? list([fixture.workspace.deck])
            : path.endsWith('/workspace')
              ? fixture.workspace
              : path.endsWith('/messages') || path.endsWith('/proposals')
                ? list([])
                : path === `/tasks/${draftIds.task}`
                  ? fixture.task
                  : path.endsWith('/steps')
                    ? list([
                        {
                          id: draftIds.step,
                          taskId: draftIds.task,
                          stepKey: 'execute',
                          stepGeneration: 1,
                          handlerVersion: 'agent-execute-v2',
                          inputHash: fixture.envelope.draft.inputHash,
                          state: 'waiting',
                          waitReason: 'frontend_conversion',
                          executionEpoch: 1,
                          nextAttemptAt: null,
                          checkpoint: null,
                          artifactIds: [],
                          operationId: null,
                          invocationIds: [],
                          error: null,
                          updatedAt: draftNow,
                          planVersion: fixture.task.planVersion,
                        },
                      ])
                    : path.endsWith('/page-draft')
                      ? fixture.envelope
                      : null
    await route.fulfill(
      protocolResponse({
        status: data ? 200 : 404,
        json: data ?? { code: 'NOT_FOUND', message: '无夹具' },
      })
    )
  })
  return requests
}
function routePreviewUpload(
  page: Page,
  fixture: ReturnType<typeof draftFixture>,
  options: { partial?: boolean; workspaceId?: string } = {}
) {
  const uploadId = '00000000-0000-4000-8000-000000000006'
  let input: Record<string, unknown> = {},
    puts = 0,
    completions = 0,
    status: 'uploading' | 'verifying' | 'ready' = 'uploading'
  const bytes: Buffer[] = []
  const createKeys: string[] = []
  const setup = Promise.all([
    page.route('https://preview.example/**', async (route) => {
      puts++
      const body = route.request().postDataBuffer()
      if (body) bytes.push(body)
      await route.fulfill(
        protocolResponse({
          status: options.partial && puts === 1 ? 503 : 200,
          headers: {
            etag: '"png-etag"',
            'access-control-allow-origin': '*',
            'access-control-expose-headers': 'etag',
          },
        })
      )
    }),
    page.route('**/api/v1/uploads**', async (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname.replace('/api/v1', '')
      expect(req.headers()['x-workspace-id']).toBeUndefined()
      if (path.endsWith('/completion')) {
        completions++
        status = options.partial || options.partial === undefined ? 'ready' : 'verifying'
        await route.fulfill(
          protocolResponse({
            status: options.partial === false ? 503 : 202,
            json:
              options.partial === false
                ? { code: 'UNAVAILABLE', message: '上传完成响应丢失' }
                : {
                    requestId: uploadId,
                    resourceId: uploadId,
                    taskId: draftIds.task,
                    statusUrl: `/api/v1/tasks/${draftIds.task}`,
                    resourceUrl: `/api/v1/uploads/${uploadId}`,
                  },
          })
        )
        return
      }
      if (req.method() === 'POST') {
        input = req.postDataJSON()
        createKeys.push(req.headers()['idempotency-key'])
      }
      const upload = {
        id: uploadId,
        status,
        expiresAt: '2099-01-01T00:00:00Z',
        parts:
          status === 'uploading'
            ? [
                {
                  partNumber: 1,
                  offsetBytes: 0,
                  lengthBytes: input.sizeBytes,
                  url: 'https://preview.example/part',
                },
              ]
            : [],
        assetId: status === 'ready' ? uploadId : null,
        purpose: 'page_preview',
        revision: 1,
        taskId: null,
        failure: null,
        configVersion: 1,
        actualSha256: status === 'ready' ? input.sha256 : null,
        pagePreview: input.pagePreview,
      }
      expect(publicValidator.check('UploadSession', upload)).toEqual([])
      await route.fulfill(protocolResponse({ json: upload }))
    }),
    page.route('**/api/v1/tasks/**/page-candidates', async (route) => {
      const req = route.request()
      expect(req.headers()['x-workspace-id']).toBe(options.workspaceId)
      const body = req.postDataJSON()
      expect(publicValidator.check('SubmitPageCandidate', body)).toEqual([])
      fixture.envelope.receipt = {
        ...fixture.envelope.receipt,
        candidateId: uploadId,
        candidateSha256: hash({
          taskId: draftIds.task,
          stepId: draftIds.step,
          stepGeneration: body.stepGeneration,
          draftHash: body.draftHash,
          page: body.page,
          renderManifest: body.renderManifest,
        }),
        state: 'adopted',
        operationId: uploadId,
        contentRevision: 2,
        proposalMessageId: uploadId,
      }
      await route.fulfill(protocolResponse({ status: 202, json: fixture.envelope.receipt }))
    }),
  ])
  return {
    setup,
    bytes,
    createKeys,
    puts: () => puts,
    completions: () => completions,
    markReady: () => {
      status = 'ready'
    },
  }
}
async function open(page: Page) {
  await page.goto('/')
  await navigate(page, '我的演示文稿')
  await openConversation(page)
}

test('已采用页面直接展示保存结果；无权限时仅展示预览且不触发候选提交', async ({ page }, info) => {
  const adoptedFixture = draftFixture()
  adoptedFixture.envelope.receipt = {
    ...adoptedFixture.envelope.receipt,
    state: 'adopted',
    candidateId: draftIds.shape,
    candidateSha256: 'a'.repeat(64),
    operationId: draftIds.shape,
    contentRevision: 2,
    proposalMessageId: draftIds.shape,
  }
  await routeDraft(page, adoptedFixture)
  await open(page)
  await expect(page.getByText('页面已保存', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '确认采用此页面', exact: true })).toHaveCount(0)
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await page.screenshot({
      path: info.outputPath(`candidate-adopted-${width}x${height}.png`),
      fullPage: true,
    })
  }
})

test('浏览器预览存储失败时不发起上传，保留可见错误并支持重试', async ({ page }) => {
  await routeDraft(page)
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'previews') throw new DOMException('quota', 'QuotaExceededError')
      return put.apply(this, args)
    }
  })
  let uploads = 0
  await page.route('**/api/v1/uploads', async (route) => {
    uploads++
    await route.abort()
  })
  await open(page)
  await expect(page.getByRole('img', { name: '页面草稿预览', exact: true })).toBeVisible()
  await expect(page.getByText(/本地预览恢复数据保存失败/)).toBeVisible()
  await page.getByRole('button', { name: '核对并继续提交页面', exact: true }).click()
  await expect(page.getByText(/本地预览恢复数据保存失败/)).toBeVisible()
  expect(uploads).toBe(0)
})

for (const expired of [false, true]) {
  test(`预览隔离与${expired ? '过期会话退出' : '正常退出'}清理自身，拒绝迟到写入`, async ({
    page,
  }) => {
    const fixture = draftFixture()
    await routeDraft(page, fixture)
    await page.route('**/api/v1/uploads', (route) =>
      route.fulfill(
        protocolResponse({ status: 503, json: { code: 'UNAVAILABLE', message: '创建结果未知' } })
      )
    )
    let loggedOut = false
    await page.route('**/api/v1/auth/logout', (route) => {
      loggedOut = true
      return route.fulfill(
        protocolResponse(
          expired
            ? { status: 401, json: { code: 'SESSION_EXPIRED', message: '会话已过期' } }
            : { json: { localSessionRevoked: true, endSessionUrl: null } }
        )
      )
    })
    await page.route('**/api/v1/me', (route) =>
      loggedOut
        ? route.fulfill(
            protocolResponse({
              status: 401,
              json: { code: 'SESSION_EXPIRED', message: '会话已过期' },
            })
          )
        : route.fallback()
    )
    await open(page)
    await expect(page.getByText('创建结果未知')).toBeVisible()
    const result = await page.evaluate(
      async ({ receipt, ids }) => {
        const modulePath = '/src/modules/authoring/preview-recovery.ts'
        const { savePreviewRecovery, restorePreviewRecovery } = await import(modulePath)
        const own = await restorePreviewRecovery(ids.deck, ids.deck, ids.task, receipt)
        if (!own) throw new Error('原PNG未保存')
        const valid = () => true
        await savePreviewRecovery('other-owner', ids.deck, ids.task, own.command, own.blob, valid)
        const isolated = await Promise.all([
          restorePreviewRecovery('unknown-owner', ids.deck, ids.task, receipt),
          restorePreviewRecovery(ids.deck, 'another-deck', ids.task, receipt),
          restorePreviewRecovery(ids.deck, ids.deck, 'another-task', receipt),
          restorePreviewRecovery(ids.deck, ids.deck, ids.task, {
            ...receipt,
            draftHash: 'b'.repeat(64),
          }),
        ])
        let rejected = false,
          checks = 0
        try {
          await savePreviewRecovery(
            'late-owner',
            ids.deck,
            ids.task,
            own.command,
            own.blob,
            () => ++checks === 1
          )
        } catch {
          rejected = true
        }
        return { isolated, rejected }
      },
      { receipt: fixture.envelope.receipt, ids: draftIds }
    )
    expect(result).toEqual({ isolated: [null, null, null, null], rejected: true })
    expect(await recoveryCount(page)).toBe(2)
    await page.getByRole('button', { name: '账号菜单', exact: true }).click()
    await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
    await expect.poll(() => recoveryCount(page)).toBe(1)
    expect(
      await page.evaluate(
        (storageKey) => Object.keys(sessionStorage).some((key) => key.startsWith(storageKey)),
        fixtureRecoveryKey('aippt:page-feedback:00000000-0000-4000-8000-000000000001:')
      )
    ).toBe(false)
    await expect(page.getByRole('img', { name: '页面草稿预览', exact: true })).toHaveCount(0)
  })
}

for (const { partial, workspaceId } of [
  { partial: false },
  { partial: true },
  { partial: false, workspaceId: '00000000-0000-4000-8000-000000000099' },
]) {
  test(`${workspaceId ? '团队任务' : '个人任务'}生成页面${partial ? '未完成PUT' : '完成未知'}刷新恢复并自动写入`, async ({
    page,
  }) => {
    test.slow()
    const fixture = draftFixture()
    if (workspaceId) {
      // 自动意图切到生成会推进计划版本，恢复时必须取回同一代草稿。
      fixture.task.planVersion = 2
      fixture.envelope.draft.planVersion = 2
      fixture.envelope.draft.svgMarkup = fixture.envelope.draft.svgMarkup.replace(
        'viewBox="0 0 1440 810"',
        'width="1440" height="810"'
      )
      updateDraftHashes(fixture.envelope)
    }
    await routeDraft(page, fixture, undefined, workspaceId)
    const upload = routePreviewUpload(page, fixture, { partial, workspaceId })
    await upload.setup
    await open(page)
    await expect(page.getByRole('checkbox', { name: '启用实际画面检查' })).toHaveCount(0)
    await expect(
      page.getByText(partial ? '页面预览上传失败或存储未返回ETag。' : '上传完成响应丢失')
    ).toBeVisible()
    expect(upload.puts()).toBe(1)
    expect(await recoveryCount(page)).toBe(1)
    // 重开后只核对原上传；后台已验证的文件不能再次PUT。
    if (!partial) upload.markReady()
    await page.addInitScript(() => {
      // 若恢复错误地重新截图，直接失败；必须显示IndexedDB中的原始PNG。
      HTMLCanvasElement.prototype.toBlob = () => {
        throw new Error('刷新后不应重新截图')
      }
    })
    await page.reload()
    await navigate(page, '我的演示文稿')
    await openConversation(page)
    await expect(page.getByRole('img', { name: '页面草稿预览', exact: true })).toBeVisible()
    await page.getByRole('button', { name: '核对并继续提交页面', exact: true }).click()
    await expect(page.getByText('页面已转换并自动保存到当前文稿。')).toBeVisible()
    expect(await recoveryCount(page)).toBe(0)
    expect(upload.createKeys).toHaveLength(1)
    expect(upload.puts()).toBe(partial ? 2 : 1)
    if (partial) expect(upload.bytes[1]).toEqual(upload.bytes[0])
    expect(upload.completions()).toBe(1)
  })
}
test('P05草稿从活跃任务恢复，原生对象与实际PNG保持固定尺寸，桌面与键盘可用', async ({
  page,
}, info) => {
  const fixture = draftFixture()
  fixture.task.state = 'paused'
  fixture.task.waitReason = null
  await routeDraft(page, fixture)
  await page.goto('/')
  const originalSize = await page.evaluate(async () => {
    const modulePath = '/src/store/slides.ts'
    const { useSlidesStore } = await import(modulePath)
    return { width: useSlidesStore().viewportSize, ratio: useSlidesStore().viewportRatio }
  })
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  const image = page.getByRole('img', { name: '页面草稿预览', exact: true })
  await expect(image).toBeVisible()
  await expect(page.locator('#card')).toHaveCount(0)
  const result = await image.evaluate((img) => {
    const image = img as HTMLImageElement,
      canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      card: Array.from(ctx.getImageData(40, 60, 1, 1).data),
      background: Array.from(ctx.getImageData(800, 400, 1, 1).data),
    }
  })
  expect(result).toEqual({
    width: 1440,
    height: 810,
    card: [49, 87, 213, 255],
    background: [255, 255, 255, 255],
  })
  const currentSize = await page.evaluate(async () => {
    const modulePath = '/src/store/slides.ts'
    const { useSlidesStore } = await import(modulePath)
    return { width: useSlidesStore().viewportSize, ratio: useSlidesStore().viewportRatio }
  })
  expect(currentSize).toEqual(originalSize)
  await expect(page.getByText('已转换，正在写入文稿…', { exact: true })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: '启用实际画面检查' })).toHaveCount(0)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect
      .poll(async () =>
        image.evaluate((node) => {
          const bounds = node.getBoundingClientRect()
          return Math.abs(bounds.width / bounds.height - 720 / 405)
        })
      )
      .toBeLessThan(0.01)
    await page.screenshot({ path: info.outputPath(`page-draft-${width}.png`) })
  }
  await page.getByRole('button', { name: '刷新草稿', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: '刷新草稿', exact: true })).toBeEnabled()
  await expect(image).toBeVisible()
})
test('不支持转换返回局部诊断，5xx和重开反馈使用原身份，暂停只读', async ({ page }) => {
  const fixture = draftFixture()
  fixture.envelope.draft.svgMarkup = fixture.envelope.draft.svgMarkup.replace(
    'fill="#3157d5"',
    'fill="#3157d5" filter="url(#unsupported)"'
  )
  updateDraftHashes(fixture.envelope)
  let attempts = 0
  const requests = await routeDraft(page, fixture, () => (++attempts === 1 ? 503 : 202))
  await open(page)
  await expect(page.getByText('对象 card', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '反馈转换问题', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对原反馈', exact: true })).toBeVisible()
  expect(publicValidator.check('ConversionDiagnosticInput', requests[0].body)).toEqual([])
  await page.reload()
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('button', { name: '核对原反馈', exact: true }).click()
  expect(requests[1]).toEqual(requests[0])
  await expect(page.getByText('转换问题已反馈，等待后台修复。')).toBeVisible()
  fixture.task.state = 'paused'
  fixture.task.waitReason = null
  await page.getByRole('button', { name: '返回工作台', exact: true }).click()
  await openConversation(page)
  await expect(page.getByRole('button', { name: '反馈转换问题', exact: true })).toBeDisabled()
})
test('SVG安全、身份、比例、有限坐标和几何保护均拒绝静默降级', async ({ page }) => {
  await routeDraft(page)
  await page.goto('/')
  const fixture = draftFixture()
  const result = await page.evaluate(async (draft) => {
    const modulePath = '/src/modules/authoring/page-conversion.ts'
    const { convertPageDraft } = await import(modulePath)
    const variants = [
      [
        'DTD',
        draft.svgMarkup.replace('<svg', '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///secret">]><svg'),
      ],
      ['event', draft.svgMarkup.replace('<rect', '<rect onclick="alert(1)"')],
      ['script', draft.svgMarkup.replace('</svg>', '<script>alert(1)</script></svg>')],
      ['namespace', draft.svgMarkup.replace('<rect', '<rect xmlns="http://example.org"')],
      ['ratio', draft.svgMarkup.replace('1440 810', '1440 800')],
      ['identity', draft.svgMarkup.replace('id="card"', 'id="other"')],
      ['percentage', draft.svgMarkup.replace('width="360"', 'width="50%"')],
      ['shear', draft.svgMarkup.replace('<rect', '<rect transform="matrix(1 0 1 1 0 0)"')],
      [
        'composite',
        draft.svgMarkup.replace('<rect', '<g opacity="0.5"><rect').replace('</svg>', '</g></svg>'),
      ],
      [
        'nested',
        draft.svgMarkup
          .replace('<rect', '<svg viewBox="0 0 200 100"><rect')
          .replace('</svg>', '</svg></svg>'),
      ],
      ['ignored', draft.svgMarkup.replace('<rect', '<rect font-size="20"')],
      [
        'node-budget',
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 810">' +
          '<g/>'.repeat(20002) +
          '</svg>',
      ],
    ]
    return variants.map(([name, svgMarkup]) => {
      try {
        convertPageDraft({ ...draft, svgMarkup })
        return { name, code: 'accepted' }
      } catch (value) {
        return { name, code: (value as { issues: { code: string }[] }).issues[0].code }
      }
    })
  }, fixture.envelope.draft)
  expect(result).toHaveLength(12)
  expect(result.every((item) => item.code !== 'accepted')).toBe(true)
})
test('已有页完整SVG交给PPTist预览，最新身份和几何不变，旧画面与活动内容拒绝', async ({ page }) => {
  await routeDraft(page)
  await page.goto('/')
  const fixture = draftFixture()
  const draft = fixture.envelope.draft
  draft.mode = 'edit'
  draft.semanticPage.elements[0].geometry.x = 320
  draft.svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" data-native-model="page-svg-v1" viewBox="0 0 720 405"><g id="n_${draftIds.shape}" data-box="0 0 180 80" transform="translate(410 60) rotate(0) scale(1 1) translate(-90 -40)"><rect width="180" height="80" fill="#3157d5"/></g></svg>`
  const result = await page.evaluate(async (draft) => {
    const modulePath = '/src/modules/authoring/page-conversion.ts'
    const { convertPageDraft } = await import(modulePath)
    const converted = convertPageDraft(draft)
    const rejected: string[] = []
    for (const markup of [
      draft.svgMarkup.replace('translate(410 60)', 'translate(100 60)'),
      draft.svgMarkup.replace('<rect', '<rect onclick="alert(1)"'),
      draft.svgMarkup.replace('data-box="0 0 180 80"', 'data-box="0 0 100 80"'),
    ]) {
      try {
        convertPageDraft({ ...draft, svgMarkup: markup })
      } catch (error) {
        rejected.push((error as { issues: { code: string }[] }).issues[0].code)
      }
    }
    return {
      page: converted.page,
      id: converted.slide.elements[0].id,
      left: converted.slide.elements[0].left,
      width: converted.width,
      rejected,
    }
  }, draft)
  expect(result.page).toEqual(draft.semanticPage)
  expect(result.id).toBe(draftIds.shape)
  expect(result.left).toBe(320)
  expect(result.width).toBe(720)
  expect(result.rejected).toEqual(['SEMANTIC_MISMATCH', 'INVALID_SVG', 'SEMANTIC_MISMATCH'])
})
test('非零viewBox、局部变换与弧/曲线保持原生命令，锁定几何不能变成另一形状', async ({ page }) => {
  await routeDraft(page)
  await page.goto('/')
  const result = await page.evaluate(async (draft) => {
    const modulePath = '/src/modules/authoring/page-conversion.ts'
    const { convertPageDraft } = await import(modulePath)
    const first = convertPageDraft(draft)
    const alternate = {
      ...draft,
      svgMarkup: draft.svgMarkup
        .replace('0 0 1440 810', '100 200 1440 810')
        .replace('<rect', '<g transform="translate(100 200)"><rect')
        .replace('</svg>', '</g></svg>'),
    }
    const second = convertPageDraft(alternate)
    const curved = {
      ...draft,
      svgMarkup:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 810"><path id="card" fill="#3157d5" d="M20 40C80 40 100 60 100 120Q60 160 20 120A40 40 0 0 1 20 40Z" /></svg>',
    }
    const curveResult = convertPageDraft(curved)
    const element = first.page.elements[0]
    element.protection.geometry = true
    const locked = {
      ...draft,
      semanticPage: first.page,
      svgMarkup: draft.svgMarkup.replace('x="20"', 'x="21"'),
    }
    let lockCode = ''
    try {
      convertPageDraft(locked)
    } catch (value) {
      lockCode = (value as { issues: { code: string }[] }).issues[0].code
    }
    return {
      first: first.page.elements[0].geometry,
      second: second.page.elements[0].geometry,
      commands: curveResult.page.elements[0].content.geometrySource.commands.map(
        (command: { kind: string }) => command.kind
      ),
      lockCode,
    }
  }, draftFixture().envelope.draft)
  expect(result.first).toEqual(result.second)
  expect(result.commands).toEqual(['move', 'cubic', 'quadratic', 'arc', 'close'])
  expect(result.lockCode).toBe('OUT_OF_SCOPE')
})

test('草稿迟到响应不覆盖重开后的新页，撤权清除原生预览与PNG', async ({ page }, info) => {
  const fixture = draftFixture(),
    previous = structuredClone(fixture.envelope)
  await routeDraft(page, fixture)
  await routePreviewUpload(page, fixture).setup
  let release: () => void = () => {},
    first = true,
    deny = false
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  let markDraftRequested!: () => void
  const draftRequested = new Promise<void>((resolve) => {
    markDraftRequested = resolve
  })
  let markDraftDelivered!: () => void
  const draftDelivered = new Promise<void>((resolve) => {
    markDraftDelivered = resolve
  })
  await page.route('**/page-draft', async (route) => {
    if (first) {
      first = false
      markDraftRequested()
      await delayed
      await route.fulfill(protocolResponse({ json: previous }))
      markDraftDelivered()
    } else
      await route.fulfill(
        protocolResponse({
          status: deny ? 403 : 200,
          json: deny ? { code: 'FORBIDDEN', message: '页面读取权限已撤销' } : fixture.envelope,
        })
      )
  })
  await open(page)
  await expect(page.getByText('正在读取后台页面草稿…')).toBeVisible()
  // 加载提示会先于步骤读取完成出现，须确认旧草稿请求确已发出才验证迟到响应隔离。
  await draftRequested
  await page.getByRole('button', { name: '返回工作台', exact: true }).click()
  fixture.envelope.draft.svgMarkup = fixture.envelope.draft.svgMarkup.replace('x="20"', 'x="400"')
  updateDraftHashes(fixture.envelope)
  await openConversation(page)
  const image = page.getByRole('img', { name: '页面草稿预览', exact: true })
  try {
    await expect(image).toBeVisible()
  } finally {
    release()
  }
  await draftDelivered
  const pixel = await image.evaluate((node) => {
    const canvas = document.createElement('canvas'),
      img = node as HTMLImageElement
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return Array.from(ctx.getImageData(420, 60, 1, 1).data)
  })
  expect(pixel).toEqual([49, 87, 213, 255])
  await expect(page.getByText('页面渲染尺寸尚未就绪')).toHaveCount(0)
  await image.scrollIntoViewIfNeeded()
  await page.screenshot({
    path: info.outputPath('draft-reopened-preview-1440.png'),
    fullPage: true,
  })
  deny = true
  await page.getByRole('button', { name: '刷新草稿', exact: true }).click()
  await expect(page.getByText('页面读取权限已撤销')).toBeVisible()
  await expect(page.locator('.native-canvas')).toHaveCount(0)
  await expect(image).toHaveCount(0)
})

test('无变化矩形保留预设与主题引用，形状内文字返回拆分诊断', async ({ page }) => {
  await routeDraft(page)
  await page.goto('/')
  const result = await page.evaluate(async (draft) => {
    const modulePath = '/src/modules/authoring/page-conversion.ts'
    const { convertPageDraft } = await import(modulePath)
    draft.semanticPage.elements[0].style.fill = {
      kind: 'solid',
      color: { kind: 'theme', token: 'accent1', transforms: [] },
    }
    draft.semanticPage.elements[0].protection.style = true
    const original = JSON.stringify(draft.semanticPage)
    const output = convertPageDraft(draft)
    draft.semanticPage.elements[0].content.text = {
      paragraphs: [
        {
          paragraphId: '00000000-0000-4000-8000-000000000006',
          paragraphStyle: {},
          runs: [
            {
              kind: 'text',
              runId: '00000000-0000-4000-8000-000000000007',
              text: '不能用系统字体替代',
              runStyle: {},
            },
          ],
        },
      ],
      textFrame: {
        margins: { top: 0, right: 0, bottom: 0, left: 0 },
        verticalAlign: 'top',
        direction: 'horizontal',
        overflow: 'error',
      },
    }
    let diagnostic = ''
    try {
      convertPageDraft(draft)
    } catch (value) {
      diagnostic = (value as { issues: { code: string }[] }).issues[0].code
    }
    return { unchanged: original === JSON.stringify(output.page), diagnostic }
  }, draftFixture().envelope.draft)
  expect(result).toEqual({ unchanged: true, diagnostic: 'UNSUPPORTED_OBJECT' })
})
