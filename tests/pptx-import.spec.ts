import { fixtureRecoveryKey, protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { navigate } from './navigation'

const deckImportRecoveryDatabase = fixtureRecoveryKey('aippt-deck-import-recovery')

async function createPptx(page: Page, title = '外部修改后的中文标题', font = 'Arial') {
  // 使用PPTist现有导出器生成真实PPTX容器，避免用任意字节冒充可解析Office文件。
  const bytes = await page.evaluate(
    async ([text, family]) => {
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
              defaultFontName: family,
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
          fontName: family,
          backgroundColor: '#ffffff',
          shadow: { h: 0, v: 0, blur: 0, color: '#000000' },
          outline: { width: 0, color: '#000000', style: 'solid' },
        },
      })
      const blob = await exporter.exportPPTX(slides, false, false)
      return Array.from(new Uint8Array(await blob.arrayBuffer()))
    },
    [title, font]
  )
  return Buffer.from(bytes)
}

async function setup(
  page: Page,
  home = false,
  personalActions = ['deck.read'],
  cloud = false,
  cloudOptions: {
    warningReport?: boolean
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
  const warningReport = cloudOptions.warningReport === true
  const failedReport = cloudOptions.failedReport === true
  const reportHash = 'b'.repeat(64)
  const writes: string[] = []
  let importInput: {
    normalizedModel?: { pages?: unknown[]; slideOrder?: string[] }
    normalization?: { parserId?: string; parserVersion?: string; warnings?: string[] }
  } | null = null
  const buildImportRun = () => ({
    id: importId,
    revision: 1,
    taskId: importId,
    sourceAssetId: uploadId,
    state: failedReport ? 'failed' : 'completed',
    origin: {
      status: 'not_provided',
      originalDeckId: null,
      originalDeckVersionId: null,
      exportId: null,
      method: 'none',
      reason: null,
    },
    capabilityReport:
      warningReport || failedReport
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
                severity: failedReport ? 'blocking' : 'warning',
                objectId: '00000000-0000-4000-8000-000000000013',
                sourcePart: 'ppt/slides/slide1.xml',
                objectKind: 'chart',
                preserveEligible: false,
                message: failedReport
                  ? '备注中包含未映射的图片，无法保存完整文稿'
                  : '原文件包含未映射图表对象，已按兼容模式完成导入。',
              },
            ],
            requiredDecisionCount: 0,
            nativeObjectCount: 0,
            preservedObjectCount: 0,
            blockingObjectCount: failedReport ? 1 : 0,
            sourceGraphManifestAssetId: null,
          }
        : null,
    differenceReportHash: warningReport || failedReport ? reportHash : null,
    differences: [],
    resultDeckId: failedReport ? null : deckId,
    resultDeckVersionId: failedReport ? null : deckId,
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
  return { writes, importInput: () => importInput }
}

test('只读账号从工作台共用入口本地打开PPTX，关闭后返回导入按钮', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const { writes } = await setup(page)
  // 用现有PPTist导出器生成真实PPTX容器，再从业务入口导入；不模拟解析器或画布。
  const customFont = 'AipptPrivateTypeface'
  const remoteFonts: string[] = []
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => {
    remoteFonts.push(route.request().url())
    return route.abort()
  })
  const bytes = await createPptx(page, '外部修改后的中文标题', customFont)
  const trigger = page.getByRole('button', { name: '导入 PPTX', exact: true })
  await expect(page.getByRole('button', { name: '空白文稿', exact: true })).toBeDisabled()
  await expect(page.getByRole('region', { name: '直接编辑' })).toContainText(
    '当前账号没有创建文稿的权限'
  )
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
  const imported = dialog.locator('.center-body').getByText('外部修改后的中文标题', { exact: true })
  await expect(imported).toHaveCSS('font-family', customFont)
  await expect(dialog.getByRole('button', { name: '关闭本地文稿' })).toBeVisible()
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
  expect(remoteFonts).toEqual([])
  await dialog.getByRole('button', { name: '关闭本地文稿' }).click()
  await expect(dialog).not.toBeVisible()
  await expect(trigger).toBeFocused()
  await expect(page.getByRole('heading', { name: '创建演示文稿', exact: true })).toBeVisible()
  expect(writes).toEqual([])
  expect(errors).toEqual([])
})

