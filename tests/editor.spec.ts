import { expect, test, type Page } from '@playwright/test'
import type {
  Accepted,
  DocumentOperationReceipt,
  Finding,
  ManualDocumentOperationInput,
  QualityCheck,
  QualityInput,
} from '@aippt/protocol/types'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import { publicValidator } from '@aippt/protocol/validate'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { navigate, expandConversation } from './navigation'
import { checkDesktopDialog } from './desktop-dialog'
import { createHash } from 'node:crypto'

const browserErrors = new WeakMap<Page, string[]>()

test('审查修复：无版本导出首次打开编辑器并聚焦历史保存，无权限明确禁用', async ({ page }) => {
  const f = await setup(
    page,
    false,
    false,
    ['export.read', 'export.create', 'asset.create', 'asset.owner'],
    false,
    { openEditor: false }
  )
  const list = { items: [], nextCursor: null, totalCount: 0, snapshotAt: draftNow }
  for (const resource of ['exports', 'versions'])
    await page.route(`**/api/v1/decks/${draftIds.deck}/${resource}?*`, (route) =>
      route.fulfill({ json: list })
    )
  await page.getByRole('button', { name: '导出 PPTX', exact: true }).click()
  await page.getByRole('button', { name: '前往保存历史版本', exact: true }).click()
  await expect(page.getByRole('button', { name: '保存历史版本', exact: true })).toBeFocused()
  expect(f.operations).toHaveLength(0)
  await page.evaluate(async () => {
    const path = '/src/modules/identity/session.ts'
    const { useSession } = await import(path)
    useSession().me.personalActions = useSession().me.personalActions.filter(
      (action: string) => action !== 'deck.save'
    )
  })
  await page.getByRole('button', { name: '导出 PPTX', exact: true }).click()
  await expect(page.getByRole('button', { name: '前往保存历史版本', exact: true })).toBeDisabled()
})

test('审查修复：目录导出空版本直接交接到同一文稿的历史保存', async ({ page }) => {
  const f = await setup(
    page,
    false,
    false,
    ['export.read', 'export.create', 'asset.create', 'asset.owner'],
    false,
    { openEditor: false }
  )
  const list = { items: [], nextCursor: null, totalCount: 0, snapshotAt: draftNow }
  for (const resource of ['exports', 'versions'])
    await page.route(`**/api/v1/decks/${draftIds.deck}/${resource}?*`, (route) =>
      route.fulfill({ json: list })
    )
  await navigate(page, '我的演示文稿')
  await page.getByRole('button', { name: '导出历史', exact: true }).click()
  await page.getByRole('button', { name: '前往保存历史版本', exact: true }).click()
  await expect(page.getByRole('button', { name: '保存历史版本', exact: true })).toBeFocused()
  expect(f.operations).toHaveLength(0)
})
test.afterEach(async ({ page }) => {
  expect(browserErrors.get(page) ?? []).toEqual([])
})

