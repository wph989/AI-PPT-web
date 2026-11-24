import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { publicValidator } from '@aippt/protocol/validate'
import type {
  SourcePolicyRevision,
  DocumentOperationReceipt,
  ImageSelectionApplicationInput,
  DocWriteImageElement,
} from '@aippt/protocol/types'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import { createHash } from 'node:crypto'
import { draftFixture, draftIds, draftNow, hash } from './page-draft-fixture'
import { navigate, openConversation } from './navigation'
async function fixture(
  page: Page,
  options: {
    unknownSearch?: boolean
    unknownSelect?: boolean
    unknownApply?: boolean
    unacceptedApply?: boolean
    denied?: boolean
    closed?: boolean
    unknownPolicy?: boolean
    replacementTarget?: boolean
  } = {}
) {
  const f = draftFixture(),
    deck = f.workspace.deck,
    owner = deck.ownerId,
    searchId = '10000000-0000-4000-8000-000000000020',
    selectionId = '10000000-0000-4000-8000-000000000021',
    assetId = '10000000-0000-4000-8000-000000000022',
    hitId = '10000000-0000-4000-8000-000000000023'
  const workspace = {
    ...f.workspace,
    activeTaskIds: [],
    writeControl: {
      ...f.workspace.writeControl,
      mode: 'editable' as const,
      generationTaskId: null,
    },
    sourcePolicy: {
      ...f.workspace.sourcePolicy,
      policy: {
        ...f.workspace.sourcePolicy.policy,
        mode: 'mixed',
        imageSearch: !options.closed,
        knowledgeBaseImages: false,
      },
    },
  }
  workspace.documentModel.slideOrder = [draftIds.slide]
  workspace.documentModel.pages = [structuredClone(f.envelope.draft.semanticPage)]
  const imageBytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAACAAAAAQCAYAAAB3AH1ZAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAApSURBVEhLY/h/neE/JVipW4kiPOqAUQeMOmDUAaMOGHXAqAMG2AFK/wFu3qM9cBzT0QAAAABJRU5ErkJggg==',
    'base64'
  )
  const imageHash = createHash('sha256').update(imageBytes).digest('hex')
  let selectedPurpose = 'insert'
  let insertionReceipt: DocumentOperationReceipt | undefined
  let denyInsertion = false
  let policy = workspace.sourcePolicy as SourcePolicyRevision,
    applied = false
  const calls: { path: string; key: string | undefined; body: unknown; etag?: string }[] = []
  const license = {
    version: 1,
    sha256: hash('license'),
    status: 'unknown',
    licenseId: null,
    licenseUrl: null,
    text: '来源未提供许可证明',
    credit: '原作者',
    sourcePageUrl: 'https://example.org/source',
    fetchedAt: draftNow,
    autoUseEligible: false,
  }
  function image(elementId: string, altText: string): DocWriteImageElement {
    return {
      elementId,
      elementRevision: 1,
      parentId: null,
      kind: 'image',
      geometry: {
        x: 144,
        y: 94.5,
        width: 432,
        height: 216,
        rotation: 0,
        flipX: false,
        flipY: false,
      },
      style: {},
      protection: {
        content: false,
        style: false,
        geometry: false,
        structure: false,
        brandPolicyRef: null,
        revision: 1,
      },
      overrides: { content: true, style: true, geometry: true, layout: true },
      originRef: null,
      sourceBindings: [],
      content: {
        assetId,
        sourceWidth: 32,
        sourceHeight: 16,
        crop: { left: 0, top: 0, right: 0, bottom: 0 },
        fit: 'cover',
        altText,
        attribution: {
          sourceVersionId: null,
          sourceUrl: license.sourcePageUrl,
          credit: license.credit,
          license: license.text,
          licenseConfirmed: true,
        },
      },
    }
  }
  const originalId = '10000000-0000-4000-8000-000000000024'
  if (options.replacementTarget) {
    const original = image(originalId, '原封面配图')
    original.geometry = {
      ...original.geometry,
      x: 60,
      y: 100,
      width: 210,
      height: 160,
      rotation: 12,
    }
    workspace.documentModel.pages[0]!.elements.push(original)
    workspace.documentModel.pages[0]!.elementOrder.push(originalId)
    workspace.documentModel.resourceManifest = [
      {
        assetId,
        sha256: imageHash,
        byteLength: imageBytes.length,
        mediaType: 'image/png',
        role: 'image',
        licenseStatus: 'unconfirmed',
      },
    ]
  }
  const hit = {
    id: hitId,
    kind: 'image',
    title: '森林全景',
    url: 'https://example.org/forest.png',
    licenseStatus: 'unknown',
    sourceChunkId: null,
    generation: null,
    locationDetail: null,
    licenseSnapshot: license,
    autoUseEligible: false,
    retrievalStages: ['image'],
    providerRequestId: null,
    fetchedAt: draftNow,
    permissionVersion: 1,
  }
  const result = {
    id: searchId,
    taskId: searchId,
    status: 'partial',
    sourcePolicyVersion: policy.version,
    hits: [hit],
    warnings: ['Brave渠道暂不可用，已保留其他合法来源'],
    degradedStages: ['image'],
    aiInvocationIds: [],
    executionSnapshot: {
      deckId: deck.id,
      permissionVersion: 1,
      retrieverVersion: 'test',
      configVersion: 1,
      configHash: hash('config'),
      indexIds: [],
      sourceVersionIds: [],
      modelSnapshots: [],
    },
    outcome: 'matched',
    failure: null,
  }
  let selection: Record<string, unknown> | null = null
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: draftNow,
  })
  expect(publicValidator.check('SearchResult', result)).toEqual([])
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname.replace('/api/v1', '')
    let status = 200,
      data: unknown
    if (path === '/me')
      data = {
        user: { id: owner, displayName: '配图用户' },
        csrfToken: 'csrf',
        personalActions: [
          'deck.read',
          'authoring.read',
          'deck.edit',
          'knowledge.read',
          ...(!options.denied ? ['source.search', 'task.read', 'asset.download'] : []),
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
    else if (path === '/workspaces' || path === '/knowledge-bases') data = list([])
    else if (path === '/decks') data = list([deck])
    else if (path === `/decks/${deck.id}/workspace`) data = { ...workspace, sourcePolicy: policy }
    else if (path === `/decks/${deck.id}/brief`)
      data = {
        deckId: deck.id,
        revision: 1,
        planVersion: 1,
        content: {
          topic: '配图测试',
          audience: '团队',
          goal: '说明资料',
          language: 'zh-CN',
          pageCount: 1,
          tone: '专业',
          constraints: [],
        },
      }
    else if (path === `/decks/${deck.id}/outline`)
      data = {
        deckId: deck.id,
        revision: 1,
        planVersion: 1,
        content: {
          pages: [
            {
              clientItemId: draftIds.slide,
              title: '配图说明',
              purpose: '说明来源',
              points: ['保留出处'],
            },
          ],
        },
      }
    else if (path === `/decks/${deck.id}/messages` || path === `/decks/${deck.id}/proposals`)
      data = list([])
    else if (path === `/decks/${deck.id}/source-policy`) data = policy
    else if (path === `/decks/${deck.id}/source-policies`) {
      calls.push({
        path,
        key: req.headers()['idempotency-key'],
        body: req.postDataJSON(),
        etag: req.headers()['if-match'],
      })
      if (options.unknownPolicy && calls.filter((c) => c.path === path).length === 1) {
        await route.fulfill(
          protocolResponse({
            status: 503,
            json: { code: 'UNAVAILABLE', message: '来源保存结果未知' },
          })
        )
        return
      }
      policy = {
        ...policy,
        revision: policy.revision + 1,
        version: policy.version + 1,
        policy: req.postDataJSON(),
      }
      data = policy
    } else if (path === '/searches' || path === `/searches/${searchId}/image-selections`) {
      const body = req.postDataJSON()
      calls.push({ path, key: req.headers()['idempotency-key'], body })
      const isSearch = path === '/searches',
        id = isSearch ? searchId : selectionId
      status = 202
      data = {
        requestId: id,
        resourceId: id,
        taskId: id,
        statusUrl: `/api/v1/tasks/${id}`,
        resourceUrl: `/api/v1/${isSearch ? 'searches' : 'image-selections'}/${id}`,
      }
      if (!isSearch) {
        selectedPurpose = body.purpose
        selection = {
          id: selectionId,
          revision: 1,
          taskId: selectionId,
          searchId,
          hitId,
          deckId: deck.id,
          operationId: body.operationId,
          state: 'ready',
          assetId,
          licenseSnapshot: license,
          riskAcknowledged: body.riskAcknowledged,
          acknowledgedBy: owner,
          acknowledgedAt: draftNow,
          expiresAt: '2099-10-17T00:00:00Z',
          appliedAt: null,
          failure: null,
        }
      }
      if (
        calls.filter((c) => c.path === path).length === 1 &&
        (isSearch ? options.unknownSearch : options.unknownSelect)
      ) {
        status = 503
        data = { code: 'UNAVAILABLE', message: '原请求响应丢失' }
      }
    } else if (path === `/searches/${searchId}`) data = result
    else if (path === `/image-selections/${selectionId}`) data = selection
    else if (path === `/image-selections/${selectionId}/application`) {
      const input = req.postDataJSON() as ImageSelectionApplicationInput
      expect(publicValidator.check('ImageSelectionApplicationInput', input)).toEqual([])
      calls.push({ path, key: undefined, body: input })
      if (options.unacceptedApply && calls.filter((c) => c.path === path).length === 1) {
        await route.fulfill(
          protocolResponse({ status: 503, json: { code: 'UNKNOWN', message: '原插入受理未知' } })
        )
        return
      }
      const element = image(input.elementId, input.altText)
      workspace.documentModel.resourceManifest = [
        {
          assetId,
          sha256: imageHash,
          byteLength: imageBytes.length,
          mediaType: 'image/png',
          role: 'image',
          licenseStatus: 'unconfirmed',
        },
      ]
      const changes =
        selectedPurpose === 'replace'
          ? [{ kind: 'setImage' as const, elementId: input.elementId, content: element.content }]
          : [
              {
                kind: 'createElements' as const,
                slideId: input.slideId,
                afterElementId: input.afterElementId,
                parentId: null,
                elements: [element],
                identityMappings: [],
              },
            ]
      workspace.documentModel = applyDocumentChanges(
        workspace.documentModel,
        input.basis,
        changes
      ).model
      insertionReceipt = {
        operationId: selection!.operationId as string,
        deckId: deck.id,
        origin: 'manual',
        schemaVersion: 1,
        inputRevision: input.basis.contentRevision,
        manualContext: input.manualContext,
        confirmedAt: draftNow,
        writeControl: workspace.writeControl,
        cursor: selection!.operationId as string,
        status: 'committed',
        resultRevision: workspace.documentModel.contentRevision,
        structureRevision: workspace.documentModel.structureRevision,
        environmentRevision: workspace.documentModel.environmentRevision,
        elementRevisions: [{ elementId: element.elementId, elementRevision: 1 }],
        removedElementIds: [],
        removedSlideIds: [],
        normalizedChanges: changes,
        ruleVersion: 'document-rules.v1',
      }
      expect(publicValidator.check('DocumentOperationReceipt', insertionReceipt)).toEqual([])
      applied = true
      selection = { ...selection, state: 'applied', revision: 2, appliedAt: draftNow }
      data = insertionReceipt
      if (options.unknownApply && calls.filter((c) => c.path === path).length === 1) {
        status = 503
        data = { code: 'UNAVAILABLE', message: '原插入响应丢失' }
      }
    } else if (path.startsWith('/document-operations/')) {
      if (denyInsertion) {
        await route.fulfill(
          protocolResponse({
            status: 403,
            json: { code: 'PERMISSION_DENIED', message: '权限已撤销' },
          })
        )
        return
      }
      data = insertionReceipt
      if (!data) {
        status = 404
        data = { code: 'NOT_FOUND', message: '原操作尚未受理' }
      }
    } else if (path === `/image-selections/${selectionId}/cancellation`) {
      selection = { ...selection, state: 'cancelled', revision: 2 }
      data = selection
    } else if (path === `/assets/${assetId}/download`)
      data = {
        url: new URL('/selected-image.png', page.url()).href,
        assetId,
        sha256: imageHash,
        filename: 'forest.png',
        expiresAt: '2099-10-17T00:00:00Z',
      }
    else if (path.endsWith('/events')) {
      await route.fulfill(
        protocolResponse({ contentType: 'text/event-stream', body: ': fixture\n\n' })
      )
      return
    } else if (path === '/auth/logout') data = { localSessionRevoked: true, endSessionUrl: null }
    else {
      status = 404
      data = { code: 'NOT_FOUND', message: path }
    }
    if (path.endsWith('/brief')) expect(publicValidator.check('BriefRevision', data)).toEqual([])
    if (path.endsWith('/outline'))
      expect(publicValidator.check('OutlineRevision', data)).toEqual([])
    await route.fulfill(protocolResponse({ status, json: data }))
  })
  await page.route('**/selected-image.png', (route) =>
    route.fulfill(
      protocolResponse({
        body: imageBytes,
        contentType: 'image/png',
        headers: { 'content-disposition': 'attachment; filename="forest.png"' },
      })
    )
  )
  await page.goto('/')
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('tab', { name: '资料来源', exact: true }).click()
  await page.getByText('资料与配图来源', { exact: true }).click()
  return {
    calls,
    deck,
    originalId,
    model: () => workspace.documentModel,
    owner,
    applied: () => applied,
    denyInsertion: () => {
      denyInsertion = true
    },
  }
}
async function search(page: Page) {
  await page.getByLabel('配图关键词').fill('森林')
  await page.getByRole('button', { name: '搜索配图', exact: true }).click()
}
test('来源关闭与缺权限不发送搜索，渠道开关独立保存', async ({ page }) => {
  const f = await fixture(page, { closed: true })
  await expect(page.getByText('图片来源均未开启', { exact: false })).toBeVisible()
  await page.getByLabel('配图关键词').fill('森林')
  await expect(page.getByRole('button', { name: '搜索配图', exact: true })).toBeDisabled()
  await page.getByLabel('联网搜索配图', { exact: true }).check()
  await page.getByRole('button', { name: '保存来源范围' }).click()
  await expect(page.getByText('来源范围已保存。', { exact: true })).toBeVisible()
  expect(f.calls).toHaveLength(1)
  expect(f.calls[0].body).toMatchObject({
    webSearch: false,
    imageSearch: true,
    knowledgeBaseImages: false,
  })
})
test('来源保存未知刷新后保留正文ETag与原键，明确核对前不再发送', async ({ page }) => {
  const f = await fixture(page, { closed: true, unknownPolicy: true })
  await page.getByLabel('联网搜索配图', { exact: true }).check()
  await page.getByRole('button', { name: '保存来源范围' }).click()
  await expect(page.getByRole('button', { name: '核对原来源保存请求' })).toBeVisible()
  await page.reload()
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('tab', { name: '资料来源', exact: true }).click()
  await page.getByText('资料与配图来源', { exact: true }).click()
  await expect(page.getByLabel('联网搜索配图', { exact: true })).toBeChecked()
  await expect(page.getByRole('button', { name: '核对原来源保存请求' })).toBeVisible()
  expect(f.calls).toHaveLength(1)
  await page.getByRole('button', { name: '核对原来源保存请求' }).click()
  await expect(page.getByText('来源范围已保存。', { exact: true })).toBeVisible()
  expect(f.calls).toHaveLength(2)
  expect(f.calls[0]).toEqual(f.calls[1])
  expect(
    await page.evaluate(() =>
      Object.keys(sessionStorage).filter((key) =>
        key.startsWith(
          'aippt:0.5.0:document-rules.v1:00000000-0000-4000-8000-000000000099:aippt:source-policy:'
        )
      )
    )
  ).toEqual([])
})

