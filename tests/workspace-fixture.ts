import { expect, type Page } from '@playwright/test'
import { publicValidator } from '@aippt/protocol/validate'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { protocolResponse } from './protocol-fixture'

export function briefOrOutlineFixture(path: string) {
  return path.endsWith('/brief')
    ? {
        deckId: draftIds.deck,
        revision: 1,
        planVersion: 1,
        content: {
          topic: '季度经营汇报',
          audience: '管理团队',
          goal: '梳理下一季度重点',
          language: 'zh-CN',
          pageCount: 1,
          tone: '专业',
          constraints: [],
        },
      }
    : {
        deckId: draftIds.deck,
        revision: 1,
        planVersion: 1,
        content: {
          pages: [
            {
              clientItemId: draftIds.slide,
              title: '经营进展',
              purpose: '梳理经营重点',
              points: [],
            },
          ],
        },
      }
}

export async function installWorkspace(
  page: Page,
  omitActions: string[] = [],
  extraActions: string[] = [],
  platformActions: string[] = []
) {
  const { workspace, envelope } = draftFixture()
  workspace.deck.title = '季度经营汇报 · 布局核验'
  workspace.activeTaskIds = []
  workspace.writeControl.mode = 'editable'
  workspace.writeControl.generationTaskId = null
  workspace.documentModel.pages = [envelope.draft.semanticPage]
  workspace.documentModel.slideOrder = [draftIds.slide]
  const list = (items: unknown[]) => ({
    items,
    nextCursor: null,
    totalCount: items.length,
    snapshotAt: draftNow,
  })
  const messages = Array.from({ length: 24 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 100).padStart(12, '0')}`,
    deckId: draftIds.deck,
    role: index % 2 ? 'assistant' : 'user',
    text:
      index % 2
        ? '可以围绕经营进展、关键问题与下一步计划组织这份汇报。'
        : '请帮助梳理这一页的表达重点。',
    createdAt: draftNow,
    proposal: null,
  }))
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    if (path === '/agent/capabilities') {
      const tools = omitActions.includes('deck.edit')
        ? []
        : [
            {
              id: 'presentation',
              label: '演示文稿',
              description: '制作和编辑幻灯片',
              defaultEnabled: true,
              skill: 'ppt-master',
            },
          ]
      return route.fulfill(
        protocolResponse({
          json: { tools, models: [{ id: draftIds.slide, provider: '本地测试', name: '对话模型' }] },
        })
      )
    }
    if (path.endsWith('/events'))
      return route.fulfill(protocolResponse({ contentType: 'text/event-stream', body: '' }))
    if (path.endsWith('/cover'))
      return route.fulfill(protocolResponse({ json: workspace.documentModel }))
    const body =
      path === '/me'
        ? {
            user: { id: draftIds.deck, displayName: '布局核验员' },
            csrfToken: 'layout-fixture',
            menuIds: ['home', 'templates', 'knowledge', 'tasks', 'downloads'],
            personalActions: [
              'deck.read',
              'deck.create',
              'deck.edit',
              'deck.save',
              'authoring.read',
              'authoring.write',
              'ai.use',
              'task.read',
              'source.read',
              'knowledge.read',
              'asset.read',
              'export.read',
              ...extraActions,
            ].filter((action) => !omitActions.includes(action)),
            platformActions,
            session: {
              createdAt: draftNow,
              idleExpiresAt: draftNow,
              absoluteExpiresAt: draftNow,
              authorizationRevision: 1,
              identityCheckedAt: draftNow,
            },
          }
        : path === '/decks'
          ? list([workspace.deck])
          : path.endsWith('/workspace')
            ? workspace
            : path.endsWith('/source-policy')
              ? workspace.sourcePolicy
              : path.endsWith('/brief') || path.endsWith('/outline')
                ? briefOrOutlineFixture(path)
                : path.endsWith('/messages')
                  ? list(messages)
                  : list([])
    if (path.endsWith('/brief')) expect(publicValidator.check('BriefRevision', body)).toEqual([])
    if (path.endsWith('/outline'))
      expect(publicValidator.check('OutlineRevision', body)).toEqual([])
    await route.fulfill(protocolResponse({ json: body, headers: { ETag: '"r1"' } }))
  })
  return { workspace, messages }
}
