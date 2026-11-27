import { fixtureRecoveryKey, protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { navigate } from './navigation'

const deckImportRecoveryDatabase = fixtureRecoveryKey('aippt-deck-import-recovery')

async function createPptx(page: Page, title = '外部修改后的中文标题') {
  // 使用PPTist现有导出器生成真实PPTX容器，避免用任意字节冒充可解析Office文件。
  const bytes = await page.evaluate(async (text) => {
    const load = (path: string) => import(/* @vite-ignore */ path)
    const { default: useExport } = await load('/src/hooks/useExport.ts')
    const slides = [
      {
        id: 'page-one',
        elements: [
          {
            id: 'title',
            type: 'text',
            left: 80,
            top: 100,
            width: 650,
            height: 100,
            rotate: 0,
            content: `<p style="font-size:36px">${text}</p>`,
            defaultFontName: 'Arial',
            defaultColor: '#172949',
          },
        ],
      },
    ]
    const exporter = useExport({
      slides,
      title: '外部文稿',
      viewportSize: 1000,
      pageSizePt: { width: 720, height: 405 },
      sourceSha256: 'a'.repeat(64),
      theme: {
        themeColors: ['#3157d5'],
        fontColor: '#172949',
        fontName: 'Arial',
        backgroundColor: '#ffffff',
        shadow: { h: 0, v: 0, blur: 0, color: '#000000' },
        outline: { width: 0, color: '#000000', style: 'solid' },
      },
    })
    const blob = await exporter.exportPPTX(slides, false, false)
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, title)
  return Buffer.from(bytes)
}

async function setup(
  page: Page,
  home = false,
  personalActions = ['deck.read'],
  cloud = false,
  cloudOptions: {
    awaitingDecision?: boolean
    loseDecisionOnce?: boolean
    failedReport?: boolean
  } = {}
) {
  const now = '2026-10-18T00:00:00Z'
  const list = { items: [], nextCursor: null, totalCount: 0, snapshotAt: now }
  const uploadId = '00000000-0000-4000-8000-000000000010'
  const importId = '00000000-0000-4000-8000-000000000011'
  const deckId = '00000000-0000-4000-8000-000000000012'
  let uploadInput: { sizeBytes: number; sha256: string } | null = null
  let uploadReady = false
  let awaitingDecision = cloudOptions.awaitingDecision === true
  let loseDecisionOnce = cloudOptions.loseDecisionOnce === true
  const failedReport = cloudOptions.failedReport === true
  const reportHash = 'b'.repeat(64)
  const writes: string[] = []
  const decisionWrites: Array<{ key: string; body: unknown }> = []
  let importInput: {
    normalizedModel?: { pages?: unknown[]; slideOrder?: string[] }
    normalization?: { parserId?: string; parserVersion?: string; warnings?: string[] }
  } | null = null
  const buildImportRun = () => ({
    id: importId,
    revision: awaitingDecision ? 1 : 2,
    taskId: importId,
    sourceAssetId: uploadId,
    state: failedReport ? 'failed' : awaitingDecision ? 'awaiting_decision' : 'completed',
    origin: {
      status: 'not_provided',
      originalDeckId: null,
      originalDeckVersionId: null,
      exportId: null,
      method: 'none',
      reason: null,
    },
    capabilityReport:
      awaitingDecision || failedReport
        ? {
            reportRevision: 1,
            reportHash,
            parserSnapshot: {
              parserId: 'pptx-fixture',
              parserVersion: '1',
              adapterVersion: '1',
              inputSha256: uploadInput?.sha256 ?? '0'.repeat(64),
              configVersion: 1,
              configHash: 'c'.repeat(64),
              artifactAssetId: null,
              languageDataDigest: null,
              warnings: [],
            },
            issues: [
              {
                code: 'ADVANCED_OBJECT_UNSUPPORTED',
                severity: failedReport ? 'blocking' : 'decision_required',
                objectId: '00000000-0000-4000-8000-000000000013',
                sourcePart: 'ppt/slides/slide1.xml',
                objectKind: 'chart',
                preserveEligible: false,
                message: failedReport
                  ? '备注中包含未映射的图片，无法保存完整文稿'
                  : '图表需要确认移除',
              },
            ],
            requiredDecisionCount: failedReport ? 0 : 1,
            nativeObjectCount: 0,
            preservedObjectCount: 0,
            blockingObjectCount: failedReport ? 1 : 0,
            sourceGraphManifestAssetId: null,
          }
        : null,
    differenceReportHash: awaitingDecision || failedReport ? reportHash : null,
    differences: [],
    resultDeckId: awaitingDecision || failedReport ? null : deckId,
    resultDeckVersionId: awaitingDecision || failedReport ? null : deckId,
    failure: failedReport
      ? {
          stage: 'parse',
          code: 'TASK_STEP_FAILED',
          retryable: false,
          message: '导入未完成，请核对能力报告',
        }
      : null,
    createdAt: now,
    updatedAt: now,
  })
  if (cloud)
    await page.route('**/part', async (route) =>
      route.fulfill(
        protocolResponse({
          status: 200,
          headers: {
            etag: 'part-etag',
            'access-control-allow-origin': '*',
            'access-control-expose-headers': 'etag',
          },
        })
      )
    )
  await page.route('**/api/v1/**', async (route) => {
    if (route.request().method() !== 'GET') writes.push(route.request().url())
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (cloud && path === '/uploads' && route.request().method() === 'POST') {
      uploadInput = route.request().postDataJSON()
      await route.fulfill(
        protocolResponse({
          json: {
            id: uploadId,
            status: 'uploading',
            expiresAt: '2030-01-01T00:00:00Z',
            parts: [
              {
                partNumber: 1,
                offsetBytes: 0,
                lengthBytes: uploadInput.sizeBytes,
                url: 'https://storage.test/part',
              },
            ],
            assetId: null,
            purpose: 'deck_import',
            revision: 1,
            taskId: null,
            failure: null,
            configVersion: 1,
            actualSha256: null,
            pagePreview: null,
          },
        })
      )
      return
    }
    if (cloud && path === `/uploads/${uploadId}/completion`) {
      uploadReady = true
      await route.fulfill(
        protocolResponse({
          json: {
            requestId: uploadId,
            resourceId: uploadId,
            taskId: uploadId,
            statusUrl: `/api/v1/tasks/${uploadId}`,
            resourceUrl: `/api/v1/uploads/${uploadId}`,
          },
        })
      )
      return
    }
    if (cloud && path === `/uploads/${uploadId}`) {
      await route.fulfill(
        protocolResponse({
          json: {
            id: uploadId,
            status: uploadReady ? 'ready' : 'uploading',
            expiresAt: '2030-01-01T00:00:00Z',
            parts: uploadReady
              ? []
              : [
                  {
                    partNumber: 1,
                    offsetBytes: 0,
                    lengthBytes: uploadInput?.sizeBytes ?? 1,
                    url: 'https://storage.test/part',
                  },
                ],
            assetId: uploadReady ? uploadId : null,
            purpose: 'deck_import',
            revision: 1,
            taskId: null,
            failure: null,
            configVersion: 1,
            actualSha256: uploadReady ? uploadInput?.sha256 : null,
            pagePreview: null,
          },
        })
      )
      return
    }
    if (cloud && path === '/deck-imports' && route.request().method() === 'POST') {
      importInput = route.request().postDataJSON()
      await route.fulfill(
        protocolResponse({
          json: {
            requestId: importId,
            resourceId: importId,
            taskId: importId,
            statusUrl: `/api/v1/tasks/${importId}`,
            resourceUrl: `/api/v1/deck-imports/${importId}`,
          },
        })
      )
      return
    }
    if (cloud && path === `/deck-imports/${importId}`) {
      await route.fulfill(
        protocolResponse({
          headers: { etag: '"1"' },
          json: buildImportRun(),
        })
      )
      return
    }
    if (
      cloud &&
      path === `/deck-imports/${importId}/decisions` &&
      route.request().method() === 'POST'
    ) {
      decisionWrites.push({
        key: route.request().headers()['idempotency-key'] ?? '',
        body: route.request().postDataJSON(),
      })
      if (loseDecisionOnce) {
        loseDecisionOnce = false
        await route.abort('failed')
        return
      }
      awaitingDecision = false
      await route.fulfill(protocolResponse({ headers: { etag: '"2"' }, json: buildImportRun() }))
      return
    }
    await route.fulfill(
      protocolResponse({
        json:
          path === '/me'
            ? {
                user: { id: '00000000-0000-4000-8000-000000000001', displayName: '导入用户' },
                csrfToken: 'test',
                personalActions,
                platformActions: [],
                session: {
                  createdAt: now,
                  idleExpiresAt: now,
                  absoluteExpiresAt: now,
                  authorizationRevision: 1,
                  identityCheckedAt: now,
                },
              }
            : list,
      })
    )
  })
  await page.goto('/')
  if (!home) await navigate(page, '我的演示文稿')
  return { writes, decisionWrites, importInput: () => importInput }
}

test('只读账号从文稿列表共用入口本地打开PPTX，关闭后返回列表按钮', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const { writes } = await setup(page)
  // 用现有PPTist导出器生成真实PPTX容器，再从业务入口导入；不模拟解析器或画布。
  const bytes = await createPptx(page)
  const trigger = page.getByRole('button', { name: '导入已修改的 PPTX', exact: true })
  await expect(page.getByRole('button', { name: '＋ 新建演示文稿', exact: true })).toBeDisabled()
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(trigger).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`shared-import-${width}x${height}.png`),
      animations: 'disabled',
    })
  }
  await trigger.focus()
  const chooser = page.waitForEvent('filechooser')
  await trigger.press('Enter')
  await (
    await chooser
  ).setFiles({
    name: '外部修改.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: bytes,
  })
  const dialog = page.getByRole('dialog', { name: '外部修改.pptx' })
  await expect(dialog.getByRole('button', { name: '导出 PPTX' })).toBeEnabled({ timeout: 30000 })
  await expect(dialog.locator('.cloud-pptist')).toContainText('外部修改后的中文标题')
  await expect(dialog).toContainText('默认在浏览器中独立打开')
  // 动画样式随编辑器延迟加载，打开本地文稿后仍应支持原生对象动画。
  const animation = await dialog.evaluate((node) => {
    const preview = document.createElement('span')
    preview.className = 'animate__animated animate__bounce'
    node.append(preview)
    const name = getComputedStyle(preview).animationName
    preview.remove()
    return name
  })
  expect(animation).toBe('bounce')
  // 桌面短屏隐藏工具栏文字，用触发区的标题定位媒体入口。
  await dialog.getByTitle('音视频暂未开放云端保存', { exact: true }).click()
  await expect(dialog.getByPlaceholder(/^请输入视频地址/)).toHaveValue('')
  await dialog.getByRole('button', { name: '音频', exact: true }).click()
  const audioInput = dialog.getByPlaceholder(/^请输入音频地址/)
  await expect(audioInput).toHaveValue('')
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  await expect(audioInput).toBeHidden()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.screenshot({ path: info.outputPath(`pptx-import-${width}.png`) })
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
  }
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '导出 PPTX' }).click()
  expect((await download).suggestedFilename()).toBe('外部修改.pptx')
  await dialog.getByRole('button', { name: '关闭本地文稿' }).click()
  await expect(dialog).not.toBeVisible()
  await expect(trigger).toBeFocused()
  await expect(page.getByRole('heading', { name: '我的演示文稿', exact: true })).toBeVisible()
  expect(writes).toEqual([])
  expect(errors).toEqual([])
})

