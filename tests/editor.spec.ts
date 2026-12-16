import {
  unloadFixturePage,
  fixtureDataset,
  fixtureProtocolHeaders,
  fixtureRecoveryKey,
  protocolResponse,
} from './protocol-fixture'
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
import { navigate, expandConversation, expectGuestWorkbench, openDeckExports } from './navigation'
import { checkDesktopDialog } from './desktop-dialog'
import { createHash } from 'node:crypto'

test.afterEach(unloadFixturePage)

const editorRecoveryDatabase = fixtureRecoveryKey('aippt-editor-recovery')
const browserErrors = new WeakMap<Page, string[]>()

async function reloadEditor(page: Page) {
  // 刷新会重新加载工作室和 PPTist，等画布挂载后再核对已保存的对象。
  await page.reload()
  await expect(page.locator('.pptist-editor')).toBeVisible({ timeout: 20000 })
}

test('协议变化保存活动文字并阻断提交，刷新新数据集保留原草稿且不误投', async ({ page }, info) => {
  const f = await setup(page, false, true)
  const element = page.locator('.center-body .editable-element-text')
  await element.dblclick({ position: { x: 50, y: 20 } })
  await element.locator('.ProseMirror[contenteditable="true"]').fill('环境变化时必须保存的文字')
  fixtureProtocolHeaders['x-aippt-dataset'] = '00000000-0000-4000-8000-000000000098'
  try {
    await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
    const dialog = page.getByRole('dialog', { name: '页面版本或数据环境已变化' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('button', { name: '刷新页面' })).toBeEnabled()
    const draft = await page.evaluate(async (id) => {
      const module = await import('/src/modules/editor/editor-recovery.ts')
      return module.readEditorRecovery(id, id)
    }, f.workspace.deck.id)
    expect(JSON.stringify(draft)).toContain('环境变化时必须保存的文字')
    expect(f.operations).toHaveLength(0)
    for (const [width, height] of [
      [1440, 1000],
      [1920, 1000],
      [2560, 1000],
      [1440, 800],
    ]) {
      await page.setViewportSize({ width, height })
      await expect(dialog.getByRole('button', { name: '刷新页面' })).toBeFocused()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await page.screenshot({ path: info.outputPath(`protocol-${width}-${height}.png`) })
    }
    await dialog.getByRole('button', { name: '刷新页面' }).click()
    await expect(
      page.getByText(
        '此浏览器保留了其他版本或数据环境的草稿。原记录已保留，当前环境不会提交这些草稿。'
      )
    ).toBeVisible()
    await expect(page.locator('.pptist-editor')).toBeVisible({ timeout: 20000 })
    const current = await page.evaluate(async (id) => {
      const module = await import('/src/modules/editor/editor-recovery.ts')
      return module.readEditorRecovery(id, id)
    }, f.workspace.deck.id)
    expect(current).toBeNull()
    expect(f.operations).toHaveLength(0)
    const retained = await page.evaluate(async (databaseName) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(databaseName)
        open.onsuccess = () => resolve(open.result)
        open.onerror = () => reject(open.error)
      })
      try {
        return await new Promise<number>((resolve, reject) => {
          const count = db.transaction('drafts').objectStore('drafts').count()
          count.onsuccess = () => resolve(count.result)
          count.onerror = () => reject(count.error)
        })
      } finally {
        db.close()
      }
    }, editorRecoveryDatabase)
    expect(retained).toBe(1)
  } finally {
    fixtureProtocolHeaders['x-aippt-dataset'] = fixtureDataset
  }
})

test('协议变化遇到本地存储失败时禁止刷新，重试落盘后才显示刷新入口', async ({ page }) => {
  const f = await setup(page, false, true)
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put
    Object.assign(window, { failProtocolSave: true })
    IDBObjectStore.prototype.put = function (...args) {
      if (
        this.transaction.db.name.endsWith(':aippt-editor-recovery') &&
        (window as unknown as { failProtocolSave: boolean }).failProtocolSave
      )
        throw new DOMException('fixture quota failure', 'QuotaExceededError')
      return original.apply(this, args)
    }
  })
  const element = page.locator('.center-body .editable-element-text')
  await element.dblclick({ position: { x: 50, y: 20 } })
  await element.locator('.ProseMirror[contenteditable="true"]').fill('落盘失败也必须保留')
  await page.route('**/api/v1/me', (route) =>
    route.fulfill(
      protocolResponse({
        status: 409,
        headers: { 'x-aippt-protocol': 'incompatible' },
        json: { code: 'PROTOCOL_VERSION_MISMATCH', message: '页面已更新' },
      })
    )
  )
  await page.evaluate(async () => {
    const module = await import('/src/modules/shared/api.ts')
    await module.api.request('/me').catch(() => undefined)
  })
  const dialog = page.getByRole('dialog', { name: '页面版本或数据环境已变化' })
  await expect(dialog.getByText(/本地草稿保存失败/)).toBeVisible()
  await expect(dialog.getByRole('button', { name: '刷新页面' })).toHaveCount(0)
  expect(f.operations).toHaveLength(0)
  await page.evaluate(() => Object.assign(window, { failProtocolSave: false }))
  await dialog.getByRole('button', { name: '重试保存本地编辑' }).click()
  await expect(dialog.getByRole('button', { name: '刷新页面' })).toBeEnabled()
  const draft = await page.evaluate(async (id) => {
    const module = await import('/src/modules/editor/editor-recovery.ts')
    return module.readEditorRecovery(id, id)
  }, f.workspace.deck.id)
  expect(JSON.stringify(draft)).toContain('落盘失败也必须保留')
})

test('P05对象面板空状态、自动样式和方向键切换不改变正文，四档桌面可达', async ({ page }) => {
  const f = await setup(page, false, 'chart')
  const original = structuredClone(f.workspace.documentModel)
  await page.getByRole('tab', { name: '对象属性', exact: true }).click()
  const tools = page.locator('#editor-object-tools')
  await expect(tools.getByRole('heading', { name: '选择一个对象', exact: true })).toBeVisible()
  await expect(tools.locator('.tabs')).toHaveCount(0)
  await page
    .locator('.center-body .editable-element-chart .element-content')
    .click({ position: { x: 20, y: 20 } })
  await expect(tools.getByRole('heading', { name: '图表属性', exact: true })).toBeVisible()
  await expect(page.locator('.chart-style-panel')).toBeVisible()
  const style = tools.getByRole('button', { name: '样式', exact: true })
  const position = tools.getByRole('button', { name: '位置', exact: true })
  await style.focus()
  await page.keyboard.press('ArrowRight')
  await expect(position).toBeFocused()
  await expect(position).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('ArrowRight')
  await expect(style).toBeFocused()
  await page.keyboard.press('End')
  await expect(position).toBeFocused()
  await page.keyboard.press('Home')
  await expect(style).toBeFocused()
  await expect(tools.getByRole('button', { name: '动画', exact: true })).toBeDisabled()
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(style).toBeInViewport()
    await expect(
      page.locator('.chart-style-panel').getByRole('button', { name: '编辑数据', exact: true })
    ).toBeInViewport()
    expect(await tools.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
  }
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect(page.getByText('已保存', { exact: true }).first()).toBeVisible()
  expect(f.operations).toHaveLength(0)
  expect(f.workspace.documentModel).toEqual(original)
  expect(f.pageErrors).toEqual([])
})

test('P05对象面板多选保留可用位置页，回到单选恢复样式，锁定后自动退出样式', async ({ page }) => {
  const f = await setup(page, false, false, [], false, { layerFixture: true })
  const ids = f.workspace.documentModel.pages[0].elementOrder
  const shape = (id: string) => page.locator(`#editable-element-${id} .element-content`)
  await page.getByRole('tab', { name: '对象属性', exact: true }).click()
  await shape(ids[0]).click({ position: { x: 20, y: 20 } })
  const tools = page.locator('#editor-object-tools')
  await expect(page.locator('.shape-style-panel')).toBeVisible()
  await tools.getByRole('button', { name: '样式', exact: true }).focus()
  await shape(ids[1]).click({ modifiers: ['Shift'], position: { x: 20, y: 20 } })
  await expect(tools.getByRole('heading', { name: '已选中 2 个对象', exact: true })).toBeVisible()
  await expect(tools.getByRole('button', { name: '位置（多选）', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(tools.getByRole('button', { name: '样式（多选）', exact: true })).toHaveAttribute(
    'title',
    /分别选择对象/
  )
  await shape(ids[2]).click({ position: { x: 20, y: 20 } })
  await expect(page.locator('.shape-style-panel')).toBeVisible()
  await tools.getByRole('button', { name: '样式', exact: true }).focus()
  await shape(ids[0]).click({ modifiers: ['Control'], position: { x: 20, y: 20 } })
  await expect(tools.getByRole('heading', { name: '已选中 2 个对象', exact: true })).toBeVisible()
  await shape(ids[1]).click({ position: { x: 20, y: 20 } })
  const position = tools.getByRole('button', { name: '位置', exact: true })
  await position.click()
  await shape(ids[0]).click({ position: { x: 20, y: 20 } })
  await expect(position).toHaveAttribute('aria-pressed', 'true')
  await tools.getByRole('button', { name: '样式', exact: true }).click()
  // 在既有选区上模拟运行时保护变更，覆盖“页签 key 未变而 enabled 改变”的回归。
  await page.evaluate(async (id) => {
    const path = '/src/store/slides.ts'
    const element = (await import(path))
      .useSlidesStore()
      .currentSlide.elements.find((entry: { id: string }) => entry.id === id)
    element.lock = true
  }, ids[0])
  await expect(position).toHaveAttribute('aria-pressed', 'true')
  await expect(tools.getByRole('button', { name: '样式', exact: true })).toHaveAttribute(
    'title',
    /对象已锁定/
  )
  await expect(tools.locator('.content')).toHaveAttribute('inert', '')
  await expect(tools.getByText('所选对象已锁定，可在“排列”中选择“解锁对象”。')).toBeVisible()
  expect(f.operations).toHaveLength(0)
  expect(f.pageErrors).toEqual([])
})

for (const [name, type] of [
  ['柱状图', 'column'],
  ['条形图', 'bar'],
  ['折线图', 'line'],
  ['面积图', 'area'],
  ['饼图', 'pie'],
  ['环形图', 'doughnut'],
  ['散点图', 'scatter'],
  ['雷达图', 'radar'],
]) {
  test(`P05新建${name}可键盘插入、保存与刷新，完整数据及身份保持`, async ({ page }) => {
    // 完整回归会并发加载字体和编辑器资源，为两次初始化保留时间，正文断言仍逐项执行。
    test.setTimeout(60000)
    const f = await setup(page, false, 'chart')
    await page.getByRole('button', { name: '插入图表', exact: true }).press('Enter')
    const choice = page.locator('.chart-pool').getByRole('button', { name, exact: true })
    await expect(page.locator('.chart-pool button').first()).toBeFocused()
    await choice.press('Enter')
    await page.getByRole('button', { name: '保存正文', exact: true }).click()
    await expect(page.getByText('已保存', { exact: true }).first()).toBeVisible()
    const added = f.workspace.documentModel.pages[0].elements.at(-1)!
    expect(added.kind).toBe('chart')
    if (added.kind !== 'chart') throw new Error('图表未保存')
    expect(added.content.chartType).toBe(type)
    expect(added.content.series[0].points.length).toBe(5)
    expect(added.geometry.x + added.geometry.width).toBeLessThanOrEqual(
      f.workspace.documentModel.pageSize.width
    )
    const saved = structuredClone(added.content)
    await page.reload()
    const canvas = page.locator(`#editable-element-${added.elementId} svg`)
    await expect(canvas.first()).toBeVisible({ timeout: 15000 })
    await page
      .locator(`#editable-element-${added.elementId} .element-content`)
      .dblclick({ position: { x: 20, y: 20 } })
    const editor = page.locator('.chart-data-editor')
    await expect(editor.getByLabel('图表项目数')).toHaveValue('5')
    await expect(editor.locator('#cell-1-1')).toHaveValue('12')
    await editor.getByRole('button', { name: '取消', exact: true }).press('Enter')
    expect(f.workspace.documentModel.pages[0].elements.at(-1)).toMatchObject({ content: saved })
    expect(f.pageErrors).toEqual([])
  })
}

test('P05图表数据扩展、类型与完整配色保存复开，四档桌面弹层和属性可达', async ({ page }, info) => {
  test.setTimeout(90000)
  const f = await setup(page, false, 'chart')
  const original = f.workspace.documentModel.pages[0].elements[0]
  const chart = page.locator(`#editable-element-${original.elementId} .element-content`)
  await chart.dblclick({ position: { x: 20, y: 20 } })
  const editor = page.locator('.chart-data-editor')
  await expect(editor.locator('#cell-1-1')).toBeFocused()
  await editor.locator('#cell-1-1').evaluate((node) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', '12\t20\n18\t30\n24\t40')
    node.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
    )
  })
  await expect(editor.getByLabel('图表项目数')).toHaveValue('3')
  await expect(editor.getByLabel('图表数据列数')).toHaveValue('2')
  await expect(editor.locator('#cell-3-2')).toHaveValue('40')
  await editor.locator('#cell-1-1').press('Enter')
  await expect(editor.locator('#cell-2-1')).toBeFocused()
  await editor.getByRole('button', { name: '更换类型', exact: true }).press('Enter')
  await page.getByRole('button', { name: '饼图', exact: true }).press('Enter')
  await editor.getByRole('button', { name: '确认', exact: true }).press('Enter')
  await expect(editor.getByRole('alert')).toContainText('一个非负系列')
  await editor.getByRole('button', { name: '更换类型', exact: true }).click()
  await page.getByRole('button', { name: '折线图', exact: true }).press('Enter')
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    const dialog = page.getByRole('dialog', { name: '编辑图表数据', exact: true })
    const box = (await dialog.locator('.modal-content').boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(20)
    expect(box.y + box.height).toBeLessThanOrEqual(height - 20)
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    await expect(editor.getByRole('button', { name: '确认', exact: true })).toBeInViewport()
    await page.screenshot({ path: info.outputPath(`chart-data-${width}x${height}.png`) })
  }
  await editor.getByRole('button', { name: '确认', exact: true }).click()
  // 数据编辑确认须保留原图表选择，且不能把粘贴内容泄漏为新的画布文本。
  await expect(page.locator('.editable-element')).toHaveCount(1)
  await page.getByRole('tab', { name: '对象属性', exact: true }).click()
  await page
    .locator('#editor-object-tools')
    .getByRole('button', { name: '样式', exact: true })
    .click()
  const panel = page.locator('.chart-style-panel')
  await panel.getByRole('checkbox', { name: '堆叠样式', exact: true }).press('Space')
  await panel.getByRole('checkbox', { name: '使用平滑曲线', exact: true }).press('Space')
  await panel.getByRole('button', { name: '图表配色', exact: true }).press('Enter')
  await page.getByRole('button', { name: '图表预置配色1', exact: true }).press('Enter')
  for (const [name, hex] of [
    ['图表坐标与文字颜色', '#123456'],
    ['图表网格颜色', '#b0bfd0'],
  ]) {
    await panel.getByRole('button', { name, exact: true }).press('Enter')
    await page.getByRole('textbox', { name: '颜色十六进制值', exact: true }).fill(hex)
    await page.keyboard.press('Escape')
    // 弹层带退出动画，等真实关闭后再打开下一项，同时验证焦点返回原按钮。
    await expect(page.getByRole('textbox', { name: '颜色十六进制值', exact: true })).toHaveCount(0)
    await expect(panel.getByRole('button', { name, exact: true })).toBeFocused()
  }
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect(page.getByText('已保存', { exact: true }).first()).toBeVisible()
  const saved = f.workspace.documentModel.pages[0].elements[0]
  if (saved.kind !== 'chart' || !('categories' in saved.content)) throw new Error('分类图表丢失')
  expect(saved.content.categories).toHaveLength(3)
  expect(saved.content.series).toHaveLength(2)
  expect(saved.content.series[0].points[0].pointId).toBe('00000000-0000-4000-8000-000000000043')
  expect(saved.content.appearance).toMatchObject({
    stacked: true,
    smooth: true,
    textColor: { value: '#123456' },
    gridColor: { value: '#b0bfd0' },
  })
  expect(saved.content.appearance?.palette).toHaveLength(6)
  await page.reload()
  await chart.click({ position: { x: 20, y: 20 } })
  await page.getByRole('tab', { name: '对象属性', exact: true }).click()
  await page
    .locator('#editor-object-tools')
    .getByRole('button', { name: '样式', exact: true })
    .click()
  await expect(panel.getByRole('checkbox', { name: '使用平滑曲线', exact: true })).toBeChecked()
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await panel.getByRole('button', { name: '编辑数据', exact: true }).scrollIntoViewIfNeeded()
    expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`chart-properties-${width}x${height}.png`) })
  }
  expect(f.pageErrors).toEqual([])
})

