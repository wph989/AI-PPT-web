import { expect, test } from '@playwright/test'
import { navigate } from './navigation'

const owner = '00000000-0000-4000-8000-000000000001',
  a = '00000000-0000-4000-8000-000000000002',
  b = '00000000-0000-4000-8000-000000000003',
  now = '2026-10-11T00:00:00Z'
const template = (id: string, name: string) => ({
  id,
  name,
  revision: 1,
  status: 'draft',
  publishedVersionId: null,
  ownerId: owner,
  workspaceId: null,
  visibility: 'private',
})

test('模板显示实际阻断报告，布局保存和验证未知请求保持原身份', async ({ page }, info) => {
  const layoutId = '00000000-0000-4000-8000-000000000004'
  let current = {
    ...version(a),
    mapping: { layouts: [{ layoutId, confirmed: false, slots: [] }] },
    mappingHash: 'a'.repeat(64),
    parserSnapshot: {
      parserId: 'pptx-package-graph',
      parserVersion: '1',
      adapterVersion: 'template-parse-v1',
      inputSha256: 'b'.repeat(64),
      configVersion: 1,
      configHash: 'c'.repeat(64),
      artifactAssetId: null,
      languageDataDigest: null,
      warnings: [],
    },
    generationReadiness: {
      state: 'blocked',
      packageHash: null,
      issues: [
        {
          code: 'UNSUPPORTED_OBJECT',
          localKey: null,
          field: 'generationPackage',
          message: '原生转换和实际渲染验证尚未完成',
        },
      ],
    },
    blockingIssueCount: 1,
  }
  let validationWrites = 0,
    key = '',
    body: unknown
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path === `/template-versions/${a}/mapping`) {
      expect(request.method()).toBe('PATCH')
      current = {
        ...current,
        revision: 2,
        mapping: request.postDataJSON(),
        mappingHash: 'd'.repeat(64),
      }
      await route.fulfill({ json: current })
      return
    }
    if (path === `/template-versions/${a}/validations`) {
      validationWrites++
      if (validationWrites === 1) {
        key = request.headers()['idempotency-key']!
        body = request.postDataJSON()
        await route.abort('failed')
        return
      }
      expect(request.headers()['idempotency-key']).toBe(key)
      expect(request.postDataJSON()).toEqual(body)
      expect(request.headers()['if-match']).toBe('"2"')
      await route.fulfill({
        status: 202,
        json: {
          requestId: owner,
          taskId: b,
          resourceId: a,
          statusUrl: `/api/v1/tasks/${b}`,
          resourceUrl: `/api/v1/template-versions/${a}`,
        },
      })
      return
    }
    const data =
      path === '/me'
        ? {
            user: { id: owner, displayName: '模板管理员' },
            csrfToken: 'test',
            personalActions: ['template.read', 'template.manage'],
            platformActions: [],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          }
        : path === '/templates'
          ? list([template(a, '经营模板')])
          : path === `/templates/${a}/versions`
            ? list([current])
            : path === `/template-versions/${a}`
              ? current
              : list([])
    await route.fulfill({ json: data })
  })
  await page.goto('/')
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '查看版本' }).click()
  await page.getByRole('button', { name: '查看报告与布局' }).click()
  await expect(page.getByText('原生转换和实际渲染验证尚未完成')).toBeVisible()
  await expect(page.getByRole('button', { name: '发布版本', exact: true })).toBeDisabled()
  await page.getByLabel('确认布局 1 的槽位语义').check()
  await page.getByRole('button', { name: '保存布局确认' }).click()
  await expect(page.getByRole('status')).toContainText('布局确认已保存')
  await page.getByRole('button', { name: '验证当前版本' }).click()
  await expect(page.getByRole('alert')).toContainText('尚未确认')
  await expect(
    page
      .getByRole('region', { name: '经营模板 · 版本' })
      .getByRole('button', { name: '关闭', exact: true })
  ).toBeDisabled()
  await page.getByRole('button', { name: '核对上次操作' }).click()
  await expect(page.getByRole('status')).toContainText('验证已受理')
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath(`template-report-${width}.png`), fullPage: true })
  }
})
const version = (id: string) => ({
  id,
  templateId: id,
  revision: 1,
  sourceAssetId: owner,
  status: 'draft',
  mapping: null,
  validationId: null,
  blockingIssueCount: 0,
  parserSnapshot: null,
  capabilityReport: null,
  contentSha256: null,
  fontManifestHash: null,
  mappingHash: null,
  generationReadiness: { state: 'preparing', packageHash: null, issues: [] },
})
const list = (items: unknown[]) => ({ items, nextCursor: null, totalCount: null, snapshotAt: now })