test('未知搜索与选图刷新复用原身份，许可风险确认、下载、原子插图未知先核对及PPTist复开', async ({
  page,
}) => {
  test.setTimeout(60000)
  const f = await fixture(page, { unknownSearch: true, unknownSelect: true, unknownApply: true })
  await search(page)
  await expect(page.getByRole('button', { name: '核对原配图请求' })).toBeVisible()
  await page.reload()
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('tab', { name: '资料来源', exact: true }).click()
  await page.getByText('资料与配图来源', { exact: true }).click()
  await page.getByRole('button', { name: '核对原配图请求' }).click()
  await expect(page.getByText('森林全景', { exact: true })).toBeVisible()
  expect(f.calls[0]).toEqual(f.calls[1])
  const choose = page.getByRole('button', { name: '选择并准备此图片' })
  await expect(choose).toBeDisabled()
  await page.getByLabel('我已核对用途与许可').check()
  await choose.click()
  await page.getByRole('button', { name: '核对原配图请求' }).click()
  await expect(page.getByText('图片已就绪', { exact: true })).toBeVisible()
  expect(f.calls[2]).toEqual(f.calls[3])
  expect(f.applied()).toBe(false)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载图片', exact: true }).click()
  expect((await download).suggestedFilename()).toBe('forest.png')
  await page.getByLabel('插入页面', { exact: true }).selectOption(draftIds.slide)
  await page.getByLabel('图片替代文本').fill('中文森林配图')
  await page.getByLabel('图片替代文本').blur()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.evaluate(() => scrollTo(0, 0))
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: `test-results/image-insert-${width}.png`, fullPage: true })
  }
  await page.getByRole('button', { name: '插入所选页面', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对原图片插入' })).toBeVisible()
  await page.reload()
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('tab', { name: '资料来源', exact: true }).click()
  await page.getByText('资料与配图来源', { exact: true }).click()
  await page.getByRole('button', { name: '刷新配图状态' }).click()
  await page.getByRole('button', { name: '核对原图片插入' }).click()
  await expect(page.getByText('已插入页面并登记正式资产引用', { exact: false })).toBeVisible()
  expect(f.calls.filter((c) => c.path.endsWith('/application'))).toHaveLength(1)
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  const editor = page.locator('.editor-workspace')
  await expect(
    editor.locator('.center-body .editable-element-image img[alt="中文森林配图"]')
  ).toBeVisible({ timeout: 30000 })
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.screenshot({ path: `test-results/image-insert-editor-${width}.png` })
  }
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
})
test('插入受理未知跨刷新只重放原正文，核对前不发第二次写入', async ({ page }) => {
  const f = await fixture(page, { unacceptedApply: true })
  await search(page)
  await page.getByLabel('我已核对用途与许可').check()
  await page.getByRole('button', { name: '选择并准备此图片' }).click()
  await page.getByLabel('插入页面', { exact: true }).selectOption(draftIds.slide)
  await page.getByLabel('图片替代文本').fill('固定原请求文本')
  await page.getByRole('button', { name: '插入所选页面', exact: true }).click()
  await expect(page.getByText('原插入受理未知', { exact: true })).toBeVisible()
  expect(f.applied()).toBe(false)
  await page.reload()
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('tab', { name: '资料来源', exact: true }).click()
  await page.getByText('资料与配图来源', { exact: true }).click()
  await page.getByRole('button', { name: '刷新配图状态' }).click()
  expect(f.calls.filter((call) => call.path.endsWith('/application'))).toHaveLength(1)
  await page.getByRole('button', { name: '核对原图片插入' }).click()
  await expect(page.getByText('已插入页面并登记正式资产引用', { exact: false })).toBeVisible()
  const writes = f.calls.filter((call) => call.path.endsWith('/application'))
  expect(writes).toHaveLength(2)
  expect(writes[0]).toEqual(writes[1])
})
test('插图前撤权清理私密选择及本地原请求，不回退成新写入', async ({ page }) => {
  const f = await fixture(page)
  await search(page)
  await page.getByLabel('我已核对用途与许可').check()
  await page.getByRole('button', { name: '选择并准备此图片' }).click()
  await page.getByLabel('插入页面', { exact: true }).selectOption(draftIds.slide)
  f.denyInsertion()
  await page.getByRole('button', { name: '插入所选页面', exact: true }).click()
  await expect(page.getByText('当前账号没有图片检索权限。', { exact: true })).toBeVisible()
  await expect(page.getByText('森林全景', { exact: true })).toHaveCount(0)
  expect(f.calls.filter((call) => call.path.endsWith('/application'))).toHaveLength(0)
  expect(
    await page.evaluate(() =>
      Object.keys(sessionStorage).filter((key) =>
        key.startsWith(
          'aippt:0.5.0:document-rules.v1:00000000-0000-4000-8000-000000000099:aippt:image-search:'
        )
      )
    )
  ).toEqual([])
})
test('图片准备可取消且不登记正式引用', async ({ page }) => {
  const f = await fixture(page)
  await search(page)
  await page.getByLabel('我已核对用途与许可').check()
  await page.getByRole('button', { name: '选择并准备此图片' }).click()
  await page.getByRole('button', { name: '取消选择', exact: true }).click()
  await expect(page.getByText('已取消图片选择', { exact: true })).toBeVisible()
  expect(f.applied()).toBe(false)
})
test('替换图片固定用途、目标与基准，未知结果刷新只核对原回执，PPTist复开保留原边框', async ({
  page,
}) => {
  test.setTimeout(60000)
  const f = await fixture(page, { replacementTarget: true, unknownApply: true })
  const original = structuredClone(
    f.model().pages[0]!.elements.find((e) => e.elementId === f.originalId)!
  )
  await search(page)
  await page.getByLabel('图片用途', { exact: true }).selectOption('replace')
  await page.getByLabel('我已核对用途与许可').check()
  await page.getByRole('button', { name: '选择并准备此图片' }).click()
  await expect(page.getByLabel('图片用途', { exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '替换所选图片', exact: true })).toBeDisabled()
  await page.getByLabel('替换页面', { exact: true }).selectOption(draftIds.slide)
  await page.getByLabel('替换图片', { exact: true }).selectOption(f.originalId)
  await page.getByLabel('图片替代文本').fill('替换后的森林配图')
  await page.getByLabel('图片替代文本').blur()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.evaluate(() => scrollTo(0, 0))
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: `test-results/image-replace-${width}.png`, fullPage: true })
  }
  await page.getByRole('button', { name: '替换所选图片', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对原图片替换', exact: true })).toBeVisible()
  await expect.poll(() => f.calls.filter((c) => c.path.endsWith('/application')).length).toBe(1)
  const beforeReload = f.calls.filter((c) => c.path.endsWith('/application'))
  expect(beforeReload).toHaveLength(1)
  expect(beforeReload[0].body).toMatchObject({
    elementId: f.originalId,
    afterElementId: null,
    basis: {
      elementRevisions: [{ elementId: f.originalId, elementRevision: original.elementRevision }],
    },
  })
  expect(f.calls.find((c) => c.path.endsWith('/image-selections'))!.body).toMatchObject({
    purpose: 'replace',
  })
  await page.reload()
  await navigate(page, '我的演示文稿')
  await openConversation(page)
  await page.getByRole('tab', { name: '资料来源', exact: true }).click()
  await page.getByText('资料与配图来源', { exact: true }).click()
  expect(f.calls.filter((c) => c.path.endsWith('/application'))).toHaveLength(1)
  await page.getByRole('button', { name: '刷新配图状态', exact: true }).click()
  await page.getByRole('button', { name: '核对原图片替换', exact: true }).click()
  await expect(page.getByText('已替换图片并登记正式资产引用', { exact: false })).toBeVisible()
  expect(f.calls.filter((c) => c.path.endsWith('/application'))).toHaveLength(1)
  const updated = f.model().pages[0]!.elements.find((e) => e.elementId === f.originalId)!
  expect(updated.geometry).toEqual(original.geometry)
  expect(updated.elementRevision).toBe(original.elementRevision + 1)
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  const editor = page.locator('.editor-workspace')
  await expect(
    editor.locator('.center-body .editable-element-image img[alt="替换后的森林配图"]')
  ).toBeVisible()
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
})

test('替换页面没有图片时明确空状态，不能提交替换', async ({ page }) => {
  const f = await fixture(page)
  await search(page)
  await page.getByLabel('图片用途', { exact: true }).selectOption('replace')
  await page.getByLabel('我已核对用途与许可').check()
  await page.getByRole('button', { name: '选择并准备此图片' }).click()
  await page.getByLabel('替换页面', { exact: true }).selectOption(draftIds.slide)
  await expect(page.getByText('此页没有可替换的图片。', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '替换所选图片', exact: true })).toBeDisabled()
  expect(f.calls.filter((c) => c.path.endsWith('/application'))).toHaveLength(0)
})

test('配图界面桌面三档布局', async ({ page }) => {
  await fixture(page)
  await search(page)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    // 全页截图前回到顶部，避免视口外的fixed跳转链接被捕获成正文遮挡。
    await page.evaluate(() => scrollTo(0, 0))
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: `test-results/image-search-${width}.png`, fullPage: true })
  }
})