async function setup(
  page: Page,
  unknown = false,
  text:
    | boolean
    | 'spaced-text'
    | 'shape-text'
    | 'theme-text'
    | 'theme-shape-text'
    | 'table'
    | 'styled-table'
    | 'literal-table'
    | 'chart'
    | 'image' = false,
  extraActions: string[] = [],
  quality = false,
  options: { openEditor?: boolean; omitActions?: string[]; loseQualityOnce?: boolean } = {}
) {
  const pageErrors: string[] = []
  browserErrors.set(page, pageErrors)
  page.on('pageerror', (failure) => pageErrors.push(failure.message))
  const { workspace, envelope } = draftFixture()
  if (quality) workspace.deck.currentVersionId = draftIds.task
  workspace.documentModel.pages = [envelope.draft.semanticPage]
  workspace.documentModel.slideOrder = [envelope.draft.slideId]
  if (
    text === true ||
    text === 'spaced-text' ||
    text === 'shape-text' ||
    text === 'theme-text' ||
    text === 'theme-shape-text'
  ) {
    const base = workspace.documentModel.pages[0].elements[0]
    workspace.documentModel.pages[0].elements[0] = {
      ...base,
      kind: 'text',
      content: {
        paragraphs: [
          {
            paragraphId: '00000000-0000-4000-8000-000000000020',
            paragraphStyle: {},
            runs: [
              {
                kind: 'text',
                runId: '00000000-0000-4000-8000-000000000021',
                text: '原始中文标题',
                runStyle: { fontSize: 24, color: { kind: 'srgb', value: '#ffffff', alpha: 1 } },
              },
            ],
          },
        ],
        textFrame: {
          margins: { top: 0, left: 0, right: 0, bottom: 0 },
          verticalAlign: 'top',
          direction: 'horizontal',
          overflow: 'error',
        },
      },
    }
    if (text === 'spaced-text') {
      const element = workspace.documentModel.pages[0].elements[0]
      if (element.kind === 'text') {
        const paragraph = element.content.paragraphs[0]
        paragraph.paragraphStyle.lineSpacing = { kind: 'multiple', value: 1.8 }
        paragraph.paragraphStyle.alignment = 'left'
        if (paragraph.runs[0].kind === 'text')
          paragraph.runs[0].runStyle = {
            bold: true,
            fontSize: 18,
            characterSpacing: 1.2,
            color: { kind: 'srgb', value: '#ffffff', alpha: 1 },
          }
        element.content.paragraphs.push({
          paragraphId: '00000000-0000-4000-8000-000000000022',
          paragraphStyle: {
            alignment: 'left',
            lineSpacing: { kind: 'multiple', value: 1.8 },
            spaceBefore: 7,
          },
          runs: [
            {
              kind: 'text',
              runId: '00000000-0000-4000-8000-000000000023',
              text: '第二段内容',
              runStyle: {
                bold: true,
                fontSize: 18,
                characterSpacing: 1.2,
                color: { kind: 'srgb', value: '#ffffff', alpha: 1 },
              },
            },
          ],
        })
      }
    }
    if (text === 'theme-text' || text === 'theme-shape-text') {
      const element = workspace.documentModel.pages[0].elements[0]
      if (element.kind !== 'text') throw new Error('主题文字夹具错误')
      const run = element.content.paragraphs[0].runs[0]
      if (run.kind !== 'text') throw new Error('主题文字夹具缺少run')
      run.runStyle.font = { kind: 'theme', token: 'minorEastAsian' }
      run.runStyle.color = { kind: 'theme', token: 'accent1', transforms: [] }
    }
    if (text === 'shape-text' || text === 'theme-shape-text') {
      const element = workspace.documentModel.pages[0].elements[0]
      if (element.kind !== 'text' || base.kind !== 'shape') throw new Error('形状文字夹具错误')
      element.content.textFrame.margins = { top: 3, right: 7, bottom: 9, left: 11 }
      element.content.textFrame.verticalAlign = 'middle'
      element.content.paragraphs[0].paragraphStyle = {
        alignment: 'center',
        lineSpacing: { kind: 'multiple', value: 1.8 },
      }
      workspace.documentModel.pages[0].elements[0] = {
        ...base,
        geometry: { ...base.geometry, width: 260, height: 100 },
        content: { ...base.content, text: element.content },
      }
    }
  }
  if (text === 'chart') {
    const base = workspace.documentModel.pages[0].elements[0]
    workspace.documentModel.pages[0].elements[0] = {
      ...base,
      kind: 'chart',
      content: {
        chartType: 'column',
        categories: [{ categoryId: '00000000-0000-4000-8000-000000000041', label: '销量' }],
        series: [
          {
            seriesId: '00000000-0000-4000-8000-000000000042',
            name: '华东',
            points: [
              {
                pointId: '00000000-0000-4000-8000-000000000043',
                categoryId: '00000000-0000-4000-8000-000000000041',
                value: 24,
              },
            ],
            color: null,
          },
        ],
        axes: [],
        legend: { visible: false, position: 'bottom' },
        labels: {
          visible: true,
          showValue: true,
          showSeries: false,
          showCategory: false,
          showPercent: false,
        },
        numberFormat: 'General',
        unit: null,
      },
    }
  }
  if (text === 'table' || text === 'literal-table' || text === 'styled-table') {
    const base = workspace.documentModel.pages[0].elements[0]
    workspace.documentModel.pages[0].elements[0] = {
      ...base,
      kind: 'table',
      content: {
        rows: [{ rowId: '00000000-0000-4000-8000-000000000030', height: 30 }],
        columns: [{ columnId: '00000000-0000-4000-8000-000000000031', width: 200 }],
        merges: [],
        cells: [
          {
            cellId: '00000000-0000-4000-8000-000000000032',
            rowId: '00000000-0000-4000-8000-000000000030',
            columnId: '00000000-0000-4000-8000-000000000031',
            value: { kind: 'number', value: 12 },
            style: {},
            text: {
              paragraphs: [
                {
                  paragraphId: '00000000-0000-4000-8000-000000000033',
                  paragraphStyle: {},
                  runs: [
                    {
                      kind: 'text',
                      runId: '00000000-0000-4000-8000-000000000034',
                      text: '12',
                      runStyle: {},
                    },
                  ],
                },
              ],
              textFrame: {
                margins: { top: 0, left: 0, right: 0, bottom: 0 },
                verticalAlign: 'top',
                direction: 'horizontal',
                overflow: 'error',
              },
            },
          },
        ],
      },
    }
    const element = workspace.documentModel.pages[0].elements[0]
    if (text === 'styled-table' && element.kind === 'table') {
      const cell = element.content.cells[0]
      cell.style = {
        fill: { kind: 'solid', color: { kind: 'srgb', value: '#3157d5', alpha: 1 } },
        verticalAlign: 'middle',
      }
      cell.text.paragraphs[0].paragraphStyle.alignment = 'center'
      const run = cell.text.paragraphs[0].runs[0]
      if (run.kind === 'text')
        run.runStyle = {
          fontSize: 20,
          bold: true,
          color: { kind: 'srgb', value: '#ffffff', alpha: 1 },
        }
      element.content.rows[0].height = 60
      element.geometry.height = 60
    }
    if (text === 'literal-table' && element.kind === 'table') {
      const literal = '<img src=x onerror="window.tableExecuted=true"> 中文 空格'
      element.content.cells[0].value = { kind: 'text', value: literal }
      const run = element.content.cells[0].text.paragraphs[0].runs[0]
      if (run.kind === 'text') run.text = literal
    }
  }
  workspace.writeControl.mode = 'editable'
  workspace.writeControl.generationTaskId = null
  workspace.activeTaskIds = []
  const imageBytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII=',
    'base64'
  )
  const imageAsset = '00000000-0000-4000-8000-000000000060'
  const imageHash = createHash('sha256').update(imageBytes).digest('hex')
  if (text === 'image') {
    const base = workspace.documentModel.pages[0].elements[0]
    workspace.documentModel.resourceManifest = [
      {
        assetId: imageAsset,
        sha256: imageHash,
        byteLength: imageBytes.length,
        mediaType: 'image/png',
        role: 'image',
        licenseStatus: 'confirmed',
      },
    ]
    workspace.documentModel.pages[0].elements[0] = {
      ...base,
      kind: 'image',
      geometry: { ...base.geometry, width: 100, height: 100 },
      style: {},
      content: {
        assetId: imageAsset,
        sourceWidth: 1,
        sourceHeight: 1,
        crop: { left: 0, right: 0, top: 0, bottom: 0 },
        fit: 'cover',
        altText: '已登记图片',
        attribution: {
          sourceVersionId: null,
          sourceUrl: 'https://example.test',
          credit: '原作者',
          license: 'CC BY',
          licenseConfirmed: true,
        },
      },
    }
    await page.route('**/editor-image-fixture.png', (route) =>
      route.fulfill({ body: imageBytes, contentType: 'image/png' })
    )
  }
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: null,
    snapshotAt: draftNow,
  })
  const operations: ManualDocumentOperationInput[] = [],
    receipts = new Map<string, DocumentOperationReceipt>()
  let lose = unknown,
    receiptReads = 0
  const qualityKeys: string[] = []
  let loseQualityOnce = options.loseQualityOnce === true
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === `/assets/${imageAsset}/download`) {
      await route.fulfill({
        json: {
          assetId: imageAsset,
          sha256: imageHash,
          filename: 'image.png',
          expiresAt: '2099-01-01T00:00:00Z',
          url: new URL('/editor-image-fixture.png', page.url()).href,
        },
      })
      return
    }
    if (path.endsWith('/events')) {
      await route.fulfill({ contentType: 'text/event-stream', body: ': fixture\n\n' })
      return
    }
    if (
      quality &&
      path === `/decks/${workspace.deck.id}/quality-checks` &&
      route.request().method() === 'POST'
    ) {
      qualityKeys.push(route.request().headers()['idempotency-key'] ?? '')
      if (loseQualityOnce) {
        loseQualityOnce = false
        await route.abort('failed')
        return
      }
      const input = route.request().postDataJSON() as QualityInput
      expect(publicValidator.check('QualityInput', input)).toEqual([])
      const accepted: Accepted = {
        requestId: draftIds.task,
        resourceId: draftIds.task,
        taskId: draftIds.task,
        statusUrl: `/api/v1/tasks/${draftIds.task}`,
        resourceUrl: `/api/v1/quality-checks/${draftIds.task}`,
      }
      await route.fulfill({ status: 202, json: accepted })
      return
    }
    if (quality && path === `/quality-checks/${draftIds.task}`) {
      const findings: Finding[] = Array.from({ length: 9 }, (_, index) => ({
        id: crypto.randomUUID(),
        revision: 1,
        kind: 'narrative',
        inputVersionId: workspace.deck.currentVersionId!,
        detectorVersion: 'quality-check-v1',
        evidenceCitationIds: [],
        suggestion: `核对第${index + 1}条问题`,
        severity: index === 0 ? 'blocking' : 'warning',
        target:
          index === 0
            ? { scope: 'object', pageIds: [draftIds.slide], objectIds: [draftIds.shape] }
            : index === 1
              ? { scope: 'page', pageIds: [draftIds.slide] }
              : { scope: 'deck' },
        message: `第${index + 1}条内容问题`,
        basis: { contentRevision: workspace.documentModel.contentRevision, elementRevisions: [] },
        sourcePolicyVersion: workspace.sourcePolicy.revision,
        claimKind: 'semantic_suggestion',
      }))
      const result: QualityCheck = {
        id: draftIds.task,
        taskId: draftIds.task,
        deckVersionId: workspace.deck.currentVersionId!,
        status: 'completed',
        stale: false,
        findingCount: findings.length,
        blockingCount: 1,
        contentRevision: workspace.documentModel.contentRevision,
        sourcePolicyVersion: workspace.sourcePolicy.revision,
        checkerVersion: 'quality-check-v1',
        target: { scope: 'deck' },
        completedChecks: ['narrative', 'terminology', 'evidence', 'consistency'],
        failedChecks: [],
        error: null,
        findings,
      }
      await route.fulfill({ json: result })
      return
    }
    if (path.endsWith('/operations') && route.request().method() === 'POST') {
      const command = route.request().postDataJSON() as ManualDocumentOperationInput
      expect(publicValidator.check('ManualDocumentOperationInput', command)).toEqual([])
      operations.push(command)
      const result = applyDocumentChanges(workspace.documentModel, command.basis, command.changes)
      workspace.documentModel = result.model
      const receipt: DocumentOperationReceipt = {
        operationId: command.operationId,
        deckId: workspace.deck.id,
        origin: 'manual',
        schemaVersion: 1,
        inputRevision: command.basis.contentRevision,
        manualContext: command.manualContext,
        confirmedAt: draftNow,
        writeControl: workspace.writeControl,
        cursor: command.operationId,
        status: 'committed',
        resultRevision: result.model.contentRevision,
        structureRevision: result.model.structureRevision,
        environmentRevision: result.model.environmentRevision,
        elementRevisions: [],
        removedElementIds: [],
        removedSlideIds: [],
        normalizedChanges: command.changes,
        ruleVersion: 'document-rules.v1',
      }
      receipts.set(command.operationId, receipt)
      if (lose) {
        lose = false
        await route.abort()
        return
      }
      await route.fulfill({ status: 201, json: receipt })
      return
    }
    if (path.startsWith('/document-operations/')) {
      receiptReads++
      const receipt = receipts.get(path.split('/').pop()!)
      await route.fulfill({
        status: receipt ? 200 : 404,
        json: receipt ?? { code: 'NOT_FOUND', message: '尚未受理' },
      })
      return
    }
    const data =
      path === '/me'
        ? {
            user: { id: draftIds.deck, displayName: '编辑用户' },
            csrfToken: 'test',
            platformActions: [],
            personalActions: [
              'deck.read',
              'deck.edit',
              'deck.save',
              'authoring.read',
              'authoring.write',
              'ai.use',
              'task.read',
              ...extraActions,
            ].filter((action) => !options.omitActions?.includes(action)),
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
            ? list([workspace.deck])
            : path.endsWith('/workspace')
              ? workspace
              : path.endsWith('/messages') || path.endsWith('/proposals')
                ? list([])
                : null
    await route.fulfill({
      status: data ? 200 : 404,
      json: data ?? { code: 'NOT_FOUND', message: '无夹具' },
    })
  })
  await page.goto('/')
  await navigate(page, '我的演示文稿')
  await page.getByRole('button', { name: '打开文稿', exact: true }).click()
  if (options.openEditor !== false) {
    // 首次进入同屏编辑会懒加载完整 PPTist；等待实际就绪，避免开发服务冷编译超出默认5秒。
    await expect(page.locator('.pptist-editor')).toBeVisible({ timeout: 20000 })
  }
  if (options.openEditor === false) await expandConversation(page)
  return { workspace, operations, pageErrors, qualityKeys, receiptReads: () => receiptReads }
}