test('模板未知写入跨分区保留原键与正文，版本乱序及失败不展示旧结果', async ({ page }, info) => {
  let writes = 0,
    key = '',
    body: unknown,
    releaseA: (() => void) | undefined
  let aReads = 0
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (path === '/templates' && request.method() === 'POST') {
      writes++
      if (writes === 1) {
        key = request.headers()['idempotency-key']!
        body = request.postDataJSON()
      }
      expect(request.headers()['idempotency-key']).toBe(key)
      expect(request.postDataJSON()).toEqual(body)
      if (writes === 1) await route.abort('failed')
      else if (writes === 2) await route.fulfill({ status: 503, json: { message: '回执不可用' } })
      else if (writes === 3) await route.fulfill({ status: 202, json: {} })
      else
        await route.fulfill({
          status: 202,
          json: {
            requestId: owner,
            resourceId: a,
            taskId: b,
            statusUrl: `/api/v1/tasks/${b}`,
            resourceUrl: `/api/v1/templates/${a}`,
          },
        })
      return
    }
    if (path === `/templates/${a}/versions`) {
      aReads++
      if (aReads === 1)
        await new Promise<void>((resolve) => {
          releaseA = resolve
        })
      else {
        await route.fulfill({ status: 503, json: { message: '版本读取失败' } })
        return
      }
      await route.fulfill({ json: list([version(a)]) })
      return
    }
    const data =
      path === '/me'
        ? {
            user: { id: owner, displayName: '模板管理员' },
            csrfToken: 'test',
            personalActions: ['template.read', 'template.create'],
            platformActions: [],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          }
        : path === '/templates'
          ? list([template(a, '模板甲'), template(b, '模板乙')])
          : path === `/templates/${b}/versions`
            ? list([version(b)])
            : list([])
    await route.fulfill({ json: data })
  })
  await page.goto('/')
  await navigate(page, '模板与布局')
  await page.getByRole('button', { name: '＋ 导入模板' }).click()
  await page.getByLabel('模板名称').fill('新模板')
  await page.getByLabel('模板原件资产ID').fill(owner)
  await page.getByRole('button', { name: '提交验证', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('尚未确认')
  await navigate(page, '我的知识库')
  await navigate(page, '模板与布局')
  await expect(page.getByLabel('模板名称')).toBeDisabled()
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect(page.getByRole('button', { name: '提交验证', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: '核对上次请求' }).click()
  }
  await expect(page.getByRole('status')).toContainText('模板已受理')
  expect(writes).toBe(4)
  const openA = page.getByRole('row', { name: /模板甲/ }).getByRole('button', { name: '查看版本' })
  await openA.click()
  await expect(page.getByText('正在读取模板版本…')).toBeVisible()
  await expect.poll(() => Boolean(releaseA)).toBe(true)
  await page
    .getByRole('row', { name: /模板乙/ })
    .getByRole('button', { name: '查看版本' })
    .click()
  const panel = page.getByRole('region', { name: '模板乙 · 版本' })
  await expect(panel.getByRole('cell', { name: b, exact: true })).toBeVisible()
  const oldResponse = page.waitForResponse((response) =>
    response.url().includes(`/templates/${a}/versions`)
  )
  releaseA!()
  await oldResponse
  await expect(panel.getByRole('cell', { name: a, exact: true })).toHaveCount(0)
  await openA.click()
  const failed = page.getByRole('region', { name: '模板甲 · 版本' })
  await expect(failed.getByRole('alert')).toContainText('版本读取失败')
  await expect(failed.getByRole('table')).toHaveCount(0)
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: info.outputPath(`template-recovery-${width}.png`),
      fullPage: true,
    })
  }
})
