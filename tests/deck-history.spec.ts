import { protocolResponse } from './protocol-fixture'
import { expect, test, type Page } from '@playwright/test'
import { publicValidator } from '@aippt/protocol/validate'
import { draftFixture, draftIds, draftNow, hash } from './page-draft-fixture'
import { chooseSelectOption, navigate } from './navigation'

async function fixture(
  page: Page,
  options: {
    unknown?: boolean
    denied?: boolean
    waiting?: boolean
    conflict?: boolean
    empty?: boolean
  } = {}
) {
  const f = draftFixture(),
    deck = {
      ...f.workspace.deck,
      status: 'draft',
      currentVersionId: '10000000-0000-4000-8000-000000000010',
    },
    owner = deck.ownerId
  const snapshot = {
    model: f.workspace.documentModel,
    brief: {
      topic: '经营汇报',
      audience: '管理层',
      goal: '说明',
      language: 'zh-CN',
      pageCount: 1,
      tone: '专业',
      constraints: [],
    },
    outline: {
      pages: [
        {
          pageId: draftIds.slide,
          clientItemId: draftIds.slide,
          title: '历史标题',
          purpose: '说明',
          points: [],
        },
      ],
    },
    sourcePolicy: {
      mode: 'selected_only',
      knowledgeBaseIds: [],
      sourceVersionIds: [],
      webSearch: false,
      knowledgeBaseImages: false,
      imageSearch: false,
      priority: ['user_material', 'knowledge', 'web'],
    },
  }
  const version = {
    id: deck.currentVersionId,
    deckId: deck.id,
    sha256: hash(snapshot),
    createdAt: draftNow,
    contentRevision: snapshot.model.contentRevision,
    schemaVersion: 1,
    snapshotEncodingVersion: 'jcs-utf8-v1',
    reason: 'manual',
    snapshot,
  }
  expect(publicValidator.check('DeckVersion', version)).toEqual([])
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: draftNow,
  })
  const calls: { key: string; etag: string; body: unknown }[] = []
  let waiting = options.waiting
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', '')
    let status = 200,
      data: unknown
    if (path === '/me')
      data = {
        user: { id: owner, displayName: '历史用户' },
        csrfToken: 'csrf',
        personalActions: [
          'deck.read',
          ...(!options.denied ? ['deck.edit', 'deck.save', 'task.read'] : []),
        ],
        platformActions: [],
        session: {
          createdAt: draftNow,
          idleExpiresAt: draftNow,
          absoluteExpiresAt: draftNow,
          authorizationRevision: 1,
          identityCheckedAt: draftNow,
        },
      }
    else if (path === '/workspaces') data = list([])
    else if (path === '/decks') data = list([deck])
    else if (path === `/decks/${deck.id}`) data = deck
    else if (path === `/decks/${deck.id}/versions`) data = list(options.empty ? [] : [version])
    else if (path === `/decks/${deck.id}/version-restorations`) {
      calls.push({
        key: request.headers()['idempotency-key'],
        etag: request.headers()['if-match'],
        body: request.postDataJSON(),
      })
      status = 202
      data = {
        requestId: draftIds.task,
        resourceId: deck.id,
        taskId: draftIds.task,
        statusUrl: `/api/v1/tasks/${draftIds.task}`,
        resourceUrl: `/api/v1/decks/${deck.id}`,
      }
      if (options.unknown && calls.length === 1) {
        status = 503
        data = { code: 'UNAVAILABLE', message: '原响应丢失' }
      }
      if (options.conflict && calls.length === 1) {
        status = 412
        data = { code: 'REVISION_CONFLICT', message: '另一窗口已更新' }
      }
    } else if (path === `/tasks/${draftIds.task}`)
      data = {
        ...f.task,
        ownerId: owner,
        capability: 'deck.restore_version',
        deckId: null,
        state: waiting ? 'waiting' : 'succeeded',
        allowedActions: [],
        waitReason: null,
      }
    else {
      status = 404
      data = { code: 'NOT_FOUND', message: path }
    }
    await route.fulfill(protocolResponse({ status, json: data }))
  })
  await page.goto('/')
  await navigate(page, '我的演示文稿')
  await page
    .getByText(deck.title, { exact: true })
    .locator('xpath=ancestor::article')
    .getByRole('button', { name: /^文稿操作：/ })
    .click()
  await page.getByRole('menuitem', { name: '历史版本', exact: true }).click()
  return {
    calls,
    version,
    owner,
    deck,
    finish: () => {
      waiting = false
    },
  }
}
test('完整版本列表、只读权限和空历史不开放恢复', async ({ page }) => {
  await fixture(page, { denied: true })
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: '历史版本' })).toBeFocused()
  await expect(dialog.getByText('当前仅可查看历史', { exact: false })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '确认恢复所选版本' })).toBeDisabled()
  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(page.getByRole('button', { name: /^文稿操作：/ })).toBeFocused()
})
test('未知恢复刷新复用原身份，等待与成功分别展示，用户确认后才写入', async ({ page }) => {
  const f = await fixture(page, { unknown: true, waiting: true })
  let dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: '确认恢复所选版本' })).toBeDisabled()
  await chooseSelectOption(page, dialog, '选择保存版本', /修订/)
  await dialog.getByLabel('已确认编辑已保存').check()
  await dialog.getByRole('button', { name: '确认恢复所选版本' }).click()
  await expect(dialog.getByRole('button', { name: '核对原请求' })).toBeVisible()
  await page.reload()
  await navigate(page, '我的演示文稿')
  await page.getByRole('button', { name: /^文稿操作：/ }).click()
  await page.getByRole('menuitem', { name: '历史版本', exact: true }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '核对原请求' }).click()
  await expect(dialog.getByText(/正在等待旧任务安全终结/)).toBeVisible()
  expect(f.calls).toHaveLength(2)
  expect(f.calls[0]).toEqual(f.calls[1])
  expect(f.calls[0].body).toEqual({ sourceVersionId: f.version.id, saveCurrentFirst: true })
  f.finish()
  await dialog.getByRole('button', { name: '核对处理状态' }).click()
  await expect(
    page.getByText('历史已恢复为新版本，恢复前内容已保留。', { exact: true })
  ).toBeVisible()
})
test('历史恢复ETag冲突保留所选版本，重新确认后才能再次发包', async ({ page }) => {
  const f = await fixture(page, { conflict: true }),
    dialog = page.getByRole('dialog')
  await chooseSelectOption(page, dialog, '选择保存版本', /修订/)
  await dialog.getByLabel('已确认编辑已保存').check()
  await dialog.getByRole('button', { name: '确认恢复所选版本' }).click()
  await expect(dialog.getByRole('alert')).toContainText('另一窗口已更新')
  expect(f.calls).toHaveLength(1)
  await expect(dialog.getByRole('combobox', { name: '选择保存版本' })).toContainText('修订')
})
test('历史版本1440/1920/2560布局无横向溢出', async ({ page }) => {
  await fixture(page)
  for (const width of [1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.screenshot({ path: `test-results/deck-history-${width}.png`, fullPage: true })
  }
})