test('P05同屏编辑保留会话草稿、来源组件和底部输入，退出回到原入口', async ({ page }) => {
  await setup(page)
  await expect(page.getByRole('button', { name: '导出 PPTX', exact: true })).toBeDisabled()
  const input = page.getByLabel('消息', { exact: true })
  await expect(input).toBeVisible()
  await input.fill('请保留这一条尚未发送的要求')
  await page.locator('.message-options summary').click()
  await page.getByLabel('本次对话目标').selectOption(draftIds.slide)
  await page.getByRole('tab', { name: '资料', exact: true }).click()
  await expect(page.getByRole('region', { name: '创作简报与大纲' })).toBeVisible()
  await expect(page.locator('.document-summary')).toHaveCount(1)
  await expect(page.locator('.product-sidebar')).toHaveAttribute('inert', '')
  await page.getByRole('tab', { name: 'AI助手', exact: true }).click()
  const canvas = (await page.locator('.cloud-pptist').boundingBox())!
  const agent = (await page.getByRole('region', { name: '对话记录' }).boundingBox())!
  expect(canvas.x + canvas.width).toBeLessThanOrEqual(agent.x + 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
  await expect(input).toHaveValue('请保留这一条尚未发送的要求')
  await expect(page.getByLabel('本次对话目标')).toHaveValue(draftIds.slide)
  await expect(page.getByRole('button', { name: '在线编辑', exact: true })).toBeFocused()
  await expect(page.locator('.product-sidebar')).not.toHaveAttribute('inert')
  await expect(page.locator('.document-summary')).toHaveCount(1)
})

test('审查修复：页签、字体、对象子分区和缩放支持键盘，按钮有名称与选中语义', async ({
  page,
}, info) => {
  await setup(page, false, true)
  const ribbon = page.getByRole('tablist', { name: '编辑工具' })
  await ribbon.getByRole('tab', { name: '开始', exact: true }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(ribbon.getByRole('tab', { name: '插入', exact: true })).toBeFocused()
  await expect(ribbon.getByRole('tab', { name: '开始', exact: true })).toHaveAttribute(
    'tabindex',
    '-1'
  )
  await page.keyboard.press('Home')
  await expect(ribbon.getByRole('tab', { name: '开始', exact: true })).toBeFocused()
  await page.locator('.center-body .editable-element-text').click()
  const bold = page.getByRole('button', { name: '加粗', exact: true })
  await expect(bold).toHaveAttribute('aria-pressed', /true|false/)
  const font = page.getByRole('combobox', { name: '字体', exact: true })
  await font.focus()
  await page.keyboard.press('Enter')
  const search = page.getByRole('combobox', { name: '搜索字体', exact: true })
  await expect(search).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Escape')
  await expect(font).toBeFocused()
  await expect(font).toHaveAttribute('aria-expanded', 'false')
  const side = page.getByRole('tablist', { name: '编辑侧面板' })
  await side.getByRole('tab', { name: 'AI助手', exact: true }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(side.getByRole('tab', { name: '对象', exact: true })).toBeFocused()
  const position = page
    .locator('#editor-object-tools')
    .getByRole('button', { name: '位置', exact: true })
  await position.focus()
  await page.keyboard.press('Space')
  await expect(
    page.locator('#editor-object-tools').getByRole('button', { name: '左对齐', exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: '画布放大', exact: false }).focus()
  await page.keyboard.press('Enter')
  await page.screenshot({ path: info.outputPath('editor-keyboard-focus-1440.png') })
  const unnamed = await page
    .locator('#editor-object-tools button, .editor-ribbon button')
    .evaluateAll(
      (buttons) =>
        buttons.filter(
          (button) =>
            button.getClientRects().length &&
            !button.closest('[inert]') &&
            !button.hasAttribute('disabled') &&
            !button.getAttribute('aria-label') &&
            !button.textContent?.trim()
        ).length
    )
  expect(unnamed).toBe(0)
})

test('审查修复：检查建议定位后保留结果，不产生正文修改', async ({ page }, info) => {
  const f = await setup(page, false, false, ['quality.read', 'quality.run'], true)
  await page.getByRole('button', { name: '内容检查', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '检查已保存版本', exact: true })
  await dialog.getByRole('button', { name: '开始检查', exact: true }).click()
  await expect(dialog.locator('.finding-list li').first()).toContainText('建议：核对第1条问题')
  await expect(dialog.locator('.finding-list li').first()).toContainText('第 1 页 · 1 个对象')
  await page.screenshot({ path: info.outputPath('quality-location-1440.png') })
  await dialog.locator('.finding-list li').first().getByRole('button', { name: '查看位置' }).click()
  await expect(dialog).not.toBeVisible()
  await expect(page.getByRole('tab', { name: '对象', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  await page.getByRole('button', { name: '返回检查结果（9）', exact: true }).click()
  await expect(dialog).toBeVisible()
  expect(f.operations).toHaveLength(0)
})

test('已保存版本可从编辑器发起内容检查并读取结果', async ({ page }) => {
  await setup(page, false, false, ['quality.run', 'quality.read'], true)
  const trigger = page.getByRole('button', { name: '内容检查', exact: true })
  await expect(trigger).toBeEnabled()
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: '检查已保存版本' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('checkbox')).toHaveCount(4)
  await expect(dialog.getByRole('checkbox', { name: /结构一致性/ })).toBeChecked()
  await expect(dialog).toContainText('检查页面、对象及表格和图表的数据关系。')
  await dialog.getByRole('button', { name: '开始检查', exact: true }).click()
  await expect(dialog.getByRole('heading', { name: '检查完成' })).toBeVisible()
  await expect(dialog).toContainText('问题总数')
  await expect(dialog.getByRole('button', { name: '展开全部问题（9）' })).toBeVisible()
  await dialog.getByRole('button', { name: '展开全部问题（9）' }).click()
  await expect(dialog.locator('.finding-list li')).toHaveCount(9)
})
test('无编辑权限可检查已保存版本，响应丢失后重试复用原请求键', async ({ page }) => {
  const fixture = await setup(page, false, false, ['quality.run', 'quality.read'], true, {
    openEditor: false,
    omitActions: ['deck.edit', 'deck.save'],
    loseQualityOnce: true,
  })
  const trigger = page.getByRole('button', { name: '内容检查', exact: true })
  await expect(trigger).toBeEnabled()
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: '检查已保存版本' })
  await dialog.getByRole('button', { name: '开始检查', exact: true }).click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await dialog.getByRole('button', { name: '核对原检查请求', exact: true }).click()
  await expect(dialog.getByRole('heading', { name: '检查完成' })).toBeVisible()
  expect(fixture.qualityKeys).toHaveLength(2)
  expect(new Set(fixture.qualityKeys).size).toBe(1)
  expect(fixture.qualityKeys[0]).toBeTruthy()
})
test('会话与编辑器可打开保存版本导出，保留画布和消息草稿且返回原入口', async ({ page }, info) => {
  const f = await setup(page, false, true, [
    'export.read',
    'export.create',
    'asset.create',
    'asset.owner',
  ])
  const list = { items: [], nextCursor: null, totalCount: 0, snapshotAt: draftNow }
  await page.route(`**/api/v1/decks/${draftIds.deck}/exports?*`, (route) =>
    route.fulfill({ json: list })
  )
  await page.route(`**/api/v1/decks/${draftIds.deck}/versions?*`, (route) =>
    route.fulfill({ json: list })
  )
  const message = page.getByLabel('消息', { exact: true })
  await message.fill('导出后继续保留这条未发送要求')
  const trigger = page.getByRole('button', { name: '导出 PPTX', exact: true })
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: '导出历史', exact: true })
  await expect(dialog.getByText('还没有完整保存版本，请先在编辑器保存历史版本。')).toBeVisible()
  await checkDesktopDialog(page, dialog, info, 'editor-export')
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(trigger).toBeFocused()
  await expect(message).toHaveValue('导出后继续保留这条未发送要求')
  await expect(page.locator('.pptist-editor')).toBeVisible()
  expect(f.operations).toHaveLength(0)
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
  await trigger.click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  expect(f.pageErrors).toEqual([])
})

test('同屏外部修订更新画布，生成时只读且持续对话，解锁后恢复原生编辑', async ({ page }) => {
  const f = await setup(page, false, true)
  const element = f.workspace.documentModel.pages[0].elements[0]
  if (element.kind !== 'text' || element.content.paragraphs[0].runs[0].kind !== 'text')
    throw new Error('缺少文字夹具')
  element.content.paragraphs[0].runs[0].text = '助手确认采用的新标题'
  element.elementRevision++
  f.workspace.documentModel.contentRevision++
  await page.getByRole('tab', { name: '资料', exact: true }).click()
  await page.getByRole('button', { name: '刷新会话', exact: true }).click()
  await page.getByRole('tab', { name: 'AI助手', exact: true }).click()
  await expect(page.locator('.center-body .editable-element-text')).toContainText(
    '助手确认采用的新标题'
  )
  f.workspace.writeControl.mode = 'generating'
  f.workspace.writeControl.generationTaskId = draftIds.task
  f.workspace.writeControl.revision++
  await expect(page.getByRole('region', { name: '只读文稿预览' })).toBeVisible({ timeout: 10000 })
  await expect(page.getByRole('button', { name: '保存正文', exact: true })).toBeDisabled()
  await page.getByLabel('消息', { exact: true }).fill('生成时仍可追加要求')
  await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeEnabled()
  await expect(page.getByRole('region', { name: '只读文稿预览' })).toContainText(
    '助手确认采用的新标题'
  )
  f.workspace.writeControl.mode = 'editable'
  f.workspace.writeControl.generationTaskId = null
  f.workspace.writeControl.revision++
  await expect(page.locator('.pptist-editor')).toBeVisible({ timeout: 10000 })
  await expect(page.locator('.center-body .editable-element-text')).toContainText(
    '助手确认采用的新标题'
  )
  await expect(page.getByLabel('消息', { exact: true })).toHaveValue('生成时仍可追加要求')
})

test('保存合并无关对象手改后，画布同步权威内容且后续编辑使用新对象基准', async ({ page }) => {
  const f = await setup(page, false, true)
  const original = f.workspace.documentModel.pages[0].elements[0]
  if (original.kind !== 'text') throw new Error('缺少文字夹具')
  const other = structuredClone(original)
  other.elementId = '00000000-0000-4000-8000-000000000070'
  other.geometry = { ...other.geometry, y: 160 }
  other.content.paragraphs[0].paragraphId = '00000000-0000-4000-8000-000000000071'
  other.content.paragraphs[0].runs[0].runId = '00000000-0000-4000-8000-000000000072'
  f.workspace.documentModel.pages[0].elements.push(other)
  f.workspace.documentModel.pages[0].elementOrder.push(other.elementId)
  f.workspace.documentModel.contentRevision++
  await expect(page.locator('.center-body .editable-element-text')).toHaveCount(2, {
    timeout: 10000,
  })
  const editable = page.locator('.center-body .editable-element-text').first()
  await editable.dblclick()
  await editable.locator('.ProseMirror').fill('当前窗口已保存的内容')
  await page.locator('#editor-title').click()
  // 另一窗口在本地编辑已落盘后保存无关对象；此后当前窗口保存必须合并并刷新实际画布。
  const changed = other.content.paragraphs[0].runs[0]
  if (changed.kind !== 'text') throw new Error('缺少文字run')
  changed.text = '另一窗口已保存的内容'
  other.elementRevision++
  f.workspace.documentModel.contentRevision++
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect.poll(() => f.operations.length).toBe(1)
  await expect(page.locator('.center-body .editable-element-text').nth(1)).toContainText(
    '另一窗口已保存的内容',
    { timeout: 10000 }
  )
  const second = page.locator('.center-body .editable-element-text').nth(1)
  await second.dblclick()
  await second.locator('.ProseMirror').press('ControlOrMeta+A')
  await page.keyboard.insertText('基于新内容继续修改')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect.poll(() => f.operations.length).toBe(2)
  expect(f.workspace.documentModel.pages[0].elements[1]).toMatchObject({
    content: { paragraphs: [{ runs: [{ text: '基于新内容继续修改' }] }] },
  })
})

test('同对象冲突比较与保留草稿，明确放弃后读取服务器并继续保存', async ({ page }, info) => {
  const f = await setup(page, false, true)
  const local = page.locator('.center-body .editable-element-text').first()
  await local.dblclick()
  await local.locator('.ProseMirror').fill('需要保留的本地草稿')
  await page.locator('#editor-title').click()
  const server = f.workspace.documentModel.pages[0].elements[0]
  if (server.kind !== 'text' || server.content.paragraphs[0].runs[0].kind !== 'text')
    throw new Error('缺少文字夹具')
  server.content.paragraphs[0].runs[0].text = '另一窗口保存的服务器内容'
  server.elementRevision++
  f.workspace.documentModel.contentRevision++
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  const comparison = page.getByRole('region', { name: '保存冲突内容比较' })
  await expect(comparison).toBeVisible()
  await expect(comparison.getByRole('region', { name: '本地未保存草稿' })).toContainText(
    '需要保留的本地草稿'
  )
  await expect(comparison.getByRole('region', { name: '服务器当前内容' })).toContainText(
    '另一窗口保存的服务器内容'
  )
  const original = structuredClone(f.workspace.documentModel)
  await page.screenshot({ path: info.outputPath('editor-conflict-comparison-1440.png') })
  await comparison.getByRole('button', { name: '采用服务器版本', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '放弃本地未保存修改？' })
  await expect(dialog.getByRole('button', { name: '保留本地草稿' })).toBeFocused()
  await page.screenshot({ path: info.outputPath('editor-conflict-confirmation-1440.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  const bounds = await dialog.boundingBox()
  expect(bounds).not.toBeNull()
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390)
  await page.screenshot({ path: info.outputPath('editor-conflict-confirmation-390.png') })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(local).toContainText('需要保留的本地草稿')
  await comparison.getByRole('button', { name: '采用服务器版本', exact: true }).click()
  await dialog.getByRole('button', { name: '确认放弃并读取服务器', exact: true }).click()
  await expect(comparison).toBeHidden()
  await expect(local).toContainText('另一窗口保存的服务器内容')
  expect(f.operations).toHaveLength(0)
  expect(f.workspace.documentModel).toEqual(original)
  await local.dblclick()
  await local.locator('.ProseMirror').fill('在服务器版本上继续编辑')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect.poll(() => f.operations.length).toBe(1)
  expect(f.workspace.documentModel.pages[0].elements[0]).toMatchObject({
    content: { paragraphs: [{ runs: [{ text: '在服务器版本上继续编辑' }] }] },
  })
})

test('新建PPTist文本框连续保存保留永久身份，结束输入和重开不丢最后输入', async ({ page }) => {
  const f = await setup(page)
  await page.locator('.add-element-handler .group-btn-main').filter({ hasText: '文本框' }).click()
  const canvas = page.locator('.center-body .viewport')
  const bounds = await canvas.boundingBox()
  expect(bounds).not.toBeNull()
  await page.mouse.move(bounds!.x + 40, bounds!.y + 40)
  await page.mouse.down()
  await page.mouse.move(bounds!.x + 240, bounds!.y + 100, { steps: 8 })
  await page.mouse.up()
  const text = page.locator('.center-body .ProseMirror[contenteditable="true"]')
  await text.fill('新建中文文本')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  const created = f.workspace.documentModel.pages[0].elements.find(
    (element) => element.kind === 'text'
  )!
  expect(created).toBeDefined()
  const id = created.elementId
  await text.fill('第二次中文编辑')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  const updated = f.workspace.documentModel.pages[0].elements.find(
    (element) => element.elementId === id
  )!
  expect(updated.kind === 'text' && updated.content.paragraphs[0].runs[0]).toMatchObject({
    text: '第二次中文编辑',
  })
  expect(f.workspace.documentModel.pages[0].elements).toHaveLength(2)
  await text.fill('关闭前最后输入')
  // PPTist首个Esc选择父段落；关闭产品工作台时仍须冲刷输入，选区装饰不能进入正文。
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(page.locator('.center-body').getByText('关闭前最后输入')).toBeVisible()
})

test('PPTist原生表格即时保存数值，复开保持单元格身份', async ({ page }) => {
  const f = await setup(page, false, 'table')
  await page.locator('.center-body .table-mask').dblclick()
  await page.locator('.center-body .editable-table .cell-text').dblclick()
  const cell = page.locator('.center-body .custom-textarea')
  await expect(cell).toBeVisible()
  await cell.fill('350')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  const element = f.workspace.documentModel.pages[0].elements[0]
  expect(element.kind === 'table' && element.content.cells[0].value).toEqual({
    kind: 'number',
    value: 350,
  })
  expect(element.kind === 'table' && element.content.cells[0].cellId).toBe(
    '00000000-0000-4000-8000-000000000032'
  )
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(page.locator('.center-body .cell-text')).toHaveText('350')
})

test('业务模型带样式的表格交给PPTist原生渲染和文字编辑，保存复开保留样式', async ({ page }) => {
  const f = await setup(page, false, 'styled-table')
  const original = structuredClone(f.workspace.documentModel.pages[0].elements[0])
  await page.locator('.center-body .table-mask').dblclick()
  await page.locator('.center-body .editable-table .cell-text').dblclick()
  await page.locator('.center-body .custom-textarea').fill('350')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  const updated = f.workspace.documentModel.pages[0].elements[0]
  if (original.kind !== 'table' || updated.kind !== 'table') throw new Error('表格身份丢失')
  expect(updated.content.cells[0].style).toEqual(original.content.cells[0].style)
  expect(updated.content.cells[0].value).toEqual({ kind: 'number', value: 350 })
  expect(updated.content.cells[0].text.paragraphs[0].runs[0]).toMatchObject({
    runId: original.content.cells[0].text.paragraphs[0].runs[0].runId,
    runStyle: { fontSize: 20, bold: true },
  })
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  const cell = page.locator('.center-body .cell-text')
  await expect(cell).toHaveText('350')
  await expect(cell).toHaveCSS('font-weight', '700')
  await expect(cell).toHaveCSS('color', 'rgb(255, 255, 255)')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(
      await page
        .locator('.editor-workspace')
        .evaluate((node) => node.scrollWidth <= node.clientWidth)
    ).toBe(true)
    await page.screenshot({ path: `test-results/table-adapter-${width}.png` })
  }
})

test('现有正式图片由PPTist显示和移动，保存复开保持资产、署名且不保存临时URL', async ({ page }) => {
  const f = await setup(page, false, 'image')
  const original = structuredClone(f.workspace.documentModel.pages[0].elements[0].content)
  const image = page.locator('.center-body .editable-element-image img')
  await expect(image).toBeVisible()
  await expect.poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBe(1)
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  expect(f.operations).toHaveLength(0)
  await expect(image).toHaveAttribute('alt', '已登记图片')
  await page.locator('.center-body .editable-element-image').click({ position: { x: 20, y: 20 } })
  await page.keyboard.press('ArrowRight')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  expect(f.operations).toHaveLength(1)
  expect(f.operations[0].changes.map((change) => change.kind)).toEqual(['transformElements'])
  expect(f.workspace.documentModel.pages[0].elements[0].content).toEqual(original)
  expect(JSON.stringify(f.operations)).not.toContain('blob:')
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect.poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBe(1)
  await page.screenshot({ path: 'test-results/editor-image-1440.png' })
})

test('图表原生弹层可交互，非法文字不能变零，修改保持point身份', async ({ page }) => {
  const f = await setup(page, false, 'chart')
  const chart = page.locator('.center-body .editable-element-chart')
  await chart.dblclick({ position: { x: 30, y: 30 } })
  const editor = page.locator('.editor-workspace .chart-data-editor')
  await expect(editor).toBeVisible()
  await editor.locator('#cell-1-1').fill('12万元')
  await editor.getByText('确认', { exact: true }).click()
  await expect(editor.getByRole('alert')).toContainText('明确的有限数值')
  expect(f.operations).toHaveLength(0)
  await editor.locator('#cell-1-1').fill('37')
  await editor.getByText('确认', { exact: true }).click()
  await expect(editor).toHaveCount(0)
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  const element = f.workspace.documentModel.pages[0].elements[0]
  expect(element.kind === 'chart' && element.content.series[0].points[0]).toMatchObject({
    pointId: '00000000-0000-4000-8000-000000000043',
    value: 37,
  })
  await chart.dblclick({ position: { x: 30, y: 30 } })
  await expect(editor).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await expect(page.locator('.editor-workspace')).toBeVisible()
})

test('表格编辑态将HTML当作文字，保存复开保留中文和普通空格', async ({ page }) => {
  const f = await setup(page, false, 'literal-table')
  await page.locator('.center-body .table-mask').dblclick()
  await page.locator('.center-body .cell-text').dblclick()
  const cell = page.locator('.center-body .custom-textarea')
  await expect(cell.locator('img')).toHaveCount(0)
  await cell.fill('<img src=x onerror="window.tableExecuted=true"> 改后 中文 空格')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  const element = f.workspace.documentModel.pages[0].elements[0]
  expect(element.kind === 'table' && element.content.cells[0].value).toEqual({
    kind: 'text',
    value: '<img src=x onerror="window.tableExecuted=true"> 改后 中文 空格',
  })
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(page.locator('.center-body img')).toHaveCount(0)
  expect(await page.evaluate(() => 'tableExecuted' in window)).toBe(false)
})

test('未接通动作禁用，上游模板未开放，缩放弹层位于编辑对话框内', async ({ page }) => {
  await setup(page)
  const picture = page.locator('.add-element-handler').getByText('图片', { exact: true })
  expect(await picture.evaluate((node) => !!node.closest('[inert][aria-disabled="true"]'))).toBe(
    true
  )
  expect(
    await page.locator('.add-slide .select-btn').evaluate((node) => !!node.closest('[inert]'))
  ).toBe(true)
  await page.locator('.center-body .editable-element-shape').click({ position: { x: 30, y: 30 } })
  await page.keyboard.press('Control+g')
  await expect(page.getByText('分组、锁定及对象层级调整暂未开放云端保存。')).toBeVisible()
  await page.locator('.right-handler .popover .text').click()
  await page
    .locator('.editor-workspace .popover-content')
    .getByText('200%', { exact: true })
    .click()
  await expect(page.locator('.right-handler .popover .text')).toHaveText('200%')
})

test('保存前重新授权，撤权后关闭原生画布并清理该文稿离线缓存', async ({ page }) => {
  const f = await setup(page)
  await page.locator('.center-body .editable-element-shape').click({ position: { x: 30, y: 30 } })
  await page.keyboard.press('ArrowRight')
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('aippt-editor-recovery')
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
        const records = await new Promise<number>((resolve, reject) => {
          const request = db.transaction('drafts').objectStore('drafts').count()
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
        db.close()
        return records
      })
    )
    .toBe(1)
  await page.route('**/api/v1/decks/*/workspace', (route) =>
    route.fulfill({
      status: 403,
      json: { code: 'PERMISSION_DENIED', message: '已撤销文稿访问权限' },
    })
  )
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('当前已无此文稿的访问权限，请返回会话重新核对。')).toBeVisible()
  await expect(page.locator('.cloud-pptist')).toHaveCount(0)
  expect(f.operations).toHaveLength(0)
  const recovery = await page.evaluate(async (id) => {
    const module = await import('/src/modules/editor/editor-recovery.ts')
    return module.readEditorRecovery(id, id)
  }, f.workspace.deck.id)
  expect(recovery).toBeNull()
})

test('PPTist原生中文富文本和演讲备注往返保存，不保存备注HTML', async ({ page }) => {
  const f = await setup(page, false, true)
  await page.locator('.center-body .editable-element-text').dblclick({ position: { x: 50, y: 20 } })
  const text = page.locator('.center-body .ProseMirror[contenteditable="true"]')
  await expect(text).toBeVisible()
  await text.fill('手动修改中文标题')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  const element = f.workspace.documentModel.pages[0].elements[0]
  expect(element.kind === 'text' && element.content.paragraphs[0].runs[0]).toMatchObject({
    kind: 'text',
    text: '手动修改中文标题',
  })
  const remark = page.locator('.center-bottom .ProseMirror[contenteditable="true"]')
  await remark.fill('来源待复核\n用户自写备注')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  expect(f.workspace.documentModel.pages[0].notes).toBe('来源待复核\n用户自写备注')
})

test('仅打开和保存PPTist中文文本不产生正文修改', async ({ page }) => {
  const f = await setup(page, false, true)
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  expect(f.operations).toHaveLength(0)
  expect(f.pageErrors).toEqual([])
})

test('PPTist形状内中文最后输入、未知保存和复开保留形状及文字身份', async ({ page }) => {
  const f = await setup(page, true, 'shape-text'),
    original = structuredClone(f.workspace.documentModel.pages[0].elements[0])
  if (original.kind !== 'shape' || !original.content.text) throw new Error('形状文字夹具错误')
  const editor = page.locator('.center-body .editable-element-shape .ProseMirror')
  await expect(editor).toHaveText('原始中文标题')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  expect(f.operations).toHaveLength(0)
  await editor.fill('形状内修改中文')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByRole('button', { name: '核对并继续保存', exact: true })).toBeVisible()
  await expect(page.locator('.editor-workspace [role="alert"]')).toContainText('fetch')
  await page.getByRole('button', { name: '核对并继续保存', exact: true }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  expect(f.operations).toHaveLength(1)
  expect(f.operations[0].changes.map((change) => change.kind)).toEqual(['setShape'])
  const saved = f.workspace.documentModel.pages[0].elements[0]
  if (saved.kind !== 'shape' || !saved.content.text) throw new Error('形状文字未保存')
  expect(saved.elementId).toBe(original.elementId)
  expect(saved.geometry).toEqual(original.geometry)
  expect(saved.content.geometrySource).toEqual(original.content.geometrySource)
  expect(saved.content.text.paragraphs[0].paragraphId).toBe(
    original.content.text.paragraphs[0].paragraphId
  )
  expect(saved.content.text.paragraphs[0].runs[0]).toMatchObject({
    runId: original.content.text.paragraphs[0].runs[0].runId,
    text: '形状内修改中文',
  })
  expect(saved.content.text.textFrame).toEqual(original.content.text.textFrame)
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(editor).toHaveText('形状内修改中文')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    const dialog = page.locator('.editor-workspace')
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    await page.screenshot({ path: `test-results/shape-text-${width}.png` })
  }
})