test('全局菜单直接导入，解析失败允许键盘返回创建入口', async ({ page }) => {
  await setup(page, false, ['deck.read', 'deck.create'])
  const trigger = page.getByRole('button', { name: '＋ 新建演示文稿', exact: true })
  await trigger.click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: '导入 PPTX', exact: true }).click()
  await (
    await chooser
  ).setFiles({
    name: '损坏.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: Buffer.from('broken'),
  })
  const dialog = page.getByRole('dialog', { name: '损坏.pptx' })
  await expect(dialog.getByRole('alert')).toContainText('无法读取')
  await expect(dialog.getByRole('button', { name: '导出 PPTX' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(trigger).toBeFocused()
  await trigger.click()
  await page.getByRole('menuitem', { name: '使用模板', exact: true }).click()
  await expect(page.getByRole('heading', { name: '模板与布局', exact: true })).toBeVisible()
  await expect(page.getByRole('menu')).toHaveCount(0)
  // 再从首页导入时应回到首页按钮，不能沿用此前侧栏创建入口。
  await navigate(page, '创作工作台')
  await page.getByRole('tab', { name: '导入 PPTX', exact: true }).click()
  const homeTrigger = page.getByRole('button', { name: '选择 PPTX 文件', exact: true })
  const homeChooser = page.waitForEvent('filechooser')
  await homeTrigger.click()
  await (
    await homeChooser
  ).setFiles({
    name: '损坏.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: Buffer.from('broken'),
  })
  await expect(dialog.getByRole('alert')).toContainText('无法读取')
  await page.keyboard.press('Escape')
  await expect(homeTrigger).toBeFocused()
})

test('Office 修改版可从本地工作区创建云端独立文稿并读取完成状态', async ({ page }) => {
  const { writes, importInput } = await setup(
    page,
    true,
    ['deck.read', 'deck.create', 'asset.create', 'asset.read'],
    true
  )
  await page.evaluate(
    (databaseName) => indexedDB.deleteDatabase(databaseName),
    deckImportRecoveryDatabase
  )
  const bytes = await createPptx(page, '云端规范化验证')
  await page.getByLabel('选择导入的PPTX', { exact: true }).setInputFiles({
    name: '云端修改版.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: bytes,
  })
  const dialog = page.getByRole('dialog', { name: '云端修改版.pptx' })
  const cloud = dialog.getByRole('region', { name: '创建云端独立文稿' })
  await cloud.getByLabel('新文稿名称').fill('云端独立文稿')
  const submit = cloud.getByRole('button', { name: '上传并创建云端文稿' })
  await expect(submit).toBeEnabled({ timeout: 30000 })
  await submit.click()
  await expect(cloud.getByText('云端文稿已创建', { exact: false })).toBeVisible()
  await expect(cloud.getByRole('button', { name: '打开云端文稿' })).toBeVisible()
  expect(importInput()).toMatchObject({
    normalizedModel: {
      pages: [expect.any(Object)],
      slideOrder: [expect.any(String)],
    },
    normalization: {
      parserId: 'pptist-browser-pptx',
      parserVersion: 'pptxtojson-3.0.2/pptist-import-v1',
      warnings: [expect.stringContaining('仅保存PPTist'), expect.stringContaining('逐对象无损')],
    },
  })
  expect(writes).toEqual([
    expect.stringContaining('/uploads'),
    expect.stringContaining('/uploads/00000000-0000-4000-8000-000000000010/completion'),
    expect.stringContaining('/deck-imports'),
  ])
})

test('导入决策响应丢失后重开回填原选择，并重放冻结请求体', async ({ page }) => {
  const { decisionWrites } = await setup(
    page,
    true,
    ['deck.read', 'deck.create', 'asset.create', 'asset.read'],
    true,
    {
      awaitingDecision: true,
      loseDecisionOnce: true,
    }
  )
  await page.evaluate(
    (databaseName) => indexedDB.deleteDatabase(databaseName),
    deckImportRecoveryDatabase
  )
  const file = {
    name: '决策恢复.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: await createPptx(page, '决策恢复验证'),
  }
  await page.getByLabel('选择导入的PPTX', { exact: true }).setInputFiles(file)
  const dialog = page.getByRole('dialog', { name: '决策恢复.pptx' })
  const cloud = dialog.getByRole('region', { name: '创建云端独立文稿' })
  await cloud.getByLabel('新文稿名称').fill('决策恢复文稿')
  const submit = cloud.getByRole('button', { name: '上传并创建云端文稿' })
  await expect(submit).toBeEnabled({ timeout: 30000 })
  await submit.click()
  await expect(cloud.getByText('等待导入处理确认', { exact: false })).toBeVisible()
  const checkbox = cloud.getByRole('checkbox')
  await expect(checkbox).toHaveCount(1)
  await checkbox.check()
  await cloud.getByRole('button', { name: '确认全部选中对象并继续' }).click()
  await expect(cloud.getByRole('alert')).toBeVisible()

  await page.reload()
  await page.getByLabel('选择导入的PPTX', { exact: true }).setInputFiles(file)
  const reopened = page.getByRole('dialog', { name: '决策恢复.pptx' })
  const recovered = reopened.getByRole('region', { name: '创建云端独立文稿' })
  await expect(recovered.getByRole('checkbox')).toBeChecked()
  const replay = recovered.getByRole('button', { name: '核对原导入决策' })
  await expect(replay).toBeEnabled()
  await replay.click()
  await expect(recovered.getByText('云端文稿已创建', { exact: false })).toBeVisible()

  expect(decisionWrites).toHaveLength(2)
  expect(decisionWrites[1]?.key).toBe(decisionWrites[0]?.key)
  expect(decisionWrites[1]?.body).toEqual(decisionWrites[0]?.body)
})

test('导入失败仍展示后台能力报告，不能确认绕过阻断或打开半成品', async ({ page }) => {
  const { writes } = await setup(
    page,
    true,
    ['deck.read', 'deck.create', 'asset.create', 'asset.read'],
    true,
    { failedReport: true }
  )
  const bytes = await createPptx(page, '失败报告验证')
  await page.getByLabel('选择导入的PPTX', { exact: true }).setInputFiles({
    name: '失败报告.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: bytes,
  })
  const cloud = page
    .getByRole('dialog', { name: '失败报告.pptx' })
    .getByRole('region', { name: '创建云端独立文稿' })
  const submit = cloud.getByRole('button', { name: '上传并创建云端文稿' })
  await expect(submit).toBeEnabled({ timeout: 30000 })
  await submit.click()
  await expect(cloud.getByRole('heading', { name: '导入问题' })).toBeVisible()
  await expect(cloud.getByRole('list', { name: '导入能力报告' })).toContainText(
    '备注中包含未映射的图片，无法保存完整文稿'
  )
  await expect(cloud.getByRole('checkbox')).toHaveCount(0)
  await expect(cloud.getByRole('button', { name: '确认全部选中对象并继续' })).toHaveCount(0)
  await expect(cloud.getByRole('button', { name: '打开云端文稿' })).toHaveCount(0)
  expect(writes.filter((path) => path.includes('/decisions'))).toHaveLength(0)
})
