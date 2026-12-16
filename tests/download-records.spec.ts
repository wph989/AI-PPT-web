import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import type { ExportDownloadItem } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { checkWorkspaceFrame, navigate, selectPageSize } from './navigation'
const uuid = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`
const records: ExportDownloadItem[] = Array.from({ length: 3 }, (_, index) => ({
  id: uuid(100 + index),
  deckId: uuid(200 + index),
  deckTitle:
    index === 2
      ? '季度经营汇报与跨区域业务复盘及下一阶段协同规划'.repeat(6)
      : `季度经营汇报与跨区域业务复盘 ${index + 1}`,
  deckVersionId: uuid(300 + index),
  filename: `2026 年第 ${index + 1} 季度经营分析与行动计划.pptx`,
  sizeBytes: 45242,
  pageCount: 12 + index,
  contentRevision: 7 + index,
  publishedAt: draftNow,
  isHistorical: index === 1,
  finalAssetId: uuid(400 + index),
  finalSha256: String(index + 1).repeat(64),
  resourceWorkspaceId: index === 1 ? uuid(500) : null,
  downloadEligible: index !== 2,
}))
const list = (items: unknown[]) => ({
  items,
  nextCursor: null,
  totalCount: items.length,
  snapshotAt: draftNow,
})
async function fixture(page: Page, denied = false) {
  const { workspace } = draftFixture()
  const requests: URL[] = [],
    downloads: { path: string; workspace: string | undefined }[] = []
  let ticketMode: 'valid' | 'mismatch' | 'unsafe' | 'denied' = 'valid'
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname.replace('/api/v1', '')
    if (path === '/me')
      return route.fulfill(
        protocolResponse({
          json: {
            user: { id: draftIds.deck, displayName: '下载核验员' },
            csrfToken: 'fixture',
            personalActions: denied ? [] : ['deck.read', 'export.read', 'asset.download'],
            platformActions: [],
            session: {
              createdAt: draftNow,
              idleExpiresAt: draftNow,
              absoluteExpiresAt: draftNow,
              authorizationRevision: 1,
              identityCheckedAt: draftNow,
            },
          },
        })
      )
    if (path === '/workspaces' || path === '/decks')
      return route.fulfill(protocolResponse({ json: list([]) }))
    if (path.endsWith('/cover'))
      return route.fulfill(protocolResponse({ json: workspace.documentModel }))
    if (path === '/exports') {
      requests.push(url)
      const q = url.searchParams.get('q'),
        second = url.searchParams.has('cursor')
      const items = q === '不存在' ? [] : second ? records.slice(1) : [records[0]]
      const data = {
        ...list(items),
        totalCount: q === '不存在' ? 0 : 3,
        nextCursor: !q && !second ? 'download-next' : null,
      }
      expect(publicValidator.check('ExportDownloadList', data)).toEqual([])
      return route.fulfill(protocolResponse({ json: data }))
    }
    if (/^\/exports\/[^/]+\/download$/.test(path)) {
      downloads.push({ path, workspace: route.request().headers()['x-workspace-id'] })
      const item = records.find((item) => path.includes(item.id))!
      if (ticketMode === 'denied')
        return route.fulfill(
          protocolResponse({
            status: 403,
            json: { code: 'PERMISSION_DENIED', message: '下载权限已撤销' },
          })
        )
      return route.fulfill(
        protocolResponse({
          json: {
            url:
              ticketMode === 'unsafe' ? 'javascript:alert(1)' : `http://127.0.0.1/files/${item.id}`,
            expiresAt: draftNow,
            assetId: item.finalAssetId,
            sha256: item.finalSha256,
            filename: item.filename,
            deckVersionId: ticketMode === 'mismatch' ? uuid(999) : item.deckVersionId,
          },
        })
      )
    }
    return route.fulfill(
      protocolResponse({ status: 404, json: { code: 'NOT_FOUND', message: '未配置此资源' } })
    )
  })
  await page.goto('/#/library')
  await expect(page.getByRole('heading', { name: '创建演示文稿', exact: true })).toBeVisible()
  return {
    requests,
    downloads,
    mode: (mode: typeof ticketMode) => {
      ticketMode = mode
    },
  }
}
test('P10下载记录在空文稿页可用，搜索与游标分页独立，三档桌面列表可读', async ({ page }, info) => {
  const f = await fixture(page)
  await page.getByRole('button', { name: '下载记录', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: '下载记录', exact: true })).toBeVisible()
  await expect(page.locator('.download-filename')).toHaveText(records[0].filename)
  await expect(page.locator('.download-records')).toContainText('共 3 份文件')
  await expect(page.getByRole('button', { name: '上一页', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(page.locator('.download-filename')).toHaveCount(2)
  expect(f.requests.at(-1)!.searchParams.get('cursor')).toBe('download-next')
  await expect(
    page.getByRole('button', { name: `下载 PPTX：${records[2].filename}`, exact: true })
  ).toBeDisabled()
  for (const [width, height] of [
    [1440, 800],
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    await checkWorkspaceFrame(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect(
      page
        .getByRole('navigation', { name: '主工作区' })
        .getByRole('button', { name: '工作台', exact: true })
    ).toBeInViewport()
    const longTitle = page.locator('.download-deck-title').last()
    await expect(longTitle).toHaveAttribute('title', records[2].deckTitle)
    expect(
      await longTitle.evaluate(
        (node) =>
          node.getBoundingClientRect().height <=
          parseFloat(getComputedStyle(node).lineHeight) * 2 + 1
      )
    ).toBe(true)
    await page.screenshot({
      path: info.outputPath(`downloads-list-${width}x${height}.png`),
      fullPage: true,
    })
  }
  await page.getByRole('button', { name: '上一页', exact: true }).click()
  await expect(page.locator('.download-filename')).toHaveText(records[0].filename)
  for (const size of ['20', '50', '10']) {
    await selectPageSize(page, size)
    await expect.poll(() => f.requests.at(-1)!.searchParams.get('limit')).toBe(size)
    expect(f.requests.at(-1)!.searchParams.has('cursor')).toBe(false)
  }
  await page.getByLabel('搜索文件或文稿', { exact: true }).fill('  不存在  ')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page.getByRole('heading', { name: '没有匹配的文件' })).toBeVisible()
  expect(f.requests.at(-1)!.searchParams.get('q')).toBe('不存在')
  await page.reload()
  await expect(page.getByLabel('搜索文件或文稿', { exact: true })).toHaveValue('不存在')
  await page
    .getByRole('search', { name: '搜索下载记录' })
    .getByRole('button', { name: '清除搜索' })
    .click()
  await expect(page.locator('.download-filename')).toHaveCount(1)
  expect(f.requests.at(-1)!.searchParams.has('q')).toBe(false)
})
test('P10下载逐份绑定版本和文件，传回原团队上下文，错误后可重试', async ({ page }) => {
  const f = await fixture(page)
  await page.getByRole('button', { name: '下载记录', exact: true }).click()
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  const trigger = page.getByRole('button', {
    name: `下载 PPTX：${records[1].filename}`,
    exact: true,
  })
  for (const mode of ['mismatch', 'unsafe', 'denied'] as const) {
    f.mode(mode)
    await trigger.click()
    await expect(page.locator('.download-records').getByRole('alert')).toContainText(
      mode === 'mismatch'
        ? '下载文件与记录不一致'
        : mode === 'unsafe'
          ? '下载链接无效'
          : '下载权限已撤销'
    )
    await expect(page).toHaveURL(/#\/downloads/)
    await expect(trigger).toBeEnabled()
  }
  f.mode('valid')
  await page.route('**/files/**', (route) =>
    route.fulfill(
      protocolResponse({ contentType: 'application/octet-stream', body: 'fixture-pptx' })
    )
  )
  const downloaded = page.waitForEvent('download')
  await trigger.focus()
  await trigger.press('Enter')
  await downloaded
  await expect(page.getByRole('status')).toContainText(`已发起下载：${records[1].filename}`)
  expect(f.downloads.at(-1)!.workspace).toBe(records[1].resourceWorkspaceId)
  expect(f.downloads.at(-1)!.path).toContain(records[1].id)
})
test('P10下载列表加载、失败重读、过期游标和空文件状态分别处理', async ({ page }, info) => {
  await fixture(page)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let mode: 'busy' | 'error' | 'empty' | 'expired' | 'items' = 'busy'
  await page.route('**/api/v1/exports?**', async (route) => {
    if (mode === 'busy') await gate
    if (mode === 'error' || mode === 'expired')
      return route.fulfill(
        protocolResponse({
          status: mode === 'expired' ? 422 : 503,
          json: {
            code: mode === 'expired' ? 'CURSOR_INVALID' : 'UNAVAILABLE',
            message: mode === 'expired' ? '分页已过期' : '记录暂时不可用',
          },
        })
      )
    if (mode === 'empty') return route.fulfill(protocolResponse({ json: list([]) }))
    await route.fallback()
  })
  await page.getByRole('button', { name: '下载记录', exact: true }).click()
  await expect(page.getByText('正在读取下载记录…', { exact: true })).toBeVisible()
  mode = 'error'
  release()
  await expect(page.getByRole('alert')).toContainText('记录暂时不可用')
  mode = 'items'
  await page.getByRole('button', { name: '重新读取记录' }).click()
  await expect(page.locator('.download-filename')).toHaveCount(1)
  mode = 'expired'
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('分页已过期')
  mode = 'items'
  await page.getByRole('button', { name: '从第一页重新读取' }).click()
  await expect(page.locator('.cursor-pager')).toContainText('第 1 页')
  mode = 'empty'
  await page.getByRole('button', { name: '刷新记录' }).click()
  await expect(page.getByRole('heading', { name: '还没有已发布的文件' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('downloads-empty.png'), fullPage: true })
})
test('P10下载列表撤权丢弃迟到结果，直达无权限页不读取私有文件', async ({ page }) => {
  const f = await fixture(page, true)
  await page.goto('/#/downloads')
  await expect(
    page.getByText('当前账号没有文稿和导出历史读取权限。', { exact: true })
  ).toBeVisible()
  expect(f.requests).toHaveLength(0)
  const setActions = (actions: string[]) =>
    page.evaluate(async (value) => {
      const path = '/src/modules/identity/session.ts'
      const { useSession } = await import(path)
      useSession().me.personalActions = value
    }, actions)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/exports?**', async (route) => {
    await gate
    await route.fallback()
  })
  await setActions(['deck.read', 'export.read'])
  await expect(page.getByText('正在读取下载记录…', { exact: true })).toBeVisible()
  await setActions(['deck.read'])
  release()
  await expect(
    page.getByText('当前账号没有文稿和导出历史读取权限。', { exact: true })
  ).toBeVisible()
  await expect(page.locator('.download-filename')).toHaveCount(0)
  await navigate(page, '我的演示文稿')
  await expect(page.getByRole('button', { name: '下载记录', exact: true })).toBeDisabled()
})