test('PPTist空形状双击新增文字、清空和重开不丢形状', async ({ page }) => {
  const f = await setup(page)
  const shape = page.locator('.center-body .editable-element-shape .element-content')
  await shape.dblclick({ position: { x: 50, y: 20 } })
  const editor = page.locator('.center-body .editable-element-shape .ProseMirror')
  await expect(editor).toBeVisible()
  await editor.fill('新增形状内文字')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  let saved = f.workspace.documentModel.pages[0].elements[0]
  expect(saved.kind === 'shape' && saved.content.text?.paragraphs[0].runs[0]).toMatchObject({
    text: '新增形状内文字',
  })
  // 原生全选命令同步富文本选区；fill('')直接设置DOM选区，可能在删除前被编辑器焦点恢复覆盖。
  await editor.press('ControlOrMeta+A')
  await editor.press('Backspace')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  await expect(editor).toBeEmpty()
  saved = f.workspace.documentModel.pages[0].elements[0]
  expect(saved.kind === 'shape' && saved.content.text).toBeNull()
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(shape).toBeVisible()
  await expect(editor).toHaveCount(0)
})

test('云端开放PPTist原生文字样式，行距修改保存复开且不暴露未映射控件', async ({ page }, info) => {
  const f = await setup(page, false, 'spaced-text')
  await page.locator('.center-body .editable-element-text').click({ position: { x: 50, y: 20 } })
  await page.getByRole('tab', { name: '对象', exact: true }).click()
  const tab = page.locator('.toolbar .tab').filter({ hasText: /^样式$/ })
  await expect(tab).not.toHaveAttribute('aria-disabled', 'true')
  await tab.click()
  const panel = page.locator('.text-style-panel')
  await expect(panel).toBeVisible()
  await expect(panel.getByText('固定高度：')).toHaveCount(0)
  await expect(panel.locator('[data-tippy-content="文字高亮"]')).toHaveCount(0)
  const spacing = panel.locator('.row').filter({ hasText: '行间距：' }).locator('.select')
  await spacing.click()
  await page.locator('.pptist-overlays .option').filter({ hasText: /^2倍$/ }).click()
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  const element = f.workspace.documentModel.pages[0].elements[0]
  expect(
    element.kind === 'text' && element.content.paragraphs[0].paragraphStyle.lineSpacing
  ).toEqual({ kind: 'multiple', value: 2 })
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await page.locator('.center-body .editable-element-text').click({ position: { x: 50, y: 20 } })
  await page.getByRole('tab', { name: '对象', exact: true }).click()
  await page
    .locator('.toolbar .tab')
    .filter({ hasText: /^样式$/ })
    .click()
  await expect(
    panel.locator('.row').filter({ hasText: '行间距：' }).locator('.selector')
  ).toHaveText('2倍')
  await expect(page.locator('.center-body .element-content')).toContainText('原始中文标题')
  await expect(
    panel.locator('.row').filter({ hasText: '段间距：' }).locator('.selector')
  ).toHaveText('9.722px')
  await expect(
    panel.locator('.row').filter({ hasText: '字间距：' }).locator('.selector')
  ).toHaveText('1.667px')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.screenshot({
      path: info.outputPath(`cloud-text-style-${width}.png`),
      fullPage: false,
    })
  }
})

