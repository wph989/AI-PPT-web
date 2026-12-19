import { expect, test, type Page } from '@playwright/test'
import { draftFixture, hash } from './page-draft-fixture'
import { protocolResponse } from './protocol-fixture'

const now = '2026-10-09T00:00:00Z'
const userId = '00000000-0000-4000-8000-000000000001'
const templateId = '00000000-0000-4000-8000-000000000101'
const templateVersionId = '00000000-0000-4000-8000-000000000102'

async function openGuest(page: Page) {
  const { envelope, workspace } = draftFixture()
  const sampleDoc = {
    ...workspace.documentModel,
    slideOrder: [envelope.draft.semanticPage.slideId],
    pages: [envelope.draft.semanticPage],
  }
  let authenticated = false
  const blockedGuestPrivatePaths: string[] = []

  const showcaseResponse = {
    items: [
      {
        id: workspace.deck.id,
        title: 'Q4 产品路线图汇报',
        category: '产品研发',
        summary: '来自后端公开目录的 3 页结构化示例文稿，可直接打开到本地画布编辑与导出。',
        slideCount: sampleDoc.pages.length,
        document: sampleDoc,
      },
    ],
    snapshotAt: now,
  }

  const publicTemplatesResponse = {
    items: [
      {
        id: templateId,
        name: '智创钴蓝 · 商务汇报母版',
        revision: 1,
        status: 'published',
        publishedVersionId: templateVersionId,
        ownerId: '00000000-0000-4000-8000-000000000010',
        workspaceId: null,
        visibility: 'workspace',
        catalogMetadata: { purpose: '商务汇报', style: '现代科技' },
      },
    ],
    nextCursor: null,
    totalCount: 1,
    snapshotAt: now,
  }

  const samples = [
    {
      sampleId: '00000000-0000-4000-8000-000000000201',
      prototypeId: '00000000-0000-4000-8000-000000000202',
      kind: 'original' as const,
      model: sampleDoc,
    },
  ]
  const previewBundleResponse = {
    templateVersionId,
    revision: 1,
    inputHash: hash({ templateId, templateVersionId }),
    packageHash: hash(['00000000-0000-4000-8000-000000000202']),
    bundleHash: hash(samples),
    samples,
  }

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace('/api/v1', '')

    if (path === '/public/showcase') {
      await route.fulfill(protocolResponse({ status: 200, json: showcaseResponse }))
      return
    }
    if (path === '/public/templates') {
      await route.fulfill(protocolResponse({ status: 200, json: publicTemplatesResponse }))
      return
    }
    if (path === `/public/templates/${templateVersionId}/preview`) {
      await route.fulfill(protocolResponse({ status: 200, json: previewBundleResponse }))
      return
    }
    if (path === '/auth/login-context') {
      await route.fulfill(
        protocolResponse({
          status: 200,
          json: { loginCsrfToken: 'guest-login-csrf', expiresAt: now },
        })
      )
      return
    }
    if (path === '/auth/local-login' && request.method() === 'POST') {
      authenticated = true
      await route.fulfill(
        protocolResponse({
          status: 200,
          json: { returnPath: '/' },
        })
      )
      return
    }

    if (!authenticated) {
      if (path !== '/me') blockedGuestPrivatePaths.push(path)
      await route.fulfill(
        protocolResponse({
          status: 401,
          json: { code: 'UNAUTHORIZED', message: '请先登录' },
        })
      )
      return
    }

    const emptyList = { items: [], nextCursor: null, totalCount: null, snapshotAt: now }
    if (path === '/me') {
      await route.fulfill(
        protocolResponse({
          status: 200,
          json: {
            user: { id: userId, displayName: 'SaaS 新成员' },
            csrfToken: 'test-csrf',
            personalActions: ['deck.read', 'deck.create'],
            platformActions: [],
            session: {
              createdAt: now,
              idleExpiresAt: now,
              absoluteExpiresAt: now,
              authorizationRevision: 1,
              identityCheckedAt: now,
            },
          },
        })
      )
      return
    }
    if (path === '/workspaces' || path === '/decks' || path === '/templates') {
      await route.fulfill(protocolResponse({ status: 200, json: emptyList }))
      return
    }
    await route.fulfill(protocolResponse({ status: 200, json: emptyList }))
  })

  await page.goto('/')
  await page.setViewportSize({ width: 1440, height: 1000 })
  return blockedGuestPrivatePaths
}