test('P05图片属性保存裁剪、翻转、外观与替代文本，替换交接来源面板且保留画布', async ({
  page,
}, info) => {
  test.setTimeout(60000)
  const f = await setup(page, false, 'image', ['source.search'])
  await page.route(`**/api/v1/decks/${f.workspace.deck.id}/source-policy`, (route) =>
    route.fulfill(protocolResponse({ json: f.workspace.sourcePolicy }))
  )
  const original = structuredClone(f.workspace.documentModel.pages[0].elements[0])
  if (original.kind !== 'image') throw new Error('图片夹具无效')
  const image = page.locator(`#editable-element-${original.elementId} .element-content`)
  await image.click()
  await page.getByRole('tab', { name: '对象属性', exact: true }).click()
  await page
    .locator('#editor-object-tools')
    .getByRole('button', { name: '样式', exact: true })
    .click()
  const panel = page.locator('.image-style-panel')
  await panel.getByRole('button', { name: '水平翻转', exact: true }).press('Enter')
  await panel.getByRole('textbox', { name: '图片不透明度（%）', exact: true }).fill('75')
  await panel.getByRole('textbox', { name: '图片不透明度（%）', exact: true }).press('Enter')
  const outline = panel.getByRole('checkbox', { name: '启用边框', exact: true })
  await expect(outline).not.toBeChecked()
  await outline.focus()
  await expect(outline).toBeFocused()
  await outline.press('Space')
  await expect(outline).toBeChecked()
  await panel.getByRole('textbox', { name: '边框粗细', exact: true }).fill('3')
  await panel.getByRole('textbox', { name: '边框粗细', exact: true }).press('Enter')
  const shadow = panel.getByRole('checkbox', { name: '启用阴影', exact: true })
  await shadow.focus()
  await shadow.press('Space')
  await expect(shadow).toBeChecked()
  const alt = panel.getByRole('textbox', { name: '图片替代文本', exact: true })
  await alt.fill('图片中文替代说明')
  await panel.getByRole('button', { name: '裁剪比例', exact: true }).click()
  await page.getByRole('button', { name: '4:3', exact: true }).press('Enter')
  await expect(page.locator('.image-clip-handler')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.locator('.image-clip-handler')).toHaveCount(0)
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect(page.getByText('已保存', { exact: true }).first()).toBeVisible()
  const saved = f.workspace.documentModel.pages[0].elements[0]
  if (saved.kind !== 'image') throw new Error('图片身份丢失')
  expect(saved.content).toMatchObject({
    assetId: original.content.assetId,
    altText: '图片中文替代说明',
    attribution: original.content.attribution,
    crop: { top: 0.125, bottom: 0.125 },
  })
  expect(saved.geometry.flipX).toBe(true)
  expect(saved.style).toMatchObject({ opacity: 0.75, line: { width: 2.16 } })
  expect(saved.style.shadow?.color.alpha).toBeGreaterThan(0)
  await page.reload()
  await expect(page.locator(`#editable-element-${original.elementId} img`).first()).toHaveAttribute(
    'alt',
    '图片中文替代说明'
  )
  await image.click()
  await page.getByRole('tab', { name: '对象属性', exact: true }).click()
  await page
    .locator('#editor-object-tools')
    .getByRole('button', { name: '样式', exact: true })
    .click()
  await expect(alt).toHaveValue('图片中文替代说明')
  await expect(panel.getByRole('textbox', { name: '垂直阴影', exact: true })).toHaveValue('3')
  const operationCount = f.operations.length
  await panel.getByRole('button', { name: '裁剪图片', exact: true }).press('Enter')
  const cropRegion = page.getByRole('group', { name: /^图片裁剪区域/ })
  await expect(cropRegion).toBeFocused()
  const cropFrame = cropRegion.locator('.operate')
  const initialFrame = await cropFrame.getAttribute('style')
  await cropRegion.press('ArrowDown')
  await expect(cropFrame).not.toHaveAttribute('style', initialFrame!)
  await cropRegion.press('Shift+ArrowLeft')
  await cropRegion.press('Escape')
  await expect(cropRegion).toHaveCount(0)
  expect(f.operations.length).toBe(operationCount)
  await panel.getByRole('button', { name: '裁剪图片', exact: true }).press('Enter')
  await expect(cropRegion).toBeFocused()
  await cropRegion.press('Shift+ArrowLeft')
  await cropRegion.press('Enter')
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect(page.getByText('已保存', { exact: true }).first()).toBeVisible()
  const cropped = f.workspace.documentModel.pages[0].elements[0]
  if (cropped.kind !== 'image') throw new Error('图片身份丢失')
  expect(cropped.content.crop.right).toBeGreaterThan(saved.content.crop.right)
  expect(cropped.geometry.width).toBeLessThan(saved.geometry.width)
  expect(cropped.content.attribution).toEqual(original.content.attribution)
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await panel.getByRole('button', { name: '裁剪图片', exact: true }).scrollIntoViewIfNeeded()
    expect(await panel.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`image-properties-${width}x${height}.png`) })
    await panel.getByRole('button', { name: '替换图片', exact: true }).scrollIntoViewIfNeeded()
    await expect(panel.getByRole('button', { name: '替换图片', exact: true })).toBeInViewport()
  }
  await panel.getByRole('button', { name: '替换图片', exact: true }).click()
  await expect(page.getByRole('tab', { name: '资料与引用', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  await expect(
    page.getByRole('button', { name: /资料与配图来源|知识库与资料范围/ })
  ).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('textbox', { name: '配图关键词', exact: true })).toBeFocused()
  await expect(page.locator('.pptist-editor')).toBeVisible()
  expect(f.pageErrors).toEqual([])
})

test('P05绑定对象的连接线可保存外观，类型和方向入口保持绑定语义', async ({ page }) => {
  const f = await setup(page, false, false, [], false, { linkedConnectorFixture: true })
  const original = structuredClone(f.workspace.documentModel.pages[0].elements[1])
  if (original.kind !== 'connector') throw new Error('绑定连接线夹具无效')
  const path = page.locator(`#editable-element-${original.elementId} .line-path`).first()
  const point = await path.evaluate((element) => {
    const p = (element as SVGPathElement)
      .getPointAtLength(90)
      .matrixTransform((element as SVGPathElement).getScreenCTM()!)
    return { x: p.x, y: p.y }
  })
  await page.mouse.click(point.x, point.y)
  await page.getByRole('tab', { name: '对象属性', exact: true }).click()
  await page
    .locator('#editor-object-tools')
    .getByRole('button', { name: '样式', exact: true })
    .click()
  const panel = page.locator('.line-style-panel')
  await expect(
    panel.getByText('此连接线已绑定对象，可调整外观；路径与方向保持绑定。')
  ).toBeVisible()
  for (const button of await panel
    .getByRole('group', { name: '线条类型', exact: true })
    .getByRole('button')
    .all())
    await expect(button).toBeDisabled()
  await expect(panel.getByRole('button', { name: '交换方向', exact: true })).toBeDisabled()
  const width = panel.getByRole('textbox', { name: '线条宽度', exact: true })
  await width.fill('5')
  await width.press('Enter')
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect(page.getByText('已保存', { exact: true }).first()).toBeVisible()
  const confirmed = f.workspace.documentModel.pages[0].elements.find(
    (element) => element.elementId === original.elementId
  )!
  expect(confirmed.content).toEqual(original.content)
  expect(confirmed.geometry).toEqual(original.geometry)
  expect(confirmed.style.line?.width).toBeCloseTo(3.6)
  expect(f.pageErrors).toEqual([])
})