test('PPTist原生行距、段距和字距在进入编辑、修改与复开后保持', async ({ page }) => {
  const f = await setup(page, false, 'spaced-text')
  const element = f.workspace.documentModel.pages[0].elements[0]
  if (element.kind !== 'text') throw new Error('夹具缺少文字')
  const original = structuredClone(element.content)
  await page.locator('.center-body .editable-element-text').dblclick({ position: { x: 50, y: 20 } })
  const text = page.locator('.center-body .ProseMirror[contenteditable="true"]')
  await expect(text).toBeVisible()
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  expect(f.operations).toHaveLength(0)
  await text.locator('p').nth(1).click()
  await page.keyboard.press('End')
  await page.keyboard.insertText('补充')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  const saved = f.workspace.documentModel.pages[0].elements[0]
  if (saved.kind !== 'text') throw new Error('文字被错误替换')
  expect(saved.content.paragraphs.map((p) => p.paragraphStyle)).toEqual(
    original.paragraphs.map((p) => p.paragraphStyle)
  )
  expect(
    saved.content.paragraphs[1].runs.map((run) => (run.kind === 'text' ? run.text : '\n')).join('')
  ).toContain('补充')
  expect(
    saved.content.paragraphs[1].runs.every(
      (run) => run.kind !== 'text' || run.runStyle.characterSpacing === 1.2
    )
  ).toBe(true)
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  const content = page.locator('.center-body .editable-element-text .element-content')
  await expect(content).toBeVisible()
  const layout = await content.evaluate((node) => {
    const css = getComputedStyle(node)
    const paragraph = getComputedStyle(node.querySelector('p:nth-child(2)')!)
    return {
      lineHeight: css.lineHeight,
      letterSpacing: css.letterSpacing,
      gap: paragraph.marginTop,
    }
  })
  const scale = 1000 / f.workspace.documentModel.pageSize.width
  expect(parseFloat(layout.letterSpacing)).toBeCloseTo(1.2 * scale, 3)
  expect(parseFloat(layout.gap)).toBeCloseTo(7 * scale, 3)
  expect(layout.lineHeight).not.toBe('normal')
})