async function openKeyboardFixture(page: Page) {
  await setup(page)
  await page.getByLabel('选择导入的 PPTX', { exact: true }).setInputFiles({
    name: '键盘回归.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: await createPptx(page),
  })
  const dialog = page.getByRole('dialog', { name: '键盘回归.pptx' })
  await expect(dialog.getByRole('button', { name: '导出 PPTX' })).toBeEnabled({ timeout: 30000 })
  return dialog
}

test('本地工作区保留查找、删除与撤销快捷键，内嵌弹窗隔离画布命令', async ({ page }) => {
  const dialog = await openKeyboardFixture(page)
  const canvas = dialog.locator('.center-body.canvas')
  await canvas.focus()
  await page.keyboard.press('Control+f')
  await expect(dialog.getByPlaceholder('输入查找内容')).toBeFocused()
  await dialog.locator('.search-panel .close-btn').click()
  const text = dialog.locator('.center-body .editable-element > div')
  await expect(dialog.locator('.left-handler button').first()).toBeEnabled()
  await canvas.focus()
  await page.keyboard.press('Control+a')
  const snapshotCursor = await page.evaluate(async () => {
    const path = '/src/store/snapshot.ts'
    return (await import(path)).useSnapshotStore().snapshotCursor
  })
  await page.keyboard.press('Delete')
  await expect(text).toHaveCount(0)
  // 原生快照防抖落盘后再撤销，避免撤回导入动作或上一份快照。
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const path = '/src/store/snapshot.ts'
        return (await import(path)).useSnapshotStore().snapshotCursor
      })
    )
    .toBeGreaterThan(snapshotCursor)
  await canvas.focus()
  await page.keyboard.press('Control+z')
  await expect(text).toHaveCount(1)
  await canvas.press('Escape')
  await expect(dialog).toBeVisible()
  await dialog.getByTitle('公式暂未开放云端保存', { exact: true }).click()
  const nested = dialog.getByRole('dialog', { name: '编辑工具', exact: true })
  const cancel = nested.getByRole('button', { name: '取消', exact: true })
  await expect(cancel).toBeVisible()
  await cancel.focus()
  await page.keyboard.press('Control+f')
  await expect(dialog.locator('.search-panel')).toHaveCount(0)
  await expect(cancel).toBeFocused()
  await cancel.press('Enter')
  await expect(nested).toBeHidden()
})

test('非当前页批注标记支持鼠标及键盘切页后打开', async ({ page }) => {
  const dialog = await openKeyboardFixture(page)
  await page.evaluate(async () => {
    const path = '/src/store/slides.ts'
    const store = (await import(path)).useSlidesStore()
    const first = JSON.parse(JSON.stringify(store.slides[0]))
    // 直接提供两页不同批注，核验入口绑定的页面身份，不依赖 PPTX 解析器是否导入批注。
    store.setSlides(
      [1, 2].map((number) => ({
        ...first,
        id: `notes-page-${number}`,
        notes: [{ id: `note-${number}`, content: `第${number}页批注`, user: '核验用户', time: 0 }],
      }))
    )
    store.updateSlideIndex(0)
  })
  await dialog.getByRole('button', { name: '第 2 页有 1 条备注' }).click()
  await expect(dialog.locator('.notes-panel .title')).toHaveText('幻灯片2的批注')
  await expect(dialog.locator('.notes-panel .note > .content')).toHaveText('第2页批注')
  await dialog.getByRole('button', { name: '第 1 页有 1 条备注' }).press('Enter')
  await expect(dialog.locator('.notes-panel .title')).toHaveText('幻灯片1的批注')
  await expect(dialog.locator('.notes-panel .note > .content')).toHaveText('第1页批注')
})