async function signIn(page: Page) {
  const dialog = page.getByRole('dialog').filter({ has: page.locator('#local-login-name') })
  await dialog.locator('#local-login-name').fill('demo.member')
  await dialog.locator('#local-login-password').fill('Secret123!')
  await dialog.getByRole('button', { name: '登录', exact: true }).click()
}

test('画布四角可见，鼠标登录与刷新后保留两页，关闭前确认', async ({ page }, info) => {
  await openGuest(page)
  await page.getByRole('button', { name: '空白文稿' }).click()
  const canvas = page.locator('.local-editor-workspace')
  const slide = canvas.locator('.viewport-wrapper')
  await expect(slide).toBeVisible({ timeout: 20000 })
  for (const [width, height] of [
    [1440, 800],
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    await expect
      .poll(() =>
        slide.evaluate((element) => {
          const rect = element.getBoundingClientRect()
          if (rect.width < 300 || rect.height < 160) return false
          for (let parent = element.parentElement; parent; parent = parent.parentElement) {
            const bounds = parent.getBoundingClientRect()
            const style = getComputedStyle(parent)
            if (
              style.overflowY !== 'visible' &&
              (rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1)
            )
              return false
            if (
              style.overflowX !== 'visible' &&
              (rect.left < bounds.left - 1 || rect.right > bounds.right + 1)
            )
              return false
          }
          return document.documentElement.scrollWidth <= innerWidth
        })
      )
      .toBe(true)
    await page.screenshot({ path: info.outputPath(`local-canvas-${width}x${height}.png`) })
  }
  await canvas.getByRole('button', { name: '添加幻灯片' }).click()
  const slides = canvas.locator('.thumbnail-container')
  await expect(slides).toHaveCount(2)
  await canvas.getByRole('button', { name: '登录以保存至云端与使用 AI' }).click()
  await signIn(page)
  await expect(canvas.getByRole('button', { name: '保存到云端' })).toBeEnabled()
  await expect(slides).toHaveCount(2)
  await page.reload()
  await expect(slides).toHaveCount(2)
  await canvas.getByRole('button', { name: '保存到云端' }).click()
  await expect(canvas.getByRole('heading', { name: '创建云端独立文稿' })).toBeVisible()
  await canvas.getByRole('button', { name: '返回编辑' }).click()
  await canvas.getByRole('button', { name: '添加幻灯片' }).click()
  await canvas.getByRole('button', { name: '关闭本地文稿' }).click()
  const discard = page.getByRole('alertdialog')
  await discard.getByRole('button', { name: '返回编辑' }).click()
  await expect(slides).toHaveCount(3)
  await canvas.getByRole('button', { name: '关闭本地文稿' }).click()
  await discard.getByRole('button', { name: '放弃并关闭' }).click()
  await expect(canvas).toBeHidden()
})

test('访客切页与取消示例登录保留输入，确认示例后带入主题', async ({ page }) => {
  await openGuest(page)
  const topic = page.locator('#creation-topic')
  await topic.fill('原主题\n第一节')
  await page.getByRole('button', { name: '模板库' }).click()
  await page.getByRole('button', { name: '工作台' }).click()
  await expect(topic).toHaveValue('原主题\n第一节')
  const useSample = page.getByRole('button', { name: '登录并基于此创作' })
  await useSample.click()
  await page.keyboard.press('Escape')
  await expect(useSample).toBeFocused()
  await page.reload()
  await expect(topic).toHaveValue('原主题\n第一节')
  await useSample.click()
  await signIn(page)
  await expect(topic).toHaveValue(/Q4 产品路线图汇报/)
})

test('统一工作台免登录可用本地画布与公开后端目录，触发登录平滑保留并回填主题', async ({
  page,
}, info) => {
  const blockedGuestPrivatePaths = await openGuest(page)

  // 1. 工作台免登录态与登录后共用同一套外壳，公开示例由 /public/showcase 提供
  await expect(page.getByRole('heading', { name: '创建演示文稿' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '公开示例文稿' })).toBeVisible()
  await expect(page.getByText('Q4 产品路线图汇报')).toBeVisible()
  await page.screenshot({ path: info.outputPath('unified-guest-home-1440.png'), fullPage: true })

  // 2. 无需登录即可进入真实的空白本地 PPTX 画布工作台并支持导出
  const blankBtn = page.getByRole('button', { name: '空白文稿' })
  await expect(blankBtn).toBeEnabled()
  await blankBtn.click()
  const localDialog = page.locator('.local-editor-workspace')
  await expect(localDialog).toBeVisible()
  await expect(localDialog.getByRole('button', { name: '导出 PPTX' })).toBeEnabled()
  await expect(localDialog.getByRole('button', { name: '登录以保存至云端与使用 AI' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('guest-local-canvas-1440.png'), fullPage: true })
  await localDialog.getByRole('button', { name: '关闭本地文稿' }).click()
  await expect(localDialog).toBeHidden()

  // 3. 点击后端公开示例文稿，直接在本地自由画布打开
  await page.getByRole('button', { name: '在本地画布编辑' }).first().click()
  await expect(localDialog).toBeVisible()
  await expect(localDialog.getByRole('heading', { name: 'Q4 产品路线图汇报' })).toBeVisible()
  await localDialog.getByRole('button', { name: '关闭本地文稿' }).click()
  await expect(localDialog).toBeHidden()

  // 4. 免登录浏览后端公开模板库并预览多页母版、在本地画布试用
  await page.getByRole('button', { name: '模板库' }).click()
  await expect(page.getByText('公开模板库')).toBeVisible()
  await expect(page.getByText('智创钴蓝 · 商务汇报母版')).toBeVisible()
  await page.screenshot({ path: info.outputPath('guest-templates-1440.png'), fullPage: true })
  await page.getByRole('button', { name: '在线预览', exact: true }).first().click()
  await expect(page.getByRole('button', { name: '在本地画布试用' })).toBeVisible()
  await page.getByRole('button', { name: '在本地画布试用' }).click()
  await expect(localDialog).toBeVisible()
  await localDialog.getByRole('button', { name: '关闭本地文稿' }).click()
  await expect(localDialog).toBeHidden()
  await page.getByRole('button', { name: '返回模板列表' }).click()

  // 5. 访问知识库时展示诚实引导且不发起未登录私密列表请求
  await page.getByRole('button', { name: '知识库' }).click()
  await expect(page.getByRole('button', { name: '登录并管理知识库' })).toBeVisible()
  expect(blockedGuestPrivatePaths).toEqual([])

  // 6. 回到工作台，输入创作主题并触发登录弹窗，完成后平滑恢复同一主题
  await page.getByRole('button', { name: '工作台' }).click()
  const customTopic = '2026 Q4 工业大模型质检线规划与 ROI 评估报告'
  await page.locator('#creation-topic').fill(customTopic)
  const aiLoginBtn = page.getByRole('button', { name: '登录后 AI 创作' })
  await aiLoginBtn.click()

  const authDialog = page.getByRole('dialog')
  await expect(authDialog).toBeVisible()
  await expect(authDialog.getByText('已为您暂存创作主题，登录后自动恢复')).toBeVisible()
  await expect(authDialog.getByText(customTopic)).toBeVisible()

  await page.screenshot({ path: info.outputPath('guest-login-handoff-1440.png'), fullPage: true })

  await page.keyboard.press('Escape')
  await expect(authDialog).toBeHidden()
  await expect(aiLoginBtn).toBeFocused()

  await aiLoginBtn.click()
  await authDialog.locator('#local-login-name').fill('demo.member')
  await authDialog.locator('#local-login-password').fill('Secret123!')
  await authDialog.getByRole('button', { name: '登录', exact: true }).click()

  await expect(page.locator('#workbench-title')).toBeVisible()
  await expect(page.getByText('SaaS 新成员')).toBeVisible()
  await expect(page.locator('#creation-topic')).toHaveValue(customTopic)

  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 1920, height: 1000 },
    { width: 2560, height: 1000 },
    { width: 1440, height: 800 },
  ]) {
    await page.setViewportSize(viewport)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})