for (const variant of ['theme-text', 'theme-shape-text'] as const)
  test(`${variant}追加文字保存后保留主题绑定，复开跟随新主题`, async ({ page }) => {
    const f = await setup(page, false, variant)
    const selector = variant === 'theme-text' ? '.editable-element-text' : '.editable-element-shape'
    const element = page.locator(`.center-body ${selector}`)
    await element.dblclick({ position: { x: 50, y: 20 } })
    const editor = element.locator('.ProseMirror[contenteditable="true"]')
    await expect(editor).toBeVisible()
    await page.keyboard.press('End')
    await page.keyboard.insertText('追加')
    await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
    await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
    const saved = f.workspace.documentModel.pages[0].elements[0]
    const content =
      saved.kind === 'text' ? saved.content : saved.kind === 'shape' ? saved.content.text : null
    if (!content) throw new Error('保存后文字丢失')
    for (const run of content.paragraphs.flatMap((p) => p.runs)) {
      if (run.kind !== 'text') continue
      expect(run.runStyle.font).toEqual({ kind: 'theme', token: 'minorEastAsian' })
      expect(run.runStyle.color).toEqual({ kind: 'theme', token: 'accent1', transforms: [] })
    }
    expect(content.paragraphs.flatMap((p) => p.runs).filter((r) => r.kind === 'text')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          text: expect.stringContaining('追加'),
          runStyle: expect.objectContaining({
            font: { kind: 'theme', token: 'minorEastAsian' },
            color: { kind: 'theme', token: 'accent1', transforms: [] },
          }),
        }),
      ])
    )
    await page.getByRole('button', { name: '展开对话', exact: true }).click()
    await expect(page.locator('.editor-workspace')).toHaveCount(0)
    const recovery = await page.evaluate(
      async ({ ownerId, deckId }) => {
        const path = '/src/modules/editor/editor-recovery.ts'
        const { readEditorRecovery } = await import(path)
        return readEditorRecovery(ownerId, deckId)
      },
      { ownerId: f.workspace.deck.ownerId, deckId: f.workspace.deck.id }
    )
    expect(recovery?.edits).toEqual([])
    // 模拟服务器切换主题后的新快照，验证真实HTML渲染而非仅比较保存字段。
    const theme = f.workspace.documentModel.theme
    theme.colors.find((entry) => entry.token === 'accent1')!.color = {
      kind: 'srgb',
      value: '#ff0000',
      alpha: 1,
    }
    theme.fonts.find((entry) => entry.token === 'minorEastAsian')!.font = {
      kind: 'explicit',
      fontFamily: 'Arial',
      fontAssetRef: null,
    }
    f.workspace.documentModel.contentRevision++
    f.workspace.documentModel.environmentRevision++
    const latest = page.waitForResponse((response) => response.url().endsWith('/workspace'))
    await page.getByRole('button', { name: '在线编辑', exact: true }).click()
    expect((await (await latest).json()).documentModel.theme).toEqual(theme)
    // ProseMirror将字号、字体和颜色拆成嵌套span，实际文字的计算样式位于最内层。
    const text = element.locator('.element-content p span').last()
    await expect(text).toHaveCSS('color', 'rgb(255, 0, 0)')
    await expect(text).toHaveCSS('font-family', 'Arial')
  })