test('演讲者按钮键盘激活不额外翻页，画布翻页与 Escape 退出保持可用', async ({ page }, info) => {
  const dialog = await openKeyboardFixture(page)
  await page.evaluate(async () => {
    const path = '/src/store/slides.ts'
    const store = (await import(path)).useSlidesStore()
    const first = JSON.parse(JSON.stringify(store.slides[0]))
    store.setSlides([1, 2, 3].map((number) => ({ ...first, id: `screen-page-${number}` })))
  })
  await dialog.locator('.center-body.canvas').focus()
  await page.keyboard.press('F5')
  // 原生普通视图的演讲者入口仍是图标，沿固定工具顺序进入实际放映视图。
  await dialog.locator('.tools-right .tool-btn').nth(4).click({ force: true })
  const presenter = dialog.locator('.presenter-view')
  const firstPage = presenter.getByRole('button', { name: '第 1 页', exact: true })
  const pen = presenter.getByRole('button', { name: '画笔', exact: true })
  await pen.press('Enter')
  await expect(pen).toHaveAttribute('aria-pressed', 'true')
  await expect(firstPage).toHaveAttribute('aria-current', 'true')
  await pen.press('Space')
  await expect(pen).toHaveAttribute('aria-pressed', 'false')
  await expect(firstPage).toHaveAttribute('aria-current', 'true')
  await presenter.getByRole('button', { name: '增大备注字号', exact: true }).press('Enter')
  await expect(firstPage).toHaveAttribute('aria-current', 'true')
  await presenter.getByRole('button', { name: '第 2 页', exact: true }).press('Enter')
  await expect(presenter.getByRole('button', { name: '第 2 页', exact: true })).toHaveAttribute(
    'aria-current',
    'true'
  )
  const stage = presenter.locator('.slide-list-wrap')
  await stage.evaluate((element) => {
    element.tabIndex = 0
    element.focus()
  })
  await page.keyboard.press('ArrowRight')
  await expect(presenter.getByRole('button', { name: '第 3 页', exact: true })).toHaveAttribute(
    'aria-current',
    'true'
  )
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(pen).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`presenter-keyboard-${width}x${height}.png`),
      animations: 'disabled',
    })
  }
  await pen.press('Escape')
  await expect(presenter).toHaveCount(0)
  await expect(dialog.locator('.pptist-editor')).toBeVisible()
})

test('工作台直接导入，解析失败允许键盘返回创建入口', async ({ page }) => {
  await setup(page, false, ['deck.read', 'deck.create'])
  const trigger = page.getByRole('button', { name: '导入 PPTX', exact: true })
  const chooser = page.waitForEvent('filechooser')
  await trigger.click()
  await (
    await chooser
  ).setFiles({
    name: '损坏.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: Buffer.from('broken'),
  })
  const dialog = page.getByRole('dialog', { name: '损坏.pptx' })
  await expect(dialog.getByRole('alert')).toContainText('无法读取', { timeout: 30000 })
  await expect(dialog.getByRole('button', { name: '导出 PPTX' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(trigger).toBeFocused()
  await page.getByRole('button', { name: /浏览模板/ }).click()
  await expect(page.getByRole('heading', { name: '模板与布局', exact: true })).toBeVisible()
  await navigate(page, '工作台')
  const homeTrigger = page.getByRole('button', { name: '导入 PPTX', exact: true })
  const homeChooser = page.waitForEvent('filechooser')
  await homeTrigger.click()
  await (
    await homeChooser
  ).setFiles({
    name: '损坏.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: Buffer.from('broken'),
  })
  await expect(dialog.getByRole('alert')).toContainText('无法读取', { timeout: 30000 })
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
  await page.getByLabel('选择导入的 PPTX', { exact: true }).setInputFiles({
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

test('云端导入包含非阻断告警时直接完成，展示兼容性提示且可打开文稿', async ({ page }) => {
  await setup(page, true, ['deck.read', 'deck.create', 'asset.create', 'asset.read'], true, {
    warningReport: true,
  })
  await page.evaluate(
    (databaseName) => indexedDB.deleteDatabase(databaseName),
    deckImportRecoveryDatabase
  )
  const file = {
    name: '兼容告警.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: await createPptx(page, '兼容告警验证'),
  }
  await page.getByLabel('选择导入的 PPTX', { exact: true }).setInputFiles(file)
  const dialog = page.getByRole('dialog', { name: '兼容告警.pptx' })
  const cloud = dialog.getByRole('region', { name: '创建云端独立文稿' })
  await cloud.getByLabel('新文稿名称').fill('兼容告警文稿')
  const submit = cloud.getByRole('button', { name: '上传并创建云端文稿' })
  await expect(submit).toBeEnabled({ timeout: 30000 })
  await submit.click()
  await expect(cloud.getByText('云端文稿已创建', { exact: false })).toBeVisible()
  await expect(cloud.getByRole('heading', { name: '导入兼容性提示' })).toBeVisible()
  await expect(cloud.getByRole('list', { name: '导入能力报告' })).toContainText(
    '原文件包含未映射图表对象，已按兼容模式完成导入。'
  )
  await expect(cloud.getByRole('checkbox')).toHaveCount(0)
  await expect(cloud.getByRole('button', { name: '打开云端文稿' })).toBeEnabled()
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
  await page.getByLabel('选择导入的 PPTX', { exact: true }).setInputFiles({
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
