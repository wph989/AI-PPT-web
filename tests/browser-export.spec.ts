import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { publicValidator } from '@aippt/protocol/validate'
import { browserExportFixture } from './browser-export-fixture'
import { draftNow } from './page-draft-fixture'
import { chooseSelectOption, navigate } from './navigation'

async function setup(page: Page, loseCreate = false) {
  const f = browserExportFixture()
  let putFailure = false,
    completionLost = false,
    deny = false,
    createLost = loseCreate,
    createRejected = false,
    uploadHeld = false
  const creates: { key: string | undefined; body: unknown }[] = [],
    completions: unknown[] = [],
    puts: Buffer[] = []
  let uploadInput: { sizeBytes: number; sha256: string } | null = null
  const errors: string[] = []
  page.on('pageerror', (failure) => errors.push(failure.message))
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: null,
    snapshotAt: draftNow,
  })
  await page.route('**/browser-export-part', async (route) => {
    puts.push(route.request().postDataBuffer()!)
    await route.fulfill(
      protocolResponse({
        status: putFailure ? 503 : 200,
        headers: { etag: 'part-original' },
        body: '',
      })
    )
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      method = request.method()
    const path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path === `/exports/${f.run.id}`) {
      await route.fulfill(
        protocolResponse(
          deny
            ? { status: 403, json: { code: 'PERMISSION_DENIED', message: '导出权限已撤销' } }
            : { json: f.run }
        )
      )
      return
    }
    if (path === `/decks/${f.workspace.deck.id}/exports`) {
      if (method === 'POST') {
        creates.push({ key: request.headers()['idempotency-key'], body: request.postDataJSON() })
        if (createRejected) {
          await route.fulfill(
            protocolResponse({
              status: 422,
              json: { code: 'VERSION_NOT_EXPORTABLE', message: '所选保存版本不能导出' },
            })
          )
          return
        }
        if (createLost) {
          createLost = false
          await route.fulfill(
            protocolResponse({
              status: 503,
              json: { code: 'UNKNOWN', message: '原导出受理结果未知' },
            })
          )
          return
        }
        await route.fulfill(protocolResponse({ status: 202, json: f.accepted }))
      } else await route.fulfill(protocolResponse({ json: list(creates.length ? [f.run] : []) }))
      return
    }
    if (path === `/decks/${f.workspace.deck.id}/versions`) {
      await route.fulfill(protocolResponse({ json: list([f.version]) }))
      return
    }
    if (path === `/deck-versions/${f.version.id}`) {
      await route.fulfill(protocolResponse({ json: f.version }))
      return
    }
    if (path === '/uploads' && method === 'POST') {
      const input = request.postDataJSON()
      expect(publicValidator.check('UploadInput', input)).toEqual([])
      expect(input.exportId).toBe(f.run.id)
      expect(input.purpose).toBe('deck_export')
      uploadInput = input
      f.upload.parts = [
        {
          partNumber: 1,
          offsetBytes: 0,
          lengthBytes: input.sizeBytes,
          url: new URL('/browser-export-part', page.url()).href,
        },
      ]
      await route.fulfill(protocolResponse({ status: 201, json: f.upload }))
      return
    }
    if (path === `/uploads/${f.upload.id}`) {
      await route.fulfill(protocolResponse({ json: f.upload }))
      return
    }
    if (path === `/uploads/${f.upload.id}/completion`) {
      expect(request.postDataJSON().sha256).toBe(uploadInput!.sha256)
      f.upload.status = uploadHeld ? 'verifying' : 'ready'
      f.upload.assetId = f.workspace.deck.id
      f.upload.actualSha256 = uploadInput!.sha256
      await route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: f.upload.id,
            resourceId: f.upload.id,
            taskId: f.upload.id,
            statusUrl: `/api/v1/tasks/${f.upload.id}`,
            resourceUrl: `/api/v1/uploads/${f.upload.id}`,
          },
        })
      )
      return
    }
    if (path === `/exports/${f.run.id}/completion`) {
      completions.push(request.postDataJSON())
      expect(publicValidator.check('CompleteBrowserExport', request.postDataJSON())).toEqual([])
      expect(request.postDataJSON().sourceSha256).toBe(f.version.sha256)
      expect(request.postDataJSON().fileSha256).toBe(uploadInput!.sha256)
      f.run.state = 'verifying'
      f.run.phase = 'store_file'
      await route.fulfill(
        protocolResponse(
          completionLost
            ? { status: 503, json: { code: 'UNKNOWN', message: '发布结果未知' } }
            : { status: 202, json: f.accepted }
        )
      )
      return
    }
    const data =
      path === '/me'
        ? {
            user: { id: f.workspace.deck.ownerId, displayName: '导出用户' },
            csrfToken: 'test',
            platformActions: [],
            personalActions: [
              'deck.read',
              'export.read',
              'export.create',
              'asset.create',
              'asset.owner',
            ],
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
            ? list([f.workspace.deck])
            : null
    await route.fulfill(
      protocolResponse(
        data ? { json: data } : { status: 404, json: { code: 'NOT_FOUND', message: '无夹具' } }
      )
    )
  })
  await page.goto('/')
  await navigate(page, '我的演示文稿')
  await page.getByRole('button', { name: '导出历史', exact: true }).click()
  const panel = page.getByRole('region', { name: '导出保存版本' })
  await expect(panel.getByLabel('保存版本')).toBeEnabled()
  await chooseSelectOption(page, panel, '保存版本', /修订|手动保存/)
  return {
    ...f,
    panel,
    creates,
    completions,
    puts,
    errors,
    failPut: () => {
      putFailure = true
    },
    recoverPut: () => {
      putFailure = false
    },
    loseCompletion: () => {
      completionLost = true
    },
    deny: () => {
      deny = true
    },
    rejectCreate: () => {
      createRejected = true
    },
    holdUpload: () => {
      uploadHeld = true
    },
    releaseUpload: () => {
      f.upload.status = 'ready'
    },
  }
}