test('主题文字实际修改颜色和字体时保存局部覆盖，局部加粗不解除主题绑定', async ({ page }) => {
  const f = await setup(page, false, 'theme-text')
  const result = await page.evaluate(async (model) => {
    const { toPptistDocument, fromPptistDocument } =
      await import('/src/modules/editor/pptist-adapter.ts')
    const view = toPptistDocument(model)
    const element = view.slides[0].elements[0]
    if (element.type !== 'text') throw new Error('缺少文字')
    const html = new DOMParser().parseFromString(element.content, 'text/html')
    const span = html.querySelector('span')!
    const style = span.getAttribute('style')!
    span.innerHTML = `原始<strong>中文</strong>标题追加`
    element.content = html.body.innerHTML
    const bold = fromPptistDocument(model, view).pages[0].elements[0]
    span.setAttribute('style', style)
    span.style.color = '#00ff00'
    span.style.fontFamily = 'Arial'
    element.content = html.body.innerHTML
    const changed = fromPptistDocument(model, view).pages[0].elements[0]
    if (bold.kind !== 'text' || changed.kind !== 'text') throw new Error('文字类型改变')
    return { bold: bold.content, changed: changed.content }
  }, f.workspace.documentModel)
  const boldRuns = result.bold.paragraphs.flatMap((p) => p.runs)
  expect(boldRuns.some((r) => r.kind === 'text' && r.runStyle.bold)).toBe(true)
  for (const run of boldRuns) {
    if (run.kind !== 'text') continue
    expect(run.runStyle.font).toEqual({ kind: 'theme', token: 'minorEastAsian' })
    expect(run.runStyle.color).toEqual({ kind: 'theme', token: 'accent1', transforms: [] })
  }
  for (const run of result.changed.paragraphs.flatMap((p) => p.runs)) {
    if (run.kind !== 'text') continue
    expect(run.runStyle.font).toEqual({ kind: 'explicit', fontFamily: 'Arial', fontAssetRef: null })
    expect(run.runStyle.color).toEqual({ kind: 'srgb', value: '#00ff00', alpha: 1 })
  }
})

