import { protocolResponse } from './protocol-fixture'
import { expect, test } from '@playwright/test'
import type { Proposal, ProposalPreview } from '@aippt/protocol/types'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import { draftFixture, draftIds, draftNow, hash } from './page-draft-fixture'
import { navigate, openConversation } from './navigation'

for (const mode of ['update', 'delete', 'reorder'] as const) {
  test(`多页${mode}提案须预览全部PPTist画面，过期确认被拒后重新核对，不拆分请求`, async ({
    page,
  }, info) => {
    test.setTimeout(90000)
    const f = draftFixture(),
      id = draftIds.deck
    f.workspace.activeTaskIds = []
    f.workspace.writeControl = {
      mode: 'editable',
      controlEpoch: 0,
      generationTaskId: null,
      revision: 1,
    }
    const first = structuredClone(f.envelope.draft.semanticPage),
      second = structuredClone(first)
    second.slideId = '00000000-0000-4000-8000-000000000012'
    second.elements[0].elementId = '00000000-0000-4000-8000-000000000015'
    second.elementOrder = [second.elements[0].elementId]
    f.workspace.documentModel.pages = [first, second]
    f.workspace.documentModel.slideOrder = [first.slideId, second.slideId]
    const model = f.workspace.documentModel
    if (mode === 'delete') {
      const third = structuredClone(second)
      third.slideId = '00000000-0000-4000-8000-000000000013'
      third.elements[0].elementId = '00000000-0000-4000-8000-000000000016'
      third.elementOrder = [third.elements[0].elementId]
      model.pages.push(third)
      model.slideOrder.push(third.slideId)
      first.sourceBindings = [
        {
          bindingId: '00000000-0000-4000-8000-000000000030',
          sourceVersionId: '00000000-0000-4000-8000-000000000031',
          sourceChunkId: null,
          kind: 'citation',
          status: 'verified',
          locator: '财报第3页',
        },
      ]
    }
    const proposal: Proposal = {
      id: '00000000-0000-4000-8000-000000000020',
      messageId: '00000000-0000-4000-8000-000000000020',
      deckId: id,
      revision: 1,
      status: 'awaiting_confirmation',
      impact: 'high',
      summary:
        mode === 'delete'
          ? '删除已选两页，保留第三页'
          : mode === 'reorder'
            ? '将第二页前移'
            : '统一调整两页卡片颜色及备注',
      target:
        mode === 'reorder'
          ? { scope: 'deck' }
          : { scope: 'page', pageIds: model.slideOrder.slice(0, 2) },
      basis: {
        contentRevision: 1,
        structureRevision: model.structureRevision,
        environmentRevision: 1,
        elementRevisions: model.pages.map((p) => ({
          elementId: p.elements[0].elementId,
          elementRevision: 1,
        })),
      },
      patches: model.pages.flatMap((p, index) => [
        {
          kind: 'patchStyle' as const,
          elementIds: [p.elements[0].elementId],
          style: {
            fill: {
              kind: 'solid' as const,
              color: { kind: 'srgb' as const, value: index ? '#367E65' : '#D4713D', alpha: 1 },
            },
          },
        },
        {
          kind: 'setNotes' as const,
          slideId: p.slideId,
          expectedSlideRevision: 1,
          notes: `第${index + 1}页更新后的演讲备注`,
        },
      ]),
      requiresConfirmation: true,
    }
    if (mode === 'delete')
      proposal.patches = [
        { kind: 'deleteSlides', slideIds: model.slideOrder.slice(0, 2), referenceRewrites: [] },
      ]
    if (mode === 'reorder')
      proposal.patches = [{ kind: 'reorderSlides', slideIds: [second.slideId], afterSlideId: null }]
    const projected = applyDocumentChanges(model, proposal.basis, proposal.patches, 'userAi').model
    let round = 0,
      applications = 0
    const requests: unknown[] = []
    const etags: string[] = []
    const list = (items: unknown[]) => ({
      items,
      nextCursor: null,
      totalCount: items.length,
      snapshotAt: draftNow,
    })
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
      if (path.endsWith('/proposal/applications')) {
        // 校验真实路由要求的GET版本回传，避免夹具掩盖缺头导致的428。
        etags.push(route.request().headers()['if-match'])
        applications++
        requests.push(route.request().postDataJSON())
        await route.fulfill(
          protocolResponse(
            applications === 1
              ? {
                  status: 409,
                  json: {
                    code: 'PAGE_PREVIEW_STALE',
                    message: '页面预览已变化，请重新核对所有候选页面后确认',
                  },
                }
              : { status: 503, json: { code: 'UNAVAILABLE', message: '核对原操作' } }
          )
        )
        return
      }
      if (path.startsWith('/document-operations/')) {
        await route.fulfill(
          protocolResponse({ status: 404, json: { code: 'NOT_FOUND', message: '未受理' } })
        )
        return
      }
      if (path.endsWith('/brief') || path.endsWith('/outline')) {
        await route.fulfill(
          protocolResponse({
            json: {
              deckId: id,
              revision: 1,
              planVersion: 1,
              content: path.endsWith('/brief')
                ? {
                    topic: '经营汇报',
                    audience: '管理团队',
                    goal: '确认重点',
                    language: 'zh-CN',
                    pageCount: 2,
                    tone: '专业',
                    constraints: [],
                  }
                : {
                    pages: [
                      {
                        clientItemId: draftIds.slide,
                        title: '关键进展',
                        purpose: '解释业务变化',
                        points: ['保留用户已确认内容'],
                      },
                    ],
                  },
            },
          })
        )
        return
      }
      if (path === `/messages/${proposal.messageId}/proposal`) {
        round++
        const preview: ProposalPreview = {
          candidateSha256: hash(round),
          environment: f.envelope.draft.environment,
          pages:
            mode === 'delete'
              ? []
              : projected.slideOrder.map((slideId) => ({
                  baselineSha256: hash(model.pages.find((p) => p.slideId === slideId)),
                  page: projected.pages.find((p) => p.slideId === slideId)!,
                })),
          ...(mode === 'update'
            ? {}
            : {
                structure: {
                  beforeSlideOrder: model.slideOrder,
                  afterSlideOrder: projected.slideOrder,
                  removedPages:
                    mode === 'delete'
                      ? model.pages.slice(0, 2).map((p) => ({ baselineSha256: hash(p), page: p }))
                      : [],
                },
              }),
        }
        await route.fulfill(
          protocolResponse({
            headers: { etag: `"proposal-preview-v${round}"` },
            json: { ...proposal, preview },
          })
        )
        return
      }
      await route.fulfill(
        protocolResponse({
          json:
            path === '/me'
              ? {
                  user: { id, displayName: '提案用户' },
                  csrfToken: 'test',
                  personalActions: ['deck.read', 'deck.edit', 'authoring.read', 'authoring.write'],
                  platformActions: [],
                  session: {
                    createdAt: draftNow,
                    idleExpiresAt: draftNow,
                    absoluteExpiresAt: draftNow,
                    authorizationRevision: 1,
                    identityCheckedAt: draftNow,
                  },
                }
              : path === '/decks'
                ? list([f.workspace.deck])
                : path.endsWith('/workspace')
                  ? f.workspace
                  : path.endsWith('/proposals')
                    ? list([proposal])
                    : list([]),
        })
      )
    })
    await page.goto('/')
    await navigate(page, '我的演示文稿')
    await openConversation(page)
    const confirm = page.getByRole('button', { name: '确认应用', exact: true })
    await expect(confirm).toBeDisabled()
    await page.getByRole('button', { name: '预览所有修改页面' }).click()
    await expect(page.getByRole('img', { name: 'PPTist 原生候选页面' })).toHaveCount(2)
    await expect(confirm).toBeEnabled()
    const previewRegion = page.getByRole('region', { name: '整组页面修改预览' })
    if (mode === 'delete') {
      await expect(previewRegion).toContainText('页面总数 3 → 1 页；删除 2 页')
      await expect(previewRegion).toContainText('删除范围：原第 1 页、原第 2 页')
      await expect(previewRegion).toContainText('应用后顺序：原第 3 页')
      await expect(previewRegion.locator('figcaption')).toHaveText([
        '将删除 · 原第 1 页',
        '将删除 · 原第 2 页',
      ])
      await previewRegion.getByText('将随本页删除的来源绑定（1 条）').click()
      await expect(previewRegion.getByText('财报第3页')).toBeVisible()
    }
    if (mode === 'reorder') {
      await expect(previewRegion).toContainText('应用后顺序：原第 2 页 → 原第 1 页')
      await expect(previewRegion.locator('figcaption')).toHaveText([
        '应用后第 1 页（原第 2 页）',
        '应用后第 2 页（原第 1 页）',
      ])
    }
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await previewRegion.evaluate((element) => {
        let parent = element.parentElement
        while (parent) {
          if (
            ['auto', 'scroll'].includes(getComputedStyle(parent).overflowY) &&
            parent.scrollHeight > parent.clientHeight
          ) {
            parent.scrollTop +=
              element.getBoundingClientRect().top - parent.getBoundingClientRect().top - 12
            break
          }
          parent = parent.parentElement
        }
      })
      await expect(previewRegion.getByRole('button', { name: '重新核对页面预览' })).toBeInViewport()
      await expect(previewRegion.locator('figcaption').first()).toBeInViewport()
      await expect(previewRegion.locator('figcaption').last()).toBeInViewport()
      await page.screenshot({ path: info.outputPath(`proposal-preview-${width}.png`) })
      await page
        .getByRole('region', { name: '整组页面修改预览' })
        .screenshot({ path: info.outputPath(`proposal-preview-group-${width}.png`) })
    }
    await confirm.click()
    await expect(page.getByRole('alert').filter({ hasText: '页面预览已变化' })).toBeVisible()
    await expect(confirm).toBeDisabled()
    await page.getByRole('button', { name: '预览所有修改页面' }).click()
    await expect(confirm).toBeEnabled()
    await confirm.click()
    await expect(page.getByRole('button', { name: '核对并完成原操作' })).toBeVisible()
    expect(applications).toBe(2)
    expect(requests.map((r) => (r as { candidateSha256: string }).candidateSha256)).toEqual([
      hash(1),
      hash(2),
    ])
    await page.reload()
    await navigate(page, '我的演示文稿')
    await openConversation(page)
    const retry = page.getByRole('button', { name: '核对并完成原操作', exact: true })
    await expect(retry).toBeEnabled()
    await retry.click()
    await expect.poll(() => applications).toBe(3)
    // 503和刷新不能把原确认版本替换成新的GET或列表版本，也不能另建操作。
    expect(requests[2]).toEqual(requests[1])
    expect(etags).toEqual([
      '"proposal-preview-v1"',
      '"proposal-preview-v2"',
      '"proposal-preview-v2"',
    ])
  })
}