test('后台固定版本期间显示准备状态，完成后自动下载且仅受理一次导出', async ({ page }, info) => {
  const f = await setup(page)
  const input = f.run.inputSnapshot
  f.run.phase = 'freeze'
  f.run.inputSnapshot = null
  await f.panel.getByRole('button', { name: '准备 PPTX', exact: true }).click()
  await expect(
    f.panel.getByRole('status').filter({ hasText: '正在准备所选历史版本' })
  ).toBeVisible()
  await expect(f.panel.getByRole('alert')).toHaveCount(0)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.screenshot({ path: info.outputPath(`export-preparing-${width}.png`) })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  const downloading = page.waitForEvent('download')
  f.run.phase = 'await_browser_file'
  f.run.inputSnapshot = input
  const file = await downloading
  await file.saveAs(info.outputPath('prepared-after-freeze.pptx'))
  expect(
    (await readFile(info.outputPath('prepared-after-freeze.pptx'))).subarray(0, 2).toString()
  ).toBe('PK')
  expect(f.creates).toHaveLength(1)
  await expect(f.panel.getByRole('button', { name: '下载同一 PPTX' })).toBeEnabled()
  expect(f.errors).toEqual([])
})

test('关闭准备中的导出停止查询和下载，重开继续同一受理请求', async ({ page }) => {
  const f = await setup(page)
  const input = f.run.inputSnapshot
  f.run.phase = 'freeze'
  f.run.inputSnapshot = null
  let reads = 0
  const downloads: unknown[] = []
  page.on('download', (file) => downloads.push(file))
  await page.route(`**/api/v1/exports/${f.run.id}`, async (route) => {
    reads++
    await route.fulfill(protocolResponse({ json: f.run }))
  })
  await f.panel.getByRole('button', { name: '准备 PPTX', exact: true }).click()
  await expect(
    f.panel.getByRole('status').filter({ hasText: '正在准备所选历史版本' })
  ).toBeVisible()
  await page
    .getByRole('dialog', { name: '导出历史' })
    .getByRole('button', { name: '关闭', exact: true })
    .click()
  const closedReads = reads
  f.run.phase = 'await_browser_file'
  f.run.inputSnapshot = input
  // 等过一次轮询间隔，确认关闭后不会读取或采用后台就绪结果。
  await page.waitForTimeout(700)
  expect(reads).toBe(closedReads)
  expect(downloads).toHaveLength(0)
  await page.getByRole('button', { name: '导出历史', exact: true }).click()
  const downloading = page.waitForEvent('download')
  await f.panel.getByRole('button', { name: '核对并准备原 PPTX', exact: true }).click()
  await downloading
  expect(f.creates).toHaveLength(1)
  expect(f.errors).toEqual([])
})

