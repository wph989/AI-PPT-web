import { expect, test } from '@playwright/test'
import { draftFixture, draftIds, draftNow, hash } from './page-draft-fixture'
import { navigate } from './navigation'

for (const pageHeight of [405, 540]) {
  test(`模板卡片渲染授权版本原件（720×${pageHeight}），三档保持比例，失败与草稿不伪造封面`, async ({
    page,
  }, info) => {
    const { workspace, envelope } = draftFixture()
    const model = workspace.documentModel
    model.pageSize = { width: 720, height: pageHeight }
    model.pages = [envelope.draft.semanticPage]
    model.slideOrder = [envelope.draft.slideId]
    const templateId = '00000000-0000-4000-8000-000000000010'
    const versionId = '00000000-0000-4000-8000-000000000011'
    const draftTemplateId = '00000000-0000-4000-8000-000000000012'
    let unavailable = false
    const list = (items: unknown[]) => ({
      items,
      nextCursor: null,
      totalCount: items.length,
      snapshotAt: draftNow,
    })
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
      if (path === `/template-versions/${versionId}/preview`) {
        if (unavailable) return route.fulfill({ status: 403, json: { message: '授权已变化' } })
        return route.fulfill({
          json: {
            templateVersionId: versionId,
            revision: 1,
            inputHash: hash('input'),
            packageHash: hash('package'),
            bundleHash: hash('bundle'),
            samples: [
              { sampleId: templateId, prototypeId: draftIds.slide, kind: 'original', model },
            ],
          },
        })
      }
      const data =
        path === '/me'
          ? {
              user: { id: draftIds.deck, displayName: '模板浏览用户' },
              csrfToken: 'test',
              personalActions: ['template.read'],
              platformActions: [],
              session: {
                createdAt: draftNow,
                idleExpiresAt: draftNow,
                absoluteExpiresAt: draftNow,
                authorizationRevision: 1,
                identityCheckedAt: draftNow,
              },
            }
          : path === '/templates'
            ? list([
                {
                  id: templateId,
                  name: '真实蓝色封面',
                  ownerId: draftIds.deck,
                  workspaceId: null,
                  visibility: 'private',
                  status: 'published',
                  publishedVersionId: versionId,
                  revision: 1,
                },
                {
                  id: draftTemplateId,
                  name: '草稿封面',
                  ownerId: draftIds.deck,
                  workspaceId: null,
                  visibility: 'private',
                  status: 'draft',
                  publishedVersionId: null,
                  revision: 1,
                },
              ])
            : list([])
      return route.fulfill({ json: data })
    })
    await page.goto('/')
    await navigate(page, '模板与布局')
    const cover = page.getByLabel('真实蓝色封面的封面')
    await expect(cover.getByRole('img', { name: 'PPTist 原生候选页面' })).toBeVisible()
    await expect(page.getByLabel('草稿封面的封面')).toContainText('封面暂不可用，请查看版本')
    await expect(cover.locator('.proposal-canvas > :not(.proposal-background)')).toHaveCount(1)
    // 未开放筛选默认折叠，先按实际入口展开，才能核对控件禁用和宽屏布局。
    await page.getByText('更多筛选 · 尚未开放', { exact: true }).click()
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.evaluate(() => window.scrollTo(0, 0))
      const introduction = (await page
        .getByRole('complementary', { name: '模板与布局说明' })
        .boundingBox())!
      const browser = (await page.locator('.template-browse-heading').boundingBox())!
      const filters = (await page.locator('.template-filters').boundingBox())!
      const cards = (await page.locator('.catalog-cards').boundingBox())!
      expect(introduction.y + introduction.height).toBeLessThanOrEqual(browser.y)
      expect(browser.y + browser.height).toBeLessThan(filters.y)
      expect(filters.y + filters.height).toBeLessThan(cards.y)
      const filterRows = await page
        .locator('.template-filters select')
        .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().y))
      expect(Math.max(...filterRows) - Math.min(...filterRows)).toBeLessThanOrEqual(1)
      await expect(page.getByRole('combobox', { name: '用途', exact: true })).toBeDisabled()
      await expect(page.getByRole('combobox', { name: '模板范围', exact: true })).toBeEnabled()
      const box = (await cover.boundingBox())!
      expect(box.width).toBeLessThan(500)
      expect(Math.abs(box.width / box.height - 720 / pageHeight)).toBeLessThan(0.03)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await page.screenshot({
        path: info.outputPath(`template-cover-${width}.png`),
        fullPage: false,
      })
    }
    unavailable = true
    await page.getByRole('button', { name: '列表', exact: true }).click()
    await page.getByRole('button', { name: '卡片', exact: true }).click()
    await expect(cover.getByText('封面暂不可用，请查看版本')).toBeVisible()
    await expect(cover.getByRole('img', { name: 'PPTist 原生候选页面' })).toHaveCount(0)
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.screenshot({ path: info.outputPath('template-cover-unavailable-1440.png') })
  })
}
