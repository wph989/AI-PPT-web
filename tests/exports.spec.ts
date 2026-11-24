import { protocolResponse } from './protocol-fixture'
import { expect, test } from '@playwright/test'
import { navigate } from './navigation'
const id = '00000000-0000-4000-8000-000000000001',
  versionId = '00000000-0000-4000-8000-000000000002',
  assetId = '00000000-0000-4000-8000-000000000003',
  taskId = '00000000-0000-4000-8000-000000000004',
  now = '2026-10-11T00:00:00Z'
const deck = {
  id,
  ownerId: id,
  workspaceId: null,
  title: '年度经营分析',
  revision: 1,
  status: 'draft',
  currentVersionId: versionId,
  templateVersionId: null,
  favorite: false,
  updatedAt: now,
  trashedAt: null,
}
const frozen = {
  deckVersionId: versionId,
  templateVersionId: null,
  sourceSha256: 'a'.repeat(64),
  pageIds: [id],
  fontAssetIds: [],
  embeddedAssetIds: [],
  editorBuild: 'pptist@82ecf100',
  sourcePolicyVersion: 4,
  citationIds: [],
  exporterVersion: 'pptist@82ecf100/export-v3',
  contentRevision: 7,
  schemaVersion: 1,
  snapshotEncodingVersion: 'jcs-utf8-v1',
  mapperVersion: 'document-model-v1',
  fontMetricsVersion: 'not-recorded',
  exportOptionsVersion: 1,
  resourceManifest: [],
}
const completed = {
  id: taskId,
  taskId,
  revision: 4,
  state: 'completed',
  phase: 'complete',
  inputSnapshot: frozen,
  manifest: { input: frozen, finalAssetId: assetId, finalSha256: 'b'.repeat(64) },
  downloadEligible: true,
  error: null,
  isHistorical: true,
  source: { deckVersionId: versionId },
}
test('P10/P31导出历史的加载、下载失败保留记录、焦点与桌面布局', async ({ page }, info) => {
  let mode: 'records' | 'failure' | 'empty' = 'records',
    release: (() => void) | null = null
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === `/decks/${id}/exports`) {
      await gate
      if (mode === 'failure') {
        await route.fulfill(
          protocolResponse({
            status: 503,
            json: { code: 'UNAVAILABLE', message: '导出历史服务暂不可用' },
          })
        )
        return
      }
      await route.fulfill(
        protocolResponse({
          json: {
            items:
              mode === 'empty'
                ? []
                : [
                    completed,
                    {
                      ...completed,
                      id,
                      taskId: id,
                      state: 'waiting_browser',
                      phase: 'await_browser_file',
                      manifest: null,
                      downloadEligible: false,
                    },
                  ],
            nextCursor: null,
            totalCount: null,
            snapshotAt: now,
          },
        })
      )
      return
    }
    if (path === `/exports/${taskId}/download`) {
      await route.fulfill(
        protocolResponse({
          status: 503,
          json: { code: 'STORAGE_UNAVAILABLE', message: '文件空间暂不可用，请重试下载' },
        })
      )
      return
    }
    const data =
      path === '/me'
        ? {
            user: { id, displayName: '导出历史用户' },
            csrfToken: 'test',
            personalActions: ['deck.read', 'export.read'],
            platformActions: [],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          }
        : path === '/workspaces'
          ? { items: [], nextCursor: null, totalCount: null, snapshotAt: now }
          : path === '/decks'
            ? { items: [deck], nextCursor: null, totalCount: null, snapshotAt: now }
            : null
    await route.fulfill(
      protocolResponse({
        status: data ? 200 : 404,
        json: data ?? { code: 'NOT_FOUND', message: '无夹具' },
      })
    )
  })
  await page.goto('/')
  await navigate(page, '我的演示文稿')
  const trigger = page.getByRole('button', { name: '导出历史', exact: true })
  const exportItem = page.getByRole('button', { name: '导出历史', exact: true })
  await exportItem.click()
  const dialog = page.getByRole('dialog', { name: '导出历史' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('正在读取导出记录…')).toBeVisible()
  release!()
  await expect(dialog.getByText('已完成', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '下载 PPTX' }).last()).toBeDisabled()
  await dialog.getByRole('button', { name: '下载 PPTX' }).first().click()
  await expect(dialog.getByRole('alert')).toHaveText('文件空间暂不可用，请重试下载')
  await expect(dialog.getByText('已完成', { exact: true })).toBeVisible()
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`exports-${width}.png`) })
  }
  mode = 'failure'
  await dialog.getByRole('button', { name: '刷新历史' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('导出历史服务暂不可用')
  mode = 'empty'
  await dialog.getByRole('button', { name: '刷新历史' }).click()
  await expect(dialog.getByText('此文稿还没有导出记录。')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
})