test('后台核验上传期间自动等待，核验后继续发布同一文件且不重复上传', async ({ page }) => {
  const f = await setup(page)
  const downloading = page.waitForEvent('download')
  await f.panel.getByRole('button', { name: '准备 PPTX', exact: true }).click()
  await downloading
  f.holdUpload()
  await f.panel.getByRole('button', { name: '上传并发布历史', exact: true }).click()
  await expect.poll(() => f.upload.status).toBe('verifying')
  await expect(
    f.panel.getByRole('status').filter({ hasText: '正在上传并发布所选历史版本' })
  ).toBeVisible()
  await expect(f.panel.getByRole('alert')).toHaveCount(0)
  expect(f.completions).toHaveLength(0)
  f.releaseUpload()
  await expect.poll(() => f.completions.length).toBe(1)
  await expect(
    f.panel.getByRole('status').filter({ hasText: '正在发布所选历史版本' })
  ).toBeVisible()
  f.run.state = 'completed'
  f.run.phase = 'complete'
  f.run.downloadEligible = true
  f.run.manifest = {
    input: f.run.inputSnapshot!,
    finalAssetId: f.upload.assetId!,
    finalSha256: f.upload.actualSha256!,
  }
  await expect(f.panel.getByText('正式历史文件已发布，可在下方记录中下载。')).toBeVisible()
  await expect(
    page.locator(`[data-export-id="${f.run.id}"]`).getByRole('button', { name: '下载 PPTX' })
  ).toBeEnabled()
  expect(f.creates).toHaveLength(1)
  expect(f.puts).toHaveLength(1)
  expect(f.errors).toEqual([])
})

test('PPTist生成真实中文文件，上传失败/重开保持同一文件，未知发布先核对且历史成功才可下载', async ({
  page,
}, info) => {
  const f = await setup(page)
  const downloading = page.waitForEvent('download')
  await f.panel.getByRole('button', { name: '准备 PPTX', exact: true }).click()
  const download = await downloading
  const artifact = info.outputPath('fixed-version.pptx')
  await download.saveAs(artifact)
  const bytes = await readFile(artifact)
  expect(bytes.subarray(0, 2).toString()).toBe('PK')
  expect(bytes.length).toBeGreaterThan(5000)
  f.failPut()
  await f.panel.getByRole('button', { name: '上传并发布历史' }).click()
  await expect(f.panel.getByRole('alert')).toContainText('已保留同一PPTX')
  await page
    .getByRole('dialog', { name: '导出历史' })
    .getByRole('button', { name: '关闭', exact: true })
    .click()
  await page.getByRole('button', { name: '导出历史', exact: true }).click()
  await expect(f.panel.getByRole('button', { name: '下载同一 PPTX' })).toBeVisible()
  const restored = page.waitForEvent('download')
  await f.panel.getByRole('button', { name: '下载同一 PPTX' }).click()
  const second = await restored
  await second.saveAs(info.outputPath('restored-same.pptx'))
  expect(await readFile(info.outputPath('restored-same.pptx'))).toEqual(bytes)
  f.recoverPut()
  f.loseCompletion()
  await f.panel.getByRole('button', { name: '上传并发布历史' }).click()
  await expect(f.panel.getByRole('alert')).toHaveText('发布结果未知')
  await f.panel.getByRole('button', { name: '核对发布状态' }).click()
  await expect(f.panel.getByRole('button', { name: '后台正在发布' })).toBeDisabled()
  await expect(page.getByText('正在验证文件', { exact: true })).toBeVisible()
  expect(f.creates).toHaveLength(1)
  expect(f.completions).toHaveLength(1)
  expect(f.puts).toHaveLength(2)
  expect(f.puts[0]).toEqual(bytes)
  expect(f.puts[1]).toEqual(bytes)
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(f.upload.actualSha256)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    const dialog = page.getByRole('dialog', { name: '导出历史' })
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    await page.screenshot({ path: `test-results/browser-export-${width}.png` })
  }
  f.run.state = 'completed'
  f.run.phase = 'complete'
  f.run.downloadEligible = true
  f.run.manifest = {
    input: f.run.inputSnapshot!,
    finalAssetId: f.upload.assetId!,
    finalSha256: f.upload.actualSha256!,
  }
  await f.panel.getByRole('button', { name: '核对发布状态' }).click()
  await expect(f.panel.getByText('正式历史文件已发布，可在下方记录中下载。')).toBeVisible()
  await expect(
    page
      .getByRole('dialog', { name: '导出历史' })
      .getByRole('button', { name: '下载 PPTX', exact: true })
  ).toBeEnabled()
  // 发布完成后直接回到版本选择，不需要再手动结束本次导出。
  await expect(f.panel.getByRole('button', { name: '结束本次导出' })).toHaveCount(0)
  await expect(f.panel.getByLabel('保存版本')).toBeEnabled()
  expect(f.errors).toEqual([])
})