test('适配器解析富文本与备注时拒绝脚本和外部标记，换行保持逻辑文本', async ({ page }) => {
  await setup(page)
  const result = await page.evaluate(async () => {
    const adapter = await import('/src/modules/editor/pptist-adapter.ts')
    const textAdapter = await import('/src/modules/editor/text-adapter.ts')
    const notes = adapter.notesFromHtml('<p>第一行<br>第二行</p><p>&lt;第三行&gt;</p>')
    let rejected = 0
    for (const value of [
      '<script>alert(1)</script>',
      '<img src="https://example.test/a">',
      '<p onclick="x()">内容</p>',
    ]) {
      try {
        textAdapter.textFromHtml(
          value,
          {
            paragraphs: [],
            textFrame: {
              margins: { top: 0, left: 0, right: 0, bottom: 0 },
              verticalAlign: 'top',
              direction: 'horizontal',
              overflow: 'error',
            },
          },
          1
        )
      } catch {
        rejected++
      }
    }
    return { notes, rejected }
  })
  expect(result).toEqual({ notes: '第一行\n第二行\n<第三行>', rejected: 3 })
})

test('PPTist原生画布修改位置，保存正文并复开恢复同一对象', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (failure) => errors.push(failure.message))
  const f = await setup(page)
  const element = page.locator('.center-body .editable-element-shape').first()
  await expect(element).toBeVisible()
  await element.click({ position: { x: 30, y: 30 } })
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  expect(f.operations).toHaveLength(1)
  expect(f.operations[0].changes[0].kind).toBe('transformElements')
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(page.locator('.pptist-editor')).toBeVisible()
  expect(f.workspace.documentModel.pages[0].elements[0].elementId).toBe(draftIds.shape)
  expect(errors).toEqual([])
})

test('保存响应丢失，重开编辑先查原回执且不重复提交', async ({ page }) => {
  const f = await setup(page, true)
  await page
    .locator('.center-body .editable-element-shape')
    .first()
    .click({ position: { x: 30, y: 30 } })
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.locator('.editor-workspace [role="alert"]')).toBeVisible()
  await page.getByRole('button', { name: '展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(page.getByText('已恢复未确认编辑，保存时先核对原回执。')).toBeVisible()
  await page.getByRole('button', { name: '核对并继续保存' }).click()
  await expect(page.getByText('正文已由服务器确认。')).toBeVisible()
  expect(f.operations).toHaveLength(1)
  expect(f.receiptReads()).toBe(1)
})

for (const width of [1440, 1920, 2560]) {
  test(`PPTist编辑桌面${width}布局、焦点和资源`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    await setup(page)
    await expect(page.locator('.editor-workspace')).toBeVisible()
    await expect(page.locator('.editor-workspace .layout-content-left')).toBeVisible()
    await expect(page.locator('.editor-heading')).toHaveCount(1)
    await expect(page.locator('.conversation-workspace > .design-heading')).toBeHidden()
    await expect(page.getByRole('tablist', { name: '编辑工具' })).toBeVisible()
    await expect(page.locator('.editor-ribbon')).toBeVisible()
    await expect(page.locator('.editor-workspace .layout-content-right')).toBeHidden()
    const navigation = (await page.locator('.layout-content-left').boundingBox())!
    const canvas = (await page.locator('.layout-content-center').boundingBox())!
    const side = (await page.locator('.conversation-panel').boundingBox())!
    const heading = (await page.locator('.editor-heading').boundingBox())!
    const ribbon = (await page.locator('.editor-ribbon').boundingBox())!
    expect(navigation.width).toBe(178)
    expect(side.width).toBeCloseTo(Math.max(360, Math.min(width * 0.24, 400)), 0)
    expect(Math.abs(navigation.x + navigation.width - canvas.x)).toBeLessThan(2)
    expect(Math.abs(canvas.x + canvas.width - side.x)).toBeLessThan(2)
    expect(Math.abs(canvas.y - side.y)).toBeLessThan(2)
    expect(ribbon.y).toBeGreaterThanOrEqual(heading.y + heading.height)
    expect(canvas.y).toBeGreaterThanOrEqual(ribbon.y + ribbon.height)
    await expect(page.getByLabel('本次对话目标')).toBeVisible()
    expect(
      await page
        .locator('.conversation-workspace.editing')
        .evaluate((node) => node.scrollWidth <= node.clientWidth)
    ).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: `test-results/editor-${width}.png` })
    await page.getByRole('button', { name: '大纲', exact: true }).click()
    await expect(page.locator('.page-outline button')).toHaveCount(1)
    await page.getByRole('button', { name: '幻灯片', exact: true }).click()
    await page.getByRole('tab', { name: '插入', exact: true }).click()
    await expect(page.getByRole('button', { name: '插入文本框', exact: true })).toBeVisible()
    await page.getByRole('tab', { name: '开始', exact: true }).click()
    await page.locator('.center-body .editable-element-shape').click({ position: { x: 30, y: 30 } })
    await page.getByRole('tab', { name: '对象', exact: true }).click()
    await expect(page.locator('#editor-object-tools .toolbar')).toBeVisible()
    expect((await page.locator('.layout-content-center').boundingBox())!.width).toBeCloseTo(
      canvas.width
    )
    await page.screenshot({ path: `test-results/editor-objects-${width}.png` })
    await page.getByRole('tab', { name: '资料', exact: true }).click()
    await expect(page.getByRole('region', { name: '创作简报与大纲' })).toBeVisible()
    await expect(page.locator('.document-summary')).toHaveCount(1)
    await page.screenshot({ path: `test-results/editor-sources-${width}.png` })
    await page.locator('#editor-title').focus()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: '文稿筛选与管理', exact: true })).toBeVisible()
  })
}