test('P05线条属性键盘操作、曲线换型、阴影及反向保存复开，四档面板可达', async ({ page }, info) => {
  test.setTimeout(60000)
  const f = await setup(page)
  await page.getByRole('button', { name: '插入线条', exact: true }).click()
  await page
    .getByRole('region', { name: '线条库', exact: true })
    .getByRole('button', { name: '箭头直线', exact: true })
    .click()
  const bounds = (await page.locator('.center-body .viewport-wrapper').boundingBox())!
  await page.mouse.move(bounds.x + bounds.width * 0.12, bounds.y + bounds.height * 0.15)
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width * 0.42, bounds.y + bounds.height * 0.42, {
    steps: 10,
  })
  await page.mouse.up()
  const openStyle = async () => {
    await page.getByRole('tab', { name: '对象属性', exact: true }).click()
    await page
      .locator('#editor-object-tools')
      .getByRole('button', { name: '样式', exact: true })
      .click()
  }
  await openStyle()
  const panel = page.locator('.line-style-panel')
  await panel.getByRole('button', { name: '切换为二次曲线', exact: true }).press('Enter')
  await expect(panel.getByRole('button', { name: '切换为二次曲线', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await panel.getByRole('button', { name: '切换为三次曲线', exact: true }).press('Space')
  await panel.getByRole('combobox', { name: '线条样式', exact: true }).click()
  await page.getByRole('option', { name: '虚线', exact: true }).click()
  await panel.getByRole('button', { name: '线条颜色', exact: true }).press('Enter')
  const color = page.getByRole('textbox', { name: '颜色十六进制值', exact: true })
  await expect(color).toBeFocused()
  await color.fill('0F766E')
  await color.press('Escape')
  await expect(panel.getByRole('button', { name: '线条颜色', exact: true })).toBeFocused()
  await panel.getByRole('textbox', { name: '线条宽度', exact: true }).fill('4')
  await panel.getByRole('textbox', { name: '线条宽度', exact: true }).press('Enter')
  await panel.getByRole('combobox', { name: '起点样式', exact: true }).click()
  await page.getByRole('option', { name: '圆点', exact: true }).click()
  const shadow = panel.getByRole('checkbox', { name: '启用阴影', exact: true })
  await shadow.focus()
  await shadow.press('Space')
  await expect(shadow).toBeChecked()
  await panel.getByRole('textbox', { name: '水平阴影', exact: true }).fill('3')
  await panel.getByRole('textbox', { name: '水平阴影', exact: true }).press('Enter')
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect(page.getByText('已保存', { exact: true }).first()).toBeVisible()
  const original = structuredClone(
    f.workspace.documentModel.pages[0].elements.find((element) => element.kind === 'connector')!
  )
  if (original.kind !== 'connector') throw new Error('线条未保存')
  expect(original.style).toMatchObject({
    line: { dash: 'dash', color: { value: '#0f766e' } },
    shadow: { offset: { x: 2.16 } },
  })
  expect(original.content).toMatchObject({ startMarker: 'oval', endMarker: 'triangle' })
  expect(original.content.path.commands[1].kind).toBe('cubic')
  await panel.getByRole('button', { name: '交换方向', exact: true }).click()
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect(page.getByText('已保存', { exact: true }).first()).toBeVisible()
  const reversed = structuredClone(
    f.workspace.documentModel.pages[0].elements.find(
      (element) => element.elementId === original.elementId
    )!
  )
  if (reversed.kind !== 'connector') throw new Error('反向后身份丢失')
  const before = original.content.path.commands[1],
    after = reversed.content.path.commands[1]
  if (before.kind !== 'cubic' || after.kind !== 'cubic') throw new Error('三次曲线类型丢失')
  expect(after.control1).toEqual(before.control2)
  expect(after.control2).toEqual(before.control1)
  expect(reversed.style).toEqual(original.style)
  await page.reload()
  const line = page.locator(`#editable-element-${original.elementId} .line-path`).first()
  await expect(line).toBeVisible()
  // 点击真实笔画上的点，避免曲线包围盒中心落在空白处，不能用强制点击代替可用性。
  const point = await line.evaluate((element) => {
    const path = element as SVGPathElement
    const p = path
      .getPointAtLength(path.getTotalLength() * 0.2)
      .matrixTransform(path.getScreenCTM()!)
    return { x: p.x, y: p.y }
  })
  await page.mouse.click(point.x, point.y)
  await openStyle()
  await expect(panel.getByRole('button', { name: '切换为三次曲线', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(panel.getByRole('textbox', { name: '线条宽度', exact: true })).toHaveValue('4')
  await expect(shadow).toBeChecked()
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await page.locator('.editor-side-content:has(#editor-object-tools)').evaluate((element) => {
      element.scrollTop = 0
    })
    await expect(
      panel.getByRole('button', { name: '切换为三次曲线', exact: true })
    ).toBeInViewport()
    expect(await panel.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`line-properties-${width}x${height}.png`) })
    await panel.getByRole('button', { name: '阴影颜色', exact: true }).scrollIntoViewIfNeeded()
    await expect(panel.getByRole('button', { name: '阴影颜色', exact: true })).toBeInViewport()
  }
  expect(f.pageErrors).toEqual([])
})

test('P05表格属性可达，单元格样式、整表主题和边框保存刷新，四档面板可滚动', async ({
  page,
}, info) => {
  test.setTimeout(60000)
  // Chrome 把布局循环作为窗口错误派发，Playwright 的 pageerror 事件可能收不到。
  const layoutErrors: string[] = []
  await page.exposeFunction('recordLayoutError', (message: string) => layoutErrors.push(message))
  await page.addInitScript(() => {
    window.addEventListener('error', (event) => {
      if (event.message?.startsWith('ResizeObserver')) {
        void (
          window as Window & { recordLayoutError: (text: string) => Promise<void> }
        ).recordLayoutError(event.message)
      }
    })
  })
  const f = await setup(page)
  await page.getByRole('button', { name: '插入表格', exact: true }).click()
  await page
    .getByRole('region', { name: '插入表格', exact: true })
    .getByRole('button', { name: '3 行 3 列', exact: true })
    .click()
  const save = async () => {
    await page.getByRole('button', { name: '保存正文', exact: true }).click()
    await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  }
  const table = () => {
    const element = f.workspace.documentModel.pages[0].elements.find(
      (item) => item.kind === 'table'
    )!
    if (element.kind !== 'table') throw new Error('表格未保存')
    return element
  }
  await save()
  const original = structuredClone(table())
  await page.reload()
  await page.locator('.center-body .table-mask').dblclick()
  await page.locator('.center-body [data-cell-index="1_1"]').click({ position: { x: 8, y: 8 } })
  await page.getByRole('tab', { name: '对象属性', exact: true }).click()
  await page
    .locator('#editor-object-tools')
    .getByRole('button', { name: '样式', exact: true })
    .click()
  const panel = page.locator('.table-style-panel')
  await expect(panel).toContainText('已选 1 个单元格')
  await panel.getByRole('button', { name: '表格加粗', exact: true }).press('Enter')
  await panel.getByRole('button', { name: '表格水平居中', exact: true }).click()
  await panel.getByRole('button', { name: '表格垂直居中', exact: true }).click()
  await panel.getByRole('combobox', { name: '表格字号', exact: true }).click()
  await page.getByRole('option', { name: '24px', exact: true }).click()
  await panel.getByRole('button', { name: '单元格填充', exact: true }).press('Enter')
  const color = page.getByRole('textbox', { name: '颜色十六进制值', exact: true })
  await expect(color).toBeFocused()
  await color.fill('AABBCC')
  await color.press('Escape')
  await expect(panel.getByRole('button', { name: '单元格填充', exact: true })).toBeFocused()
  await panel.getByRole('combobox', { name: '边框样式', exact: true }).click()
  await page.getByRole('option', { name: '虚线', exact: true }).click()
  await panel.getByRole('textbox', { name: '边框粗细', exact: true }).fill('3')
  await panel.getByRole('textbox', { name: '边框粗细', exact: true }).press('Enter')
  await save()
  const selected = table().content.cells[4]
  expect(selected.cellId).toBe(original.content.cells[4].cellId)
  expect(selected.style).toMatchObject({
    fill: { color: { value: '#aabbcc' } },
    verticalAlign: 'middle',
  })
  expect(selected.text.paragraphs[0]).toMatchObject({
    paragraphStyle: { alignment: 'center' },
    runs: [{ runStyle: { bold: true } }],
  })
  expect(table().content.cells[3]).toEqual(original.content.cells[3])
  expect(table().style.line).toMatchObject({ dash: 'dash' })
  await page.reload()
  await page.locator('.center-body .table-mask').click()
  await page.getByRole('tab', { name: '对象属性', exact: true }).click()
  await page
    .locator('#editor-object-tools')
    .getByRole('button', { name: '样式', exact: true })
    .click()
  await panel.getByRole('button', { name: '表格主题颜色', exact: true }).click()
  await color.fill('BB2255')
  await color.press('Escape')
  await panel.getByRole('checkbox', { name: '汇总行', exact: true }).focus()
  await page.keyboard.press('Space')
  await expect(panel.getByRole('checkbox', { name: '汇总行', exact: true })).toBeChecked()
  await panel.getByRole('button', { name: '应用主题到整表', exact: true }).click()
  await save()
  expect(table().content.cells[0].style.fill).toMatchObject({ color: { value: '#bb2255' } })
  expect(table().content.cells[8].style.fill).toMatchObject({ color: { value: '#bb2255' } })
  const themed = structuredClone(table())
  const savedOperations = f.operations.length
  await page.reload()
  await page.locator('.center-body .table-mask').dblclick()
  await page.locator('.center-body [data-cell-index="1_1"]').click({ position: { x: 8, y: 8 } })
  await page.getByRole('tab', { name: '对象属性', exact: true }).click()
  await page
    .locator('#editor-object-tools')
    .getByRole('button', { name: '样式', exact: true })
    .click()
  await expect(panel.getByRole('button', { name: '表格加粗', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(panel.getByRole('combobox', { name: '表格字号', exact: true })).toContainText('24px')
  expect(table()).toEqual(themed)
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await panel
      .getByRole('button', { name: '应用主题到整表', exact: true })
      .scrollIntoViewIfNeeded()
    await expect(
      panel.getByRole('button', { name: '应用主题到整表', exact: true })
    ).toBeInViewport()
    expect(await panel.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    expect(
      await page
        .locator('.editor-workspace')
        .evaluate((element) => element.scrollWidth <= element.clientWidth)
    ).toBe(true)
    await page.screenshot({ path: info.outputPath(`table-properties-${width}x${height}.png`) })
  }
  // 此夹具不提供服务端历史；验证刷新和四档布局测量没有追加正文，历史交接另走真实后端。
  expect(f.operations.length).toBe(savedOperations)
  expect(layoutErrors).toEqual([])
  expect(f.pageErrors).toEqual([])
})

test('P05新增表格键盘选择、正文保存与刷新，四档桌面尺寸面板', async ({ page }, info) => {
  test.setTimeout(60000)
  const f = await setup(page)
  const trigger = page.getByRole('button', { name: '插入表格', exact: true })
  await trigger.press('Enter')
  const panel = page.getByRole('region', { name: '插入表格', exact: true })
  await expect(panel.getByRole('button', { name: '1 行 1 列', exact: true })).toBeFocused()
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(panel).toBeInViewport()
    const box = (await panel.boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    expect(box.y + box.height).toBeLessThanOrEqual(height)
    expect(await panel.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    await expect(panel.getByRole('button', { name: '10 行 10 列', exact: true })).toBeInViewport()
    await page.screenshot({ path: info.outputPath(`table-picker-${width}x${height}.png`) })
  }
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.press('Enter')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(panel.getByRole('button', { name: '3 行 3 列', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.center-body.canvas')).toBeFocused()
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect.poll(() => f.operations.length).toBe(1)
  await expect(page.getByText('已保存', { exact: true }).first()).toBeVisible()
  const table = structuredClone(
    f.workspace.documentModel.pages[0].elements.find((element) => element.kind === 'table')!
  )
  if (table.kind !== 'table') throw new Error('新增表格未保存')
  expect(table.content.cells).toHaveLength(9)
  await page.reload()
  await expect(page.locator(`#editable-element-${table.elementId} table`)).toBeVisible()
  const tableView = page.locator(`#editable-element-${table.elementId}`)
  await tableView.locator('.table-mask').dblclick()
  await tableView.locator('[data-cell-index="0_0"]').click({ position: { x: 8, y: 8 } })
  const cellEditor = tableView.locator('[contenteditable="true"]')
  await cellEditor.fill('产品规划')
  await cellEditor.press('Shift+F10')
  const menu = page.getByRole('menu', { name: '操作菜单', exact: true })
  await expect(menu.getByRole('menuitem', { name: '插入列', exact: false }).first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(cellEditor).toBeFocused()
  await cellEditor.press('Shift+F10')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('menuitem', { name: '到上方', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect.poll(() => f.operations.length).toBe(2)
  await expect(page.getByText('已保存', { exact: true }).first()).toBeVisible()
  const updated = f.workspace.documentModel.pages[0].elements.find(
    (element) => element.elementId === table.elementId
  )!
  if (updated.kind !== 'table') throw new Error('表格身份丢失')
  expect(updated.content.rows).toHaveLength(4)
  expect(
    updated.content.cells.find((cell) => cell.cellId === table.content.cells[0].cellId)?.value
  ).toEqual({ kind: 'text', value: '产品规划' })
  await trigger.click()
  await panel.getByRole('button', { name: '自定义尺寸', exact: true }).click()
  await expect(panel.getByRole('spinbutton', { name: '表格行数' })).toBeFocused()
  await panel.getByRole('spinbutton', { name: '表格行数' }).fill('1.5')
  await panel.getByRole('button', { name: '插入表格', exact: true }).click()
  await expect(panel).toBeVisible()
  expect(f.operations.length).toBe(2)
  await panel.getByRole('spinbutton', { name: '表格行数' }).fill('2')
  await panel.getByRole('spinbutton', { name: '表格列数' }).fill('4')
  await page.screenshot({ path: info.outputPath('table-custom-1440x800.png') })
  await panel.getByRole('button', { name: '插入表格', exact: true }).click()
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect.poll(() => f.operations.length).toBe(3)
  await expect(page.getByText('已保存', { exact: true }).first()).toBeVisible()
  await page.reload()
  await expect(page.locator('.center-body .editable-element-table table')).toHaveCount(2)
  await page.screenshot({ path: info.outputPath('saved-tables-1440x800.png') })
  expect(f.pageErrors).toEqual([])
})

test('P05线条库键盘选择与曲线控制点保存复开，四档桌面弹层无溢出', async ({ page }, info) => {
  test.setTimeout(60000)
  const f = await setup(page)
  const trigger = page.getByRole('button', { name: '插入线条', exact: true })
  await trigger.press('Enter')
  const pool = page.getByRole('region', { name: '线条库', exact: true })
  await expect(pool.getByRole('button', { name: '直线', exact: true })).toBeFocused()
  await expect(pool.getByRole('button')).toHaveCount(9)
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(pool).toBeInViewport()
    const bounds = (await pool.boundingBox())!
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(height)
    expect(await pool.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`line-pool-${width}x${height}.png`) })
  }
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.press('Enter')
  await expect(pool.getByRole('button', { name: '直线', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(pool.getByRole('button', { name: '箭头直线', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.center-body.canvas')).toBeFocused()
  const draw = async (offset: number) => {
    const bounds = (await page.locator('.center-body .viewport-wrapper').boundingBox())!
    await page.mouse.move(bounds.x + bounds.width * 0.1, bounds.y + bounds.height * offset)
    await page.mouse.down()
    await page.mouse.move(
      bounds.x + bounds.width * 0.35,
      bounds.y + bounds.height * (offset + 0.2),
      { steps: 10 }
    )
    await page.mouse.up()
  }
  await draw(0.15)
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect.poll(() => f.operations.length).toBe(1)
  await expect(page.getByText('已保存', { exact: true }).first()).toBeVisible()
  const created = structuredClone(
    f.workspace.documentModel.pages[0].elements.find(
      (element) => element.elementId !== draftIds.shape
    )!
  )
  expect(created).toMatchObject({ kind: 'connector', content: { endMarker: 'triangle' } })
  await reloadEditor(page)
  await expect(
    page.locator(`#editable-element-${created.elementId} .line-path`).first()
  ).toBeVisible()
  await trigger.click()
  await pool.getByRole('button', { name: '二次曲线箭头', exact: true }).click()
  await draw(0.55)
  const handle = page.locator('.line-element-operate .operate-resize-handler').nth(2)
  const handleBounds = (await handle.boundingBox())!
  await page.mouse.move(
    handleBounds.x + handleBounds.width / 2,
    handleBounds.y + handleBounds.height / 2
  )
  await page.mouse.down()
  await page.mouse.move(handleBounds.x + 45, handleBounds.y - 45, { steps: 10 })
  await page.mouse.up()
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect.poll(() => f.operations.length).toBe(2)
  await expect(page.getByText('已保存', { exact: true }).first()).toBeVisible()
  const curve = structuredClone(
    f.workspace.documentModel.pages[0].elements.find(
      (element) => ![draftIds.shape, created.elementId].includes(element.elementId)
    )!
  )
  if (curve.kind !== 'connector') throw new Error('曲线未保存')
  expect(curve.content.path.commands[1].kind).toBe('quadratic')
  const segment = curve.content.path.commands[1]
  if (segment.kind !== 'quadratic') throw new Error('曲线控制点类型错误')
  expect(segment.control.x).not.toBeCloseTo(segment.point.x / 2, 3)
  await reloadEditor(page)
  await expect(
    page.locator(`#editable-element-${curve.elementId} .line-path`).first()
  ).toBeVisible()
  expect(f.pageErrors).toEqual([])
})

test('P05路径绘制各类曲线保存复开，模态键盘焦点和短窗口布局', async ({ page }, info) => {
  test.setTimeout(60000)
  const f = await setup(page)
  const more = page.getByRole('button', { name: '更多形状工具', exact: true })
  await more.click()
  await page.getByRole('button', { name: '路径绘制', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '路径绘制', exact: true })
  await expect(dialog).toBeFocused()
  await expect(dialog.getByRole('button', { name: '插入形状', exact: true })).toBeDisabled()
  await page.keyboard.press('Shift+Tab')
  await expect(dialog.getByRole('button', { name: '取消', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.locator('input').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(more).toBeFocused()
  await more.click()
  await page.getByRole('button', { name: '路径绘制', exact: true }).click()
  const grid = dialog.locator('.svg-grid')
  const add = async (x: number, y: number) => {
    // 等待原生弹层进入动画结束后再计算坐标，避免用缩放中的临时尺寸落点。
    await grid.hover()
    const bounds = (await grid.boundingBox())!
    await grid.dblclick({ position: { x: bounds.width * x, y: bounds.height * y } })
  }
  await add(0.3, 0.3)
  await dialog.getByRole('button', { name: '曲线Q', exact: true }).click()
  await add(0.5, 0.45)
  await dialog.getByRole('button', { name: '曲线C', exact: true }).click()
  await add(0.7, 0.6)
  await dialog.getByRole('button', { name: '圆弧', exact: true }).click()
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    const bounds = (await dialog.locator('.modal-content').boundingBox())!
    expect(bounds.y).toBeGreaterThanOrEqual(0)
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(height)
    await expect(dialog.getByRole('button', { name: '插入形状', exact: true })).toBeInViewport()
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true
    )
    await page.screenshot({ path: info.outputPath(`path-editor-${width}x${height}.png`) })
  }
  await dialog.getByRole('button', { name: '插入形状', exact: true }).click()
  await expect(page.locator('.center-body.canvas')).toBeFocused()
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect.poll(() => f.operations.length).toBe(1)
  const created = structuredClone(
    f.workspace.documentModel.pages[0].elements.find(
      (element) => element.elementId !== draftIds.shape
    )!
  )
  if (created.kind !== 'shape' || created.content.geometrySource.kind !== 'path')
    throw new Error('路径未保存')
  expect(created.content.geometrySource.commands.map((command) => command.kind)).toEqual([
    'move',
    'quadratic',
    'cubic',
    'arc',
  ])
  await reloadEditor(page)
  // 刷新后使用稳定身份查找实际SVG；创建过程中的原生短ID只在当前画布使用。
  await expect(
    page
      .locator(`#editable-element-${created.elementId} .editable-element-shape svg g > path`)
      .first()
  ).toHaveAttribute('fill', 'transparent')
  await expect(
    page.locator(`#editable-element-${created.elementId} .editable-element-shape`)
  ).toBeVisible()
  expect(
    f.workspace.documentModel.pages[0].elements.find(
      (element) => element.elementId === created.elementId
    )
  ).toEqual(created)
  expect(f.pageErrors).toEqual([])
})

test('P05自由绘制空笔迹与重复点可取消，水平笔迹完成保存及刷新', async ({ page }) => {
  const f = await setup(page)
  const start = async () => {
    await page.getByRole('button', { name: '更多形状工具', exact: true }).click()
    await page.getByRole('button', { name: '自由绘制', exact: true }).press('Enter')
    await expect(page.locator('.center-body.canvas')).toBeFocused()
    await expect(page.locator('.shape-create-canvas')).toBeVisible()
  }
  await start()
  await page.keyboard.press('Enter')
  await expect(page.locator('.shape-create-canvas')).toBeVisible()
  const canvas = page.locator('.shape-create-canvas')
  await canvas.click({ position: { x: 160, y: 140 } })
  await canvas.click({ position: { x: 160, y: 140 } })
  await page.keyboard.press('Enter')
  await expect(canvas).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(canvas).toBeHidden()
  expect(f.workspace.documentModel.pages[0].elements).toHaveLength(1)
  expect(f.operations).toHaveLength(0)
  await start()
  await canvas.click({ position: { x: 160, y: 140 } })
  await canvas.click({ position: { x: 300, y: 140 } })
  await page.keyboard.press('Enter')
  await expect(canvas).toBeHidden()
  await expect(page.locator('.center-body.canvas')).toBeFocused()
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect.poll(() => f.operations.length).toBe(1)
  const created = structuredClone(
    f.workspace.documentModel.pages[0].elements.find(
      (element) => element.elementId !== draftIds.shape
    )!
  )
  if (created.kind !== 'shape' || created.content.geometrySource.kind !== 'path')
    throw new Error('笔迹未保存')
  expect(created.geometry.width).toBeGreaterThan(0)
  expect(created.geometry.height).toBeGreaterThan(0)
  expect(created.content.geometrySource.commands.map((command) => command.kind)).toEqual([
    'move',
    'line',
  ])
  await page.reload()
  await expect(
    page.locator(`#editable-element-${created.elementId} .editable-element-shape`)
  ).toBeVisible()
  expect(f.pageErrors).toEqual([])
})

test('P05组合按钮与快捷键保存复开，成员层级和几何保持，排列区适配桌面', async ({ page }, info) => {
  test.setTimeout(60000)
  const f = await setup(page, false, false, [], false, { layerFixture: true })
  const original = structuredClone(f.workspace.documentModel.pages[0])
  await page.locator('.center-body.canvas').focus()
  await page.keyboard.press('Control+a')
  await page.getByRole('button', { name: '排列', exact: true }).click()
  const controls = page.getByRole('group', { name: '对象排列操作', exact: true })
  await controls.getByRole('button', { name: '组合', exact: true }).press('Enter')
  await expect(page.locator('.center-body.canvas')).toBeFocused()
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect.poll(() => f.operations.length).toBe(1)
  expect(f.operations[0].changes.map((change) => change.kind)).toEqual(['groupElements'])
  const group = f.workspace.documentModel.pages[0].elements[0]
  expect(group.kind).toBe('group')
  if (group.kind !== 'group') throw new Error('未保存组合')
  expect(group.content.childOrder).toEqual(original.elementOrder)
  expect(group.content.children.map((element) => element.geometry)).toEqual(
    original.elements.map((element) => element.geometry)
  )
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    expect(
      await page
        .locator('.editor-ribbon')
        .evaluate((element) => element.scrollWidth <= element.clientWidth)
    ).toBe(true)
    await page.screenshot({ path: info.outputPath(`groups-${width}x${height}.png`) })
  }
  await reloadEditor(page)
  await page
    .locator(`#editable-element-${original.elementOrder[0]} .editable-element-shape`)
    .click({ position: { x: 30, y: 25 } })
  await page.locator('.center-body.canvas').focus()
  await page.keyboard.press('Control+Shift+g')
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect.poll(() => f.operations.length).toBe(2)
  expect(f.operations[1].changes.map((change) => change.kind)).toEqual(['ungroupElement'])
  expect(f.workspace.documentModel.pages[0].elementOrder).toEqual(original.elementOrder)
  expect(
    f.workspace.documentModel.pages[0].elements.every((element) => element.parentId === null)
  ).toBe(true)
  expect(f.pageErrors).toEqual([])
})

test('P05组合保存丢响应沿原请求恢复，稳定组合身份只应用一次', async ({ page }) => {
  const f = await setup(page, true, false, [], false, { layerFixture: true })
  await page.locator('.center-body.canvas').focus()
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+g')
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect(page.getByRole('button', { name: '核对并继续保存', exact: true })).toBeEnabled()
  await expect.poll(() => f.operations.length).toBe(1)
  const command = structuredClone(f.operations[0])
  expect(command.changes[0].kind).toBe('groupElements')
  await page.getByRole('button', { name: '核对并继续保存', exact: true }).click()
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  expect(f.operations).toEqual([command])
  expect(f.workspace.documentModel.contentRevision).toBe(command.basis.contentRevision + 1)
  expect(f.workspace.documentModel.pages[0].elements.length).toBe(1)
  expect(f.pageErrors).toEqual([])
})

test('P05形状库键盘选择、圆角调节、保存复开及桌面弹层布局', async ({ page }, info) => {
  const f = await setup(page)
  const trigger = page.getByRole('button', { name: '插入形状', exact: true })
  await trigger.press('Enter')
  const pool = page.getByRole('region', { name: '形状库', exact: true })
  await expect(pool.getByRole('button', { name: '矩形', exact: true })).toBeFocused()
  await expect(pool.getByRole('button')).toHaveCount(150)
  await page.keyboard.press('ArrowRight')
  await expect(pool.getByRole('button', { name: '圆角矩形', exact: true })).toBeFocused()
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(pool).toBeInViewport()
    const bounds = (await pool.boundingBox())!
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(height)
    expect(await pool.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`shape-pool-${width}x${height}.png`) })
  }
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(pool).toBeHidden()
  await trigger.press('Space')
  await expect(pool.getByRole('button', { name: '矩形', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.locator('.center-body.canvas')).toBeFocused()
  const viewport = (await page.locator('.center-body .viewport').boundingBox())!
  await page.mouse.move(viewport.x + 45, viewport.y + 50)
  await page.mouse.down()
  await page.mouse.move(viewport.x + 235, viewport.y + 150, { steps: 8 })
  await page.mouse.up()
  await expect(page.locator('.operate-keypoint-handler')).toHaveCount(1)
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect.poll(() => f.workspace.documentModel.pages[0].elements.length).toBe(2)
  const created = f.workspace.documentModel.pages[0].elements.find(
    (element) => element.elementId !== draftIds.shape
  )!
  expect(created).toMatchObject({
    kind: 'shape',
    content: {
      geometrySource: {
        kind: 'path',
        preset: { name: 'roundRect', adjustments: [{ name: 'adj0', value: 0.125 }] },
      },
    },
  })
  const handle = (await page.locator('.operate-keypoint-handler').boundingBox())!
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await page.mouse.down()
  await page.mouse.move(handle.x + 24, handle.y + handle.height / 2, { steps: 5 })
  await page.mouse.up()
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect.poll(() => f.operations.length).toBe(2)
  const saved = structuredClone(
    f.workspace.documentModel.pages[0].elements.find(
      (element) => element.elementId === created.elementId
    )!
  )
  expect(
    saved.kind === 'shape' &&
      saved.content.geometrySource.kind === 'path' &&
      saved.content.geometrySource.preset?.adjustments[0].value
  ).not.toBe(0.125)
  await reloadEditor(page)
  await page
    .locator(`#editable-element-${created.elementId} .editable-element-shape`)
    .click({ position: { x: 40, y: 25 } })
  await expect(page.locator('.operate-keypoint-handler')).toHaveCount(1)
  expect(
    f.workspace.documentModel.pages[0].elements.find(
      (element) => element.elementId === created.elementId
    )
  ).toEqual(saved)
  expect(f.pageErrors).toEqual([])
})

test('P05形状创建丢响应后沿原请求恢复并保持稳定身份', async ({ page }) => {
  const f = await setup(page, true)
  await page.getByRole('button', { name: '插入形状', exact: true }).click()
  await page
    .getByRole('region', { name: '形状库' })
    .getByRole('button', { name: '右箭头', exact: true })
    .click()
  const viewport = (await page.locator('.center-body .viewport').boundingBox())!
  await page.mouse.move(viewport.x + 50, viewport.y + 50)
  await page.mouse.down()
  await page.mouse.move(viewport.x + 250, viewport.y + 155, { steps: 8 })
  await page.mouse.up()
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  const request = structuredClone(f.operations[0])
  await page.getByRole('button', { name: '核对并继续保存', exact: true }).click()
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  expect(f.operations).toEqual([request])
  expect(f.workspace.documentModel.pages[0].elements).toHaveLength(2)
  expect(f.receiptReads()).toBeGreaterThan(0)
  await reloadEditor(page)
  expect(f.workspace.documentModel.pages[0].elements).toHaveLength(2)
  expect(f.operations).toEqual([request])
  expect(f.pageErrors).toEqual([])
})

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
      route.fulfill(protocolResponse({ json: list }))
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
      route.fulfill(protocolResponse({ json: list }))
    )
  await navigate(page, '我的演示文稿')
  await openDeckExports(page)
  await page.getByRole('button', { name: '前往保存历史版本', exact: true }).click()
  await expect(page.getByRole('button', { name: '保存历史版本', exact: true })).toBeFocused()
  expect(f.operations).toHaveLength(0)
})
test('P05自动云端保存保留文字焦点，失败停止重发并沿原回执恢复', async ({ page }, info) => {
  const f = await setup(page, true, true)
  await page.locator('.center-body .editable-element-text').dblclick({ position: { x: 50, y: 20 } })
  const text = page.locator('.center-body .ProseMirror[contenteditable="true"]')
  await text.fill('自动保存最后输入')
  await expect(page.getByText('保存失败 · 本地草稿已保留').first()).toBeVisible({ timeout: 10000 })
  await expect(text).toBeFocused()
  expect(f.operations).toHaveLength(1)
  await text.fill('网络恢复后继续编辑')
  await page.waitForTimeout(3600)
  expect(f.operations).toHaveLength(1)
  await page.getByRole('button', { name: '核对并继续保存', exact: true }).click()
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  expect(f.operations).toHaveLength(2)
  expect(f.receiptReads()).toBeGreaterThan(0)
  await text.fill('恢复后自动保存')
  await expect.poll(() => f.operations.length, { timeout: 10000 }).toBe(3)
  await expect(page.getByText('已保存', { exact: true }).first()).toBeVisible()
  await expect(text).toBeFocused()
  expect(f.workspace.documentModel.pages[0].elements[0]).toMatchObject({
    content: { paragraphs: [{ runs: [{ kind: 'text', text: '恢复后自动保存' }] }] },
  })
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.screenshot({ path: info.outputPath(`autosaved-${width}.png`) })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.setViewportSize({ width: 1440, height: 800 })
  await page.screenshot({ path: info.outputPath('autosaved-1440x800.png') })
})

test('P05持续输入10秒内提交已落盘内容，保存中画布可继续编辑', async ({ page }) => {
  const f = await setup(page, false, true)
  await page.locator('.center-body .editable-element-text').dblclick({ position: { x: 50, y: 20 } })
  const text = page.locator('.center-body .ProseMirror[contenteditable="true"]')
  for (let index = 0; index < 12; index++) {
    await text.fill(`连续输入${index}`)
    await page.waitForTimeout(900)
  }
  expect(f.operations.length).toBeGreaterThan(0)
  await expect(text).toBeFocused()
  await expect(page.locator('.cloud-pptist')).not.toHaveAttribute('inert', '')
  await expect
    .poll(
      () => {
        const element = f.workspace.documentModel.pages[0].elements[0]
        return element.kind === 'text' && element.content.paragraphs[0].runs[0]
      },
      { timeout: 10000 }
    )
    .toMatchObject({ kind: 'text', text: '连续输入11' })
})

test('P05对象排列按钮保存，丢响应后同一原请求恢复', async ({ page }) => {
  const f = await setup(page, true, false, [], false, { layerFixture: true })
  const original = [...f.workspace.documentModel.pages[0].elementOrder]
  await page
    .locator(`.center-body #editable-element-${original[0]} .editable-element-shape`)
    .click({ position: { x: 20, y: 20 } })
  await page.getByRole('button', { name: '排列', exact: true }).click()
  const arrangePanel = page.getByRole('group', { name: '对象排列操作', exact: true })
  await expect(arrangePanel.getByRole('button', { name: '下移一层', exact: true })).toBeDisabled()
  await arrangePanel.getByRole('button', { name: '置于顶层', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  const request = structuredClone(f.operations[0])
  await page.getByRole('button', { name: '核对并继续保存', exact: true }).click()
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  expect(f.operations).toEqual([request])
  expect(f.workspace.documentModel.pages[0].elementOrder).toEqual([
    original[1],
    original[2],
    original[0],
  ])
  for (const [name, order] of [
    ['下移一层', [original[1], original[0], original[2]]],
    ['置于底层', original],
    ['上移一层', [original[1], original[0], original[2]]],
  ] as const) {
    await page.getByRole('button', { name: '排列', exact: true }).click()
    await arrangePanel.getByRole('button', { name, exact: true }).click()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '保存正文', exact: true }).click()
    await expect.poll(() => f.workspace.documentModel.pages[0].elementOrder).toEqual(order)
  }
  expect(
    f.operations.every((command) =>
      command.changes.every((change) => change.kind === 'reorderElements')
    )
  ).toBe(true)
})

test('P05排列快捷键以画布为目标，保存及刷新保留原对象身份', async ({ page }) => {
  test.setTimeout(60000)
  const f = await setup(page, false, false, [], false, { layerFixture: true })
  const original = [...f.workspace.documentModel.pages[0].elementOrder]
  await page
    .locator(`.center-body #editable-element-${original[0]} .editable-element-shape`)
    .click({ position: { x: 20, y: 20 } })
  for (const [shortcut, order] of [
    ['Alt+f', [original[1], original[2], original[0]]],
    ['Alt+b', original],
  ] as const) {
    await page.locator('.center-body.canvas').focus()
    await expect(page.locator('.center-body.canvas')).toBeFocused()
    await page.keyboard.press(shortcut)
    await page.getByRole('button', { name: '保存正文', exact: true }).click()
    await expect.poll(() => f.workspace.documentModel.pages[0].elementOrder).toEqual(order)
  }
  expect(
    f.operations.every((command) =>
      command.changes.every((change) => change.kind === 'reorderElements')
    )
  ).toBe(true)
  await reloadEditor(page)
  expect(
    await page.evaluate(async () => {
      const path = '/src/store/slides.ts'
      return (await import(path))
        .useSlidesStore()
        .currentSlide.elements.map((element: { id: string }) => element.id)
    })
  ).toEqual(original)
})

test('P05普通锁定键盘解锁、品牌规则和撤权入口，三档桌面及短窗不溢出', async ({ page }, info) => {
  test.setTimeout(60000)
  const f = await setup(page, false, false, [], false, { brandFixture: true })
  const ids = [...f.workspace.documentModel.pages[0].elementOrder]
  await page
    .locator(`.center-body #editable-element-${ids[1]} .editable-element-shape`)
    .click({ position: { x: 20, y: 20 } })
  await page.locator('.center-body.canvas').focus()
  await expect(page.locator('.center-body.canvas')).toBeFocused()
  await page.keyboard.press('ControlOrMeta+l')
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect
    .poll(() => f.workspace.documentModel.pages[0].elements[1].protection.structure)
    .toBe(true)
  expect(f.operations[0].changes.map((change) => change.kind)).toEqual([
    'setProtection',
    'setProtection',
    'setProtection',
    'setProtection',
  ])
  await reloadEditor(page)
  const unlock = page.getByRole('button', { name: '解锁对象', exact: true })
  for (const [width, height] of [
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
    [1440, 800],
  ]) {
    await page.setViewportSize({ width, height })
    await unlock.click()
    await expect(unlock).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('menuitem', { name: /形状 1.*品牌保护/ })).toHaveAttribute(
      'aria-disabled',
      'true'
    )
    await expect(page.getByRole('menuitem', { name: '形状 2', exact: true })).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`locked-${width}x${height}.png`),
      animations: 'disabled',
    })
    await page.keyboard.press('Escape')
    await expect(unlock).toBeFocused()
    await expect(page.getByRole('menu')).toHaveCount(0)
  }
  await unlock.press('Enter')
  const ordinary = page.getByRole('menuitem', { name: '形状 2', exact: true })
  await ordinary.focus()
  await ordinary.press('Enter')
  await page.getByRole('button', { name: '保存正文', exact: true }).click()
  await expect
    .poll(() => f.workspace.documentModel.pages[0].elements[1].protection.structure)
    .toBe(false)
  expect(f.workspace.documentModel.pages[0].elements[0].protection.brandPolicyRef).toBe(
    '00000000-0000-4000-8000-000000000099'
  )
  await page.evaluate(async () => {
    const path = '/src/modules/identity/session.ts'
    const session = (await import(path)).useSession()
    session.me!.personalActions = session.me!.personalActions.filter(
      (action: string) => action !== 'deck.edit'
    )
  })
  await expect(page.locator('.editor-ribbon')).toHaveAttribute('inert', '')
  expect(f.operations).toHaveLength(2)
})

test('P05撤销后立即编辑使用重新显示的对象修订，不提前放开旧画布', async ({ page }) => {
  const f = await setup(page, false, false, [], false, { layerFixture: true })
  const sourceId = '00000000-0000-4000-8000-000000000098'
  f.workspace.operationHistory = { undo: sourceId, redo: null }
  let historyCommitted = false,
    reads = 0
  await page.route(`**/api/v1/decks/${draftIds.deck}/workspace`, async (route) => {
    if (historyCommitted && ++reads > 1) await new Promise((resolve) => setTimeout(resolve, 600))
    await route.fulfill(protocolResponse({ json: f.workspace }))
  })
  await page.route(`**/api/v1/decks/${draftIds.deck}/operations`, async (route) => {
    const command = route.request().postDataJSON() as ManualDocumentOperationInput
    if (!command.undoRelation) return route.fallback()
    const model = f.workspace.documentModel,
      element = model.pages[0].elements[0]
    element.geometry.x = 20
    element.elementRevision++
    model.contentRevision++
    f.workspace.operationHistory = { undo: null, redo: command.operationId }
    historyCommitted = true
    const receipt: DocumentOperationReceipt = {
      operationId: command.operationId,
      deckId: draftIds.deck,
      origin: 'manual',
      schemaVersion: 1,
      inputRevision: command.basis.contentRevision,
      manualContext: command.manualContext,
      confirmedAt: draftNow,
      writeControl: f.workspace.writeControl,
      cursor: command.operationId,
      status: 'committed',
      resultRevision: model.contentRevision,
      structureRevision: model.structureRevision,
      environmentRevision: model.environmentRevision,
      elementRevisions: [
        { elementId: element.elementId, elementRevision: element.elementRevision },
      ],
      removedElementIds: [],
      removedSlideIds: [],
      normalizedChanges: [],
      undoRelation: command.undoRelation,
      ruleVersion: 'document-rules.v1',
    }
    await route.fulfill(protocolResponse({ status: 201, json: receipt }))
  })
  await reloadEditor(page)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  const save = page.getByRole('button', { name: '保存正文', exact: true })
  await expect(save).toBeEnabled()
  const elementId = f.workspace.documentModel.pages[0].elements[0].elementId
  await page
    .locator(`#editable-element-${elementId} .editable-element-shape`)
    .click({ position: { x: 20, y: 20 } })
  await page.keyboard.press('ArrowRight')
  await save.click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect.poll(() => f.operations.length).toBe(1)
  expect(f.operations[0].basis.elementRevisions).toContainEqual({ elementId, elementRevision: 2 })
  expect(f.workspace.documentModel.pages[0].elements[0].geometry.x).toBeGreaterThan(20)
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
  options: {
    openEditor?: boolean
    omitActions?: string[]
    loseQualityOnce?: boolean
    layerFixture?: boolean
    brandFixture?: boolean
    linkedConnectorFixture?: boolean
  } = {}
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
      route.fulfill(protocolResponse({ body: imageBytes, contentType: 'image/png' }))
    )
  }
  if (options.layerFixture || options.brandFixture) {
    const model = workspace.documentModel,
      base = model.pages[0].elements[0]
    model.pages[0].elements = [0, 1, 2].map((index) => ({
      ...structuredClone(base),
      elementId: `00000000-0000-4000-8000-00000000007${index}`,
      geometry: { ...base.geometry, x: 40 + index * 180, width: 120, height: 90 },
    }))
    model.pages[0].elementOrder = model.pages[0].elements.map((element) => element.elementId)
    if (options.brandFixture) {
      model.pages[0].elements[0].protection.geometry = true
      model.pages[0].elements[0].protection.brandPolicyRef = '00000000-0000-4000-8000-000000000099'
    }
  }
  if (options.linkedConnectorFixture) {
    const pageModel = workspace.documentModel.pages[0],
      target = pageModel.elements[0]
    target.geometry = { ...target.geometry, x: 40, y: 80, width: 100, height: 60 }
    const id = '00000000-0000-4000-8000-000000000079'
    // 权威锚点和渲染路径同时存在；外观写入必须原样保留业务端点引用。
    pageModel.elements.push({
      ...structuredClone(target),
      elementId: id,
      kind: 'connector',
      geometry: { ...target.geometry, x: 140, y: 110, width: 240, height: 80 },
      style: {
        line: {
          color: { kind: 'srgb', value: '#4472c4', alpha: 1 },
          width: 1.44,
          dash: 'solid',
          cap: 'butt',
          join: 'miter',
        },
      },
      content: {
        start: { kind: 'elementAnchor', elementId: target.elementId, anchor: { x: 1, y: 0.5 } },
        end: { kind: 'freePoint', point: { x: 380, y: 190 } },
        startMarker: 'none',
        endMarker: 'triangle',
        path: {
          kind: 'path',
          viewBox: { x: 0, y: 0, width: 240, height: 80 },
          fillRule: 'nonzero',
          commands: [
            { kind: 'move', point: { x: 0, y: 0 } },
            { kind: 'line', point: { x: 240, y: 80 } },
          ],
        },
      },
    })
    pageModel.elementOrder.push(id)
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
      await route.fulfill(
        protocolResponse({
          json: {
            assetId: imageAsset,
            sha256: imageHash,
            filename: 'image.png',
            expiresAt: '2099-01-01T00:00:00Z',
            url: new URL('/editor-image-fixture.png', page.url()).href,
          },
        })
      )
      return
    }
    if (path.endsWith('/events')) {
      await route.fulfill(
        protocolResponse({ contentType: 'text/event-stream', body: ': fixture\n\n' })
      )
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
      await route.fulfill(protocolResponse({ status: 202, json: accepted }))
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
      await route.fulfill(protocolResponse({ json: result }))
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
      await route.fulfill(protocolResponse({ status: 201, json: receipt }))
      return
    }
    if (path.startsWith('/document-operations/')) {
      receiptReads++
      const receipt = receipts.get(path.split('/').pop()!)
      await route.fulfill(
        protocolResponse({
          status: receipt ? 200 : 404,
          json: receipt ?? { code: 'NOT_FOUND', message: '尚未受理' },
        })
      )
      return
    }
    if (path.endsWith('/cover'))
      return route.fulfill(protocolResponse({ json: workspace.documentModel }))
    const data =
      path === '/me'
        ? {
            user: { id: draftIds.deck, displayName: '编辑用户' },
            csrfToken: 'test',
            platformActions: [],
            personalActions: [
              ...new Set([
                'deck.read',
                'deck.edit',
                'deck.save',
                'authoring.read',
                'authoring.write',
                'ai.use',
                'task.read',
                ...extraActions,
              ]),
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
    await route.fulfill(
      protocolResponse({
        status: data ? 200 : 404,
        json: data ?? { code: 'NOT_FOUND', message: '无夹具' },
      })
    )
  })
  await page.goto('/')
  await page.getByLabel(/界面语言|Interface language/).selectOption('zh-CN')
  await navigate(page, '我的演示文稿')
  await page.getByRole('button', { name: /^打开文稿：/ }).click()
  if (options.openEditor !== false) {
    // 首次进入同屏编辑会懒加载完整 PPTist；等待实际就绪，避免开发服务冷编译超出默认5秒。
    await expect(page.locator('.pptist-editor')).toBeVisible({ timeout: 20000 })
  }
  if (options.openEditor === false) await expandConversation(page)
  return { workspace, operations, pageErrors, qualityKeys, receiptReads: () => receiptReads }
}

for (const mode of ['delete', 'reorder'] as const) {
  test(`P05 ${mode}采用后统一撤销入口、刷新原请求恢复、重做及三档画布定位`, async ({
    page,
  }, info) => {
    test.setTimeout(60000)
    const f = await setup(page),
      sourceId = '00000000-0000-4000-8000-000000000080'
    const model = f.workspace.documentModel,
      original = structuredClone(model.pages[0])
    const pages = [0, 1, 2].map((index) => {
      const next = structuredClone(original)
      next.slideId = `00000000-0000-4000-8000-00000000008${index + 1}`
      next.elements[0].elementId = `00000000-0000-4000-8000-00000000009${index + 1}`
      next.elementOrder = [next.elements[0].elementId]
      next.notes = `原备注 ${index + 1}`
      return next
    })
    const originalOrder = pages.map((item) => item.slideId)
    model.pages = mode === 'delete' ? [structuredClone(pages[2])] : structuredClone(pages)
    model.slideOrder =
      mode === 'delete'
        ? [pages[2].slideId]
        : [pages[2].slideId, pages[0].slideId, pages[1].slideId]
    model.contentRevision++
    model.structureRevision++
    f.workspace.operationHistory = { undo: sourceId, redo: null }
    const posted: ManualDocumentOperationInput[] = [],
      receipts = new Map<string, DocumentOperationReceipt>()
    let lose = mode === 'delete',
      receiptReads = 0,
      reject = false
    await page.route(`**/api/v1/decks/${model.deckId}/operations`, async (route) => {
      const command = route.request().postDataJSON() as ManualDocumentOperationInput
      if (!command.undoRelation) return route.fallback()
      expect(publicValidator.check('ManualDocumentOperationInput', command)).toEqual([])
      expect(command.changes).toEqual([])
      expect(route.request().headers()['idempotency-key']).toBe(command.operationId)
      posted.push(command)
      const base = {
        operationId: command.operationId,
        deckId: model.deckId,
        origin: 'manual' as const,
        schemaVersion: 1 as const,
        inputRevision: command.basis.contentRevision,
        manualContext: command.manualContext,
        confirmedAt: draftNow,
        writeControl: f.workspace.writeControl,
        cursor: command.operationId,
      }
      if (reject) {
        const receipt: DocumentOperationReceipt = {
          ...base,
          status: 'rejected',
          resultRevision: null,
          error: {
            code: 'OBJECT_REVISION_CONFLICT',
            message: '原操作目标已变化，请保留当前内容。',
            requestId: command.operationId,
            retryable: false,
          },
        }
        receipts.set(command.operationId, receipt)
        await route.fulfill(protocolResponse({ status: 200, json: receipt }))
        return
      }
      if (command.undoRelation.kind === 'undo') {
        model.pages = structuredClone(pages)
        model.slideOrder = [...originalOrder]
        f.workspace.operationHistory = { undo: null, redo: command.operationId }
      } else {
        model.pages = mode === 'delete' ? [structuredClone(pages[2])] : structuredClone(pages)
        model.slideOrder =
          mode === 'delete'
            ? [pages[2].slideId]
            : [pages[2].slideId, pages[0].slideId, pages[1].slideId]
        f.workspace.operationHistory = { undo: command.operationId, redo: null }
      }
      model.contentRevision++
      model.structureRevision++
      const receipt: DocumentOperationReceipt = {
        ...base,
        status: 'committed',
        resultRevision: model.contentRevision,
        structureRevision: model.structureRevision,
        environmentRevision: model.environmentRevision,
        elementRevisions: [],
        removedElementIds: [],
        removedSlideIds: [],
        normalizedChanges: [],
        undoRelation: command.undoRelation,
        ruleVersion: 'document-rules.v1',
      }
      expect(publicValidator.check('DocumentOperationReceipt', receipt)).toEqual([])
      receipts.set(command.operationId, receipt)
      if (lose) {
        lose = false
        await route.fulfill(
          protocolResponse({ status: 503, json: { code: 'UNAVAILABLE', message: '回执暂不可用' } })
        )
        return
      }
      await route.fulfill(protocolResponse({ status: 201, json: receipt }))
    })
    await page.route('**/api/v1/document-operations/*', async (route) => {
      receiptReads++
      const receipt = receipts.get(new URL(route.request().url()).pathname.split('/').at(-1)!)
      await route.fulfill(
        protocolResponse({
          status: receipt ? 200 : 404,
          json: receipt ?? { code: 'NOT_FOUND', message: '尚未受理' },
        })
      )
    })
    await reloadEditor(page)
    const undo = page.getByRole('button', { name: '撤销', exact: true }),
      redo = page.getByRole('button', { name: '重做', exact: true })
    await expect(undo).toBeEnabled()
    await expect(redo).toBeDisabled()
    if (mode === 'reorder') {
      await page.locator('.center-body').click({ position: { x: 10, y: 10 } })
      await page.keyboard.press('ControlOrMeta+z')
    } else await undo.click()
    if (mode === 'delete') {
      await expect(page.getByRole('alert')).toContainText('回执暂不可用')
      await expect(page.locator('.cloud-pptist')).toHaveAttribute('inert', '')
      const originalRequest = structuredClone(posted[0])
      await page.reload()
      await page.getByRole('button', { name: '核对并继续保存', exact: true }).click()
      await expect(redo).toBeEnabled()
      expect(posted).toEqual([originalRequest])
      expect(receiptReads).toBeGreaterThan(0)
    } else await expect(redo).toBeEnabled()
    await expect(page.locator('.editor-statusbar')).toContainText('幻灯片 3 / 3')
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await expect(redo).toBeInViewport()
      await expect(page.locator('.cloud-pptist')).toBeInViewport()
      await page.screenshot({
        path: info.outputPath(`undo-${mode}-${width}.png`),
        animations: 'disabled',
      })
    }
    await redo.focus()
    await redo.press('Enter')
    await expect(undo).toBeEnabled()
    expect(posted[1].undoRelation).toEqual({ kind: 'redo', operationId: posted[0].operationId })
    reject = true
    await undo.click()
    await expect(page.getByRole('alert')).toContainText('原操作目标已变化')
    await expect(page.getByRole('button', { name: '保存正文', exact: true })).toBeEnabled()
    expect(posted).toHaveLength(3)
    expect(f.pageErrors).toEqual([])
  })
}

test('P05未确认本地动作即时撤销重做，不发送旧云端历史操作', async ({ page }) => {
  const f = await setup(page)
  f.workspace.operationHistory = { undo: null, redo: null }
  await reloadEditor(page)
  const originalX = await page.evaluate(async () => {
    const path = '/src/store/slides.ts'
    return (await import(path)).useSlidesStore().slides[0].elements[0].left
  })
  await page.evaluate(async () => {
    const slidesPath = '/src/store/slides.ts',
      historyPath = '/src/store/snapshot.ts'
    const { useSlidesStore } = await import(slidesPath)
    const { useSnapshotStore } = await import(historyPath)
    useSlidesStore().slides[0].elements[0].left += 80
    await useSnapshotStore().addSnapshot()
  })
  const undo = page.getByRole('button', { name: '撤销', exact: true }),
    redo = page.getByRole('button', { name: '重做', exact: true })
  await expect(undo).toBeEnabled()
  // 功能区内保留着隐藏的原生撤销/缩放按钮，方向键必须跳过它们并包含文本框入口。
  await undo.focus()
  await page.keyboard.press('ArrowRight')
  const textTool = page.getByRole('button', { name: '插入文本框', exact: true })
  await expect(textTool).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: '插入形状', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(textTool).toBeFocused()
  await page.keyboard.press('Home')
  await expect(undo).toBeFocused()
  await page.keyboard.press('End')
  await expect(page.getByRole('button', { name: '对象属性', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(undo).toBeFocused()
  await undo.click()
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const path = '/src/store/slides.ts'
        return (await import(path)).useSlidesStore().slides[0].elements[0].left
      })
    )
    .toBe(originalX)
  await expect(redo).toBeEnabled()
  await redo.click()
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const path = '/src/store/slides.ts'
        return (await import(path)).useSlidesStore().slides[0].elements[0].left
      })
    )
    .toBe(originalX + 80)
  expect(f.operations).toHaveLength(0)
})

test('P05同屏编辑保留会话草稿、来源组件和底部输入，退出回到原入口', async ({ page }) => {
  await setup(page)
  await expect(page.getByRole('button', { name: '导出 PPTX', exact: true })).toBeDisabled()
  const input = page.getByLabel('消息', { exact: true })
  await expect(input).toBeVisible()
  await input.fill('请保留这一条尚未发送的要求')
  await page.getByRole('button', { name: '消息附件', exact: true }).click()
  await expect(page.getByLabel('本次对话目标')).toHaveCount(0)
  await page.getByRole('button', { name: /创作简报与大纲/ }).click()
  await expect(page.getByRole('region', { name: '创作简报与大纲' })).toBeVisible()
  await page.locator('#application-language').evaluate((element: HTMLSelectElement) => {
    element.value = 'en-US'
    element.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
  await expect(page.getByRole('region', { name: 'Brief and outline' })).toBeVisible()
  await expect(page.getByText('Creative brief', { exact: true })).toBeVisible()
  await page.locator('#application-language').evaluate((element: HTMLSelectElement) => {
    element.value = 'zh-CN'
    element.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page.getByRole('tab', { name: '资料与引用', exact: true }).click()
  await expect(page.locator('.studio-sources-flat')).toBeVisible()
  await expect(page.locator('.app-topbar')).toBeVisible()
  await page.getByRole('tab', { name: 'AI 协作', exact: true }).click()
  const canvas = (await page.locator('.cloud-pptist').boundingBox())!
  const agent = (await page.getByRole('region', { name: '对话记录' }).boundingBox())!
  expect(canvas.x + canvas.width).toBeLessThanOrEqual(agent.x + 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
  await expect(input).toHaveValue('请保留这一条尚未发送的要求')
  await expect(page.getByLabel('本次对话目标')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '在线编辑', exact: true })).toBeFocused()
  await expect(page.locator('.app-topbar')).not.toHaveAttribute('inert')
  await expect(page.locator('.document-summary')).toHaveCount(1)
})

test('正文浏览器后退先保留活动文字草稿，隐藏画布不再拦截快捷键，返回恢复', async ({ page }) => {
  await setup(page, false, true)
  const element = page.locator('.center-body .editable-element-text')
  await element.dblclick({ position: { x: 50, y: 20 } })
  await element.locator('.ProseMirror[contenteditable="true"]').fill('后退前的活动编辑')
  await page.goBack()
  await expect(page.getByRole('heading', { name: '创建演示文稿', exact: true })).toBeVisible()
  await expect(page.locator('.cloud-pptist')).toHaveCount(0)
  await page.evaluate(() => {
    const result: { prevented: boolean }[] = []
    Object.assign(window, { editorLeaveKeys: result })
    window.addEventListener(
      'keydown',
      (event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
          result.push({ prevented: event.defaultPrevented })
          // 只取消浏览器自身的另存网页，记录的是应用监听器处理之前的状态。
          event.preventDefault()
        }
      },
      { capture: true }
    )
  })
  await page.keyboard.press('ControlOrMeta+s')
  expect(
    await page.evaluate(() => (window as unknown as { editorLeaveKeys: unknown[] }).editorLeaveKeys)
  ).toEqual([{ prevented: false }])
  await page.getByRole('button', { name: /^打开文稿：/ }).click()
  await expect(page.locator('.center-body .element-content')).toContainText('后退前的活动编辑')
})

test('正文后退遇到本地存储失败时保留画布、文稿地址与原因', async ({ page }) => {
  await setup(page, false, true)
  await page.evaluate((databaseName) => {
    const original = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (this.transaction.db.name === databaseName)
        throw new DOMException('fixture quota failure', 'QuotaExceededError')
      return original.apply(this, args)
    }
  }, editorRecoveryDatabase)
  const element = page.locator('.center-body .editable-element-text')
  await element.dblclick({ position: { x: 50, y: 20 } })
  await element.locator('.ProseMirror[contenteditable="true"]').fill('必须保留的未落盘文字')
  await page.goBack()
  await expect(page).toHaveURL(/#\/authoring/)
  await expect(page.locator('.center-body .element-content')).toContainText('必须保留的未落盘文字')
  await expect(page.getByRole('alert')).toContainText('本地编辑草稿无法保存')
})

test('审查修复：页签、字体、对象子分区和缩放支持键盘，按钮有名称与选中语义', async ({
  page,
}, info) => {
  await setup(page, false, true)
  const toolbar = page.getByRole('toolbar', { name: '画布快捷工具栏' })
  await expect(toolbar).toBeVisible()
  await page.locator('.center-body .editable-element-text').click()
  const textStyle = toolbar.getByRole('button', { name: '文字样式', exact: true })
  await textStyle.click()
  const bold = page.getByRole('button', { name: '加粗', exact: true })
  await expect(bold).toHaveAttribute('aria-pressed', /true|false/)
  const font = page.getByRole('combobox', { name: '字体', exact: true })
  await font.focus()
  await page.keyboard.press('Enter')
  const search = page.getByRole('combobox', { name: '搜索字体', exact: true })
  await expect(search).toBeFocused()
  // 外层即使已关闭也会短暂保留淡出的 DOM，单查字体框焦点会漏掉外层提前关闭。
  await expect(textStyle).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Escape')
  await expect(font).toBeFocused()
  await expect(font).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('Escape')
  await expect(textStyle).toHaveAttribute('aria-expanded', 'false')
  await expect(textStyle).toBeFocused()
  const side = page.getByRole('tablist', { name: '工作室侧面板' })
  await side.getByRole('tab', { name: 'AI 协作', exact: true }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(side.getByRole('tab', { name: '资料与引用', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(side.getByRole('tab', { name: '对象属性', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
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
  await expect(page.getByRole('tab', { name: '对象属性', exact: true })).toHaveAttribute(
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

test('在线编辑器页头与内容检查弹窗随界面语言切换', async ({ page }, info) => {
  await setup(page, false, false, ['deck.edit', 'deck.save', 'quality.run', 'quality.read'], true, {
    openEditor: false,
  })
  await page.getByLabel('界面语言').selectOption('en-US')
  await page.getByRole('button', { name: 'Online editor', exact: true }).click()

  await expect(page.getByRole('button', { name: 'Save content', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save version', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Present', exact: true })).toBeVisible()
  const ribbon = page.getByRole('toolbar', { name: 'Canvas tools', exact: true })
  await expect(ribbon.getByRole('group', { name: 'Undo and redo', exact: true })).toBeVisible()
  await expect(ribbon.getByRole('button', { name: 'Undo', exact: true })).toBeVisible()
  await expect(ribbon.getByRole('button', { name: 'Text style', exact: true })).toBeVisible()
  await expect(ribbon.getByRole('button', { name: 'Arrange', exact: true })).toBeVisible()
  const trigger = page.getByRole('button', { name: 'Content review', exact: true })
  await trigger.click()

  const dialog = page.getByRole('dialog', { name: 'Review saved version', exact: true })
  await expect(dialog.getByRole('checkbox', { name: /Narrative structure/ })).toBeChecked()
  await expect(dialog.getByRole('checkbox', { name: /Structural consistency/ })).toBeChecked()
  await dialog.getByRole('button', { name: 'Start review', exact: true }).click()
  await expect(dialog.getByRole('heading', { name: 'Review complete', exact: true })).toBeVisible()
  await expect(dialog).toContainText('Total findings')
  await checkDesktopDialog(page, dialog, info, 'quality-review-en')
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(trigger).toBeFocused()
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
  await expect(dialog.getByRole('alert').first()).toBeVisible()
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
    route.fulfill(protocolResponse({ json: list }))
  )
  await page.route(`**/api/v1/decks/${draftIds.deck}/versions?*`, (route) =>
    route.fulfill(protocolResponse({ json: list }))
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
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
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
  await page.getByRole('button', { name: '刷新会话', exact: true }).click()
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
  await page.setViewportSize({ width: 1440, height: 800 })
  const bounds = await dialog.boundingBox()
  expect(bounds).not.toBeNull()
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(1440)
  expect(bounds!.y).toBeGreaterThanOrEqual(0)
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(800)
  await page.screenshot({ path: info.outputPath('editor-conflict-confirmation-1440x800.png') })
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
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  const created = f.workspace.documentModel.pages[0].elements.find(
    (element) => element.kind === 'text'
  )!
  expect(created).toBeDefined()
  const id = created.elementId
  await text.fill('第二次中文编辑')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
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
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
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
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  const element = f.workspace.documentModel.pages[0].elements[0]
  expect(element.kind === 'table' && element.content.cells[0].value).toEqual({
    kind: 'number',
    value: 350,
  })
  expect(element.kind === 'table' && element.content.cells[0].cellId).toBe(
    '00000000-0000-4000-8000-000000000032'
  )
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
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
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  const updated = f.workspace.documentModel.pages[0].elements[0]
  if (original.kind !== 'table' || updated.kind !== 'table') throw new Error('表格身份丢失')
  expect(updated.content.cells[0].style).toEqual(original.content.cells[0].style)
  expect(updated.content.cells[0].value).toEqual({ kind: 'number', value: 350 })
  expect(updated.content.cells[0].text.paragraphs[0].runs[0]).toMatchObject({
    runId: original.content.cells[0].text.paragraphs[0].runs[0].runId,
    runStyle: { fontSize: 20, bold: true },
  })
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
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
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  expect(f.operations).toHaveLength(0)
  await expect(image).toHaveAttribute('alt', '已登记图片')
  await page.locator('.center-body .editable-element-image').click({ position: { x: 20, y: 20 } })
  await page.keyboard.press('ArrowRight')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  expect(f.operations).toHaveLength(1)
  expect(f.operations[0].changes.map((change) => change.kind)).toEqual(['transformElements'])
  expect(f.workspace.documentModel.pages[0].elements[0].content).toEqual(original)
  expect(JSON.stringify(f.operations)).not.toContain('blob:')
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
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
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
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
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  const element = f.workspace.documentModel.pages[0].elements[0]
  expect(element.kind === 'table' && element.content.cells[0].value).toEqual({
    kind: 'text',
    value: '<img src=x onerror="window.tableExecuted=true"> 改后 中文 空格',
  })
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(page.locator('.center-body img')).toHaveCount(0)
  expect(await page.evaluate(() => 'tableExecuted' in window)).toBe(false)
})

test('未接通动作禁用，演示模板入口已移除，缩放弹层位于编辑对话框内', async ({ page }) => {
  await setup(page)
  const picture = page.locator('.add-element-handler').getByText('图片', { exact: true })
  expect(await picture.evaluate((node) => !!node.closest('[inert][aria-disabled="true"]'))).toBe(
    true
  )
  await expect(page.locator('.add-slide .select-btn')).toHaveCount(0)
  // 已接通的路径工具可用；未登记图片和上游模板继续使用各自的真实门禁。
  await page.getByRole('button', { name: '更多形状工具', exact: true }).click()
  await expect(page.getByRole('button', { name: '路径绘制', exact: true })).toBeEnabled()
  await page.keyboard.press('Escape')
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
      page.evaluate(async (databaseName) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open(databaseName)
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
      }, editorRecoveryDatabase)
    )
    .toBe(1)
  await page.route('**/api/v1/decks/*/workspace', (route) =>
    route.fulfill(
      protocolResponse({
        status: 403,
        json: { code: 'PERMISSION_DENIED', message: '已撤销文稿访问权限' },
      })
    )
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
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  const element = f.workspace.documentModel.pages[0].elements[0]
  expect(element.kind === 'text' && element.content.paragraphs[0].runs[0]).toMatchObject({
    kind: 'text',
    text: '手动修改中文标题',
  })
  const remark = page.locator('.center-bottom .ProseMirror[contenteditable="true"]')
  await remark.fill('来源待复核\n用户自写备注')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  expect(f.workspace.documentModel.pages[0].notes).toBe('来源待复核\n用户自写备注')
})

test('仅打开和保存PPTist中文文本不产生正文修改', async ({ page }) => {
  const f = await setup(page, false, true)
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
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
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  expect(f.operations).toHaveLength(0)
  await editor.fill('形状内修改中文')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.getByRole('button', { name: '核对并继续保存', exact: true })).toBeVisible()
  await expect(page.locator('.editor-workspace [role="alert"]')).toContainText('fetch')
  await page.getByRole('button', { name: '核对并继续保存', exact: true }).click()
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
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
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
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
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  let saved = f.workspace.documentModel.pages[0].elements[0]
  expect(saved.kind === 'shape' && saved.content.text?.paragraphs[0].runs[0]).toMatchObject({
    text: '新增形状内文字',
  })
  // 原生全选命令同步富文本选区；fill('')直接设置DOM选区，可能在删除前被编辑器焦点恢复覆盖。
  await editor.press('ControlOrMeta+A')
  await editor.press('Backspace')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  await expect(editor).toBeEmpty()
  saved = f.workspace.documentModel.pages[0].elements[0]
  expect(saved.kind === 'shape' && saved.content.text).toBeNull()
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(shape).toBeVisible()
  await expect(editor).toHaveCount(0)
})

test('云端开放PPTist原生文字样式，行距修改保存复开且不暴露未映射控件', async ({ page }, info) => {
  const f = await setup(page, false, 'spaced-text')
  await page.locator('.center-body .editable-element-text').click({ position: { x: 50, y: 20 } })
  await page.getByRole('tab', { name: '对象属性', exact: true }).click()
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
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  const element = f.workspace.documentModel.pages[0].elements[0]
  expect(
    element.kind === 'text' && element.content.paragraphs[0].paragraphStyle.lineSpacing
  ).toEqual({ kind: 'multiple', value: 2 })
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await page.locator('.center-body .editable-element-text').click({ position: { x: 50, y: 20 } })
  await page.getByRole('tab', { name: '对象属性', exact: true }).click()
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
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  expect(f.operations).toHaveLength(0)
  await text.locator('p').nth(1).click()
  await page.keyboard.press('End')
  await page.keyboard.insertText('补充')
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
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
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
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
    await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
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
    await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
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

test('编辑后立即退出先保存活动文字，确认期间阻止新输入，重新登录保留修改', async ({ page }) => {
  const f = await setup(page, false, true)
  let releaseSave!: () => void
  const saving = new Promise<void>((resolve) => (releaseSave = resolve))
  let logouts = 0
  await page.route('**/api/v1/decks/*/operations', async (route) => {
    await saving
    await route.fallback()
  })
  await page.route('**/api/v1/auth/logout', (route) => {
    logouts++
    return route.fulfill(
      protocolResponse({ json: { localSessionRevoked: true, endSessionUrl: null } })
    )
  })
  await page.locator('.center-body .editable-element-text').dblclick({ position: { x: 50, y: 20 } })
  await page
    .locator('.center-body .ProseMirror[contenteditable="true"]')
    .fill('退出前的最后一段中文')
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
  await expect(page.locator('.application-shell')).toHaveAttribute('inert', '')
  expect(logouts).toBe(0)
  releaseSave()
  await expectGuestWorkbench(page)
  expect(logouts).toBe(1)
  expect(f.operations).toHaveLength(1)
  expect(JSON.stringify(f.workspace.documentModel)).toContain('退出前的最后一段中文')
  await page.reload()
  await navigate(page, '工作台')
  await page.getByRole('button', { name: /^打开文稿：/ }).click()
  await expect(page.locator('.center-body')).toContainText('退出前的最后一段中文')
})

test('退出前保存响应丢失保留画布和原草稿，核对成功后才允许登出', async ({ page }) => {
  const f = await setup(page, true)
  let logouts = 0
  await page.route('**/api/v1/auth/logout', (route) => {
    logouts++
    return route.fulfill(
      protocolResponse({ json: { localSessionRevoked: true, endSessionUrl: null } })
    )
  })
  await page
    .locator('.center-body .editable-element-shape')
    .first()
    .click({ position: { x: 30, y: 30 } })
  await page.keyboard.press('ArrowRight')
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
  await expect(page.locator('.editor-workspace [role="alert"]')).toBeVisible()
  await expect(page.locator('.pptist-editor')).toBeVisible()
  await expect(page.locator('.application-shell')).not.toHaveAttribute('inert')
  expect(logouts).toBe(0)
  const draft = await page.evaluate(async (id) => {
    const path = '/src/modules/editor/editor-recovery.ts'
    const { readEditorRecovery } = await import(path)
    return readEditorRecovery(id, id)
  }, draftIds.deck)
  expect(draft.edits).toHaveLength(1)
  expect(draft.edits[0].sent).toBe(true)
  await page.getByRole('button', { name: '核对并继续保存', exact: true }).click()
  await expect(page.locator('.editor-status-pill')).toContainText('已保存')
  expect(f.operations).toHaveLength(1)
  expect(f.receiptReads()).toBe(1)
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
  await expectGuestWorkbench(page)
  expect(logouts).toBe(1)
})

test('返回工作台后的未确认正文阻止退出，并提供同一文稿的保存入口', async ({ page }) => {
  const f = await setup(page)
  let logouts = 0
  await page.route('**/api/v1/auth/logout', (route) => {
    logouts++
    return route.fulfill(
      protocolResponse({ json: { localSessionRevoked: true, endSessionUrl: null } })
    )
  })
  await page
    .locator('.center-body .editable-element-shape')
    .first()
    .click({ position: { x: 30, y: 30 } })
  await page.keyboard.press('ArrowRight')
  await page
    .getByRole('navigation', { name: '主工作区' })
    .getByRole('button', { name: '工作台', exact: true })
    .click()
  await expect(page.locator('.deck-grid')).toBeVisible()
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '退出前请保存文稿' })
  await expect(dialog).toContainText('未确认的文稿编辑')
  expect(logouts).toBe(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: '账号菜单', exact: true })).toBeFocused()
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
  await dialog.getByRole('button', { name: '打开待保存文稿', exact: true }).click()
  await expect(page.locator('.pptist-editor')).toBeVisible()
  await expect(page.locator('#editor-title')).toContainText(f.workspace.deck.title)
  await page.getByRole('button', { name: /保存正文|核对并继续保存/ }).click()
  await expect(page.locator('.editor-status-pill')).toContainText('已保存')
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '退出登录', exact: true }).click()
  await expect(page.getByRole('button', { name: '账号菜单', exact: true })).toHaveCount(0)
  expect(logouts).toBe(1)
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
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
  expect(f.operations).toHaveLength(1)
  expect(f.operations[0].changes[0].kind).toBe('transformElements')
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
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
  await page.getByRole('button', { name: '全屏展开对话', exact: true }).click()
  await page.getByRole('button', { name: '在线编辑', exact: true }).click()
  await expect(page.getByText('已恢复未确认编辑，保存时先核对原回执。')).toBeVisible()
  await page.getByRole('button', { name: '核对并继续保存' }).click()
  await expect(page.locator('.editor-status-pill').filter({ hasText: '已保存' })).toBeVisible()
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
    await expect(page.getByRole('toolbar', { name: '画布快捷工具栏' })).toBeVisible()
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
    await expect(page.getByRole('button', { name: '选择知识库', exact: true })).toBeVisible()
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
    await expect(page.getByRole('button', { name: '插入文本框', exact: true })).toBeVisible()
    await page.getByRole('button', { name: /创作简报与大纲/ }).click()
    await expect(page.getByRole('region', { name: '创作简报与大纲' })).toBeVisible()
    await page.locator('.center-body .editable-element-shape').click({ position: { x: 30, y: 30 } })
    await page.getByRole('tab', { name: '对象属性', exact: true }).click()
    await expect(page.locator('#editor-object-tools .toolbar')).toBeVisible()
    expect((await page.locator('.layout-content-center').boundingBox())!.width).toBeCloseTo(
      canvas.width
    )
    await page.screenshot({ path: `test-results/editor-objects-${width}.png` })
    await page.getByRole('tab', { name: '资料与引用', exact: true }).click()
    await expect(page.locator('.studio-sources-flat')).toBeVisible()
    await page.screenshot({ path: `test-results/editor-sources-${width}.png` })
    await page.locator('#editor-title').focus()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: '创建演示文稿', exact: true })).toBeVisible()
  })
}