test('受理被明确拒绝后说明原因且不再重发，可结束本次导出并重新选择版本', async ({ page }) => {
  const f = await setup(page)
  f.rejectCreate()
  await f.panel.getByRole('button', { name: '准备 PPTX', exact: true }).click()
  await expect(f.panel.getByRole('alert')).toContainText('所选保存版本不能导出')
  await expect(f.panel.getByRole('button', { name: '核对并准备原 PPTX' })).toHaveCount(0)
  await expect(f.panel.getByRole('button', { name: '上传并发布历史' })).toHaveCount(0)
  await page
    .getByRole('dialog', { name: '导出历史' })
    .getByRole('button', { name: '关闭', exact: true })
    .click()
  await page.getByRole('button', { name: '导出历史', exact: true }).click()
  // 重开后仍是可结束的终止状态，原请求不会按同一请求键再次发送。
  await expect(f.panel.getByRole('alert')).toContainText('所选保存版本不能导出')
  expect(f.creates).toHaveLength(1)
  await f.panel.getByRole('button', { name: '结束本次导出' }).click()
  await expect(f.panel.getByLabel('保存版本')).toBeEnabled()
  expect(f.errors).toEqual([])
})

test('受理未知跨页面恢复只能同键同正文，撤权清理原文件且不上传', async ({ page }) => {
  const f = await setup(page, true)
  await f.panel.getByRole('button', { name: '准备 PPTX', exact: true }).click()
  await expect(f.panel.getByRole('alert')).toHaveText('原导出受理结果未知')
  await page.reload()
  await navigate(page, '我的演示文稿')
  await page.getByRole('button', { name: '导出历史', exact: true }).click()
  await expect(f.panel.getByRole('button', { name: '核对并准备原 PPTX' })).toBeVisible()
  const downloading = page.waitForEvent('download')
  await f.panel.getByRole('button', { name: '核对并准备原 PPTX' }).click()
  await downloading
  expect(f.creates).toHaveLength(2)
  expect(f.creates[0]).toEqual(f.creates[1])
  f.deny()
  await f.panel.getByRole('button', { name: '上传并发布历史' }).click()
  await expect(f.panel.getByRole('alert')).toHaveText('导出权限已撤销')
  await expect(f.panel.getByRole('button', { name: '下载同一 PPTX' })).toHaveCount(0)
  expect(f.puts).toHaveLength(0)
  const remaining = await page.evaluate(
    async ({ ownerId, deckId }) => {
      const module = await import('/src/modules/exports/export-recovery.ts')
      return module.readExportRecovery(ownerId, deckId)
    },
    { ownerId: f.workspace.deck.ownerId, deckId: f.workspace.deck.id }
  )
  expect(remaining).toBeNull()
  expect(f.errors).toEqual([])
})
