import { unloadFixturePage, fixtureRecoveryKey, protocolResponse } from './protocol-fixture'
import { expect, test } from '@playwright/test'
import { chooseSelectOption, navigate, openConversation } from './navigation'
import { publicValidator } from '@aippt/protocol/validate'
import { draftFixture, draftIds } from './page-draft-fixture'
import { captureLanguageLayouts, setLanguage } from './language'

test.afterEach(unloadFixturePage)

const id = '00000000-0000-4000-8000-000000000001',
  pageId = '00000000-0000-4000-8000-000000000002',
  taskId = '00000000-0000-4000-8000-000000000003',
  now = '2026-10-11T00:00:00Z'
for (const workspaceId of [undefined, '00000000-0000-4000-8000-000000000099'])
  test(`P05${workspaceId ? '团队' : '个人'}会话恢复、目标冻结、未知受理原键核对与桌面布局`, async ({
    page,
  }, info) => {
    const deck = {
      id,
      ownerId: id,
      workspaceId: null,
      title: '年度经营汇报',
      revision: 1,
      status: 'draft',
      currentVersionId: null,
      templateVersionId: null,
      favorite: false,
      updatedAt: now,
      trashedAt: null,
    }
    const model = {
      schemaVersion: 1,
      deckId: id,
      contentRevision: 7,
      structureRevision: 2,
      environmentRevision: 3,
      pageSize: { width: 720, height: 405 },
      slideOrder: [pageId],
      pages: [
        {
          slideId: pageId,
          slideRevision: 1,
          layoutRef: null,
          background: null,
          elementOrder: [draftIds.shape],
          elements: draftFixture().envelope.draft.semanticPage.elements,
          notes: '来源：年度报告',
          sourceBindings: [],
        },
      ],
      theme: {
        themeId: id,
        templateVersionId: null,
        colors: [
          'dk1',
          'lt1',
          'dk2',
          'lt2',
          'accent1',
          'accent2',
          'accent3',
          'accent4',
          'accent5',
          'accent6',
          'hlink',
          'folHlink',
        ].map((token) => ({ token, color: { kind: 'srgb', value: '#3157D5', alpha: 1 } })),
        fonts: [
          'majorLatin',
          'minorLatin',
          'majorEastAsian',
          'minorEastAsian',
          'majorComplex',
          'minorComplex',
        ].map((token) => ({
          token,
          font: { kind: 'explicit', fontFamily: 'sans-serif', fontAssetRef: null },
        })),
      },
      templateRef: null,
      resourceManifest: [],
      fontManifest: [],
      masterBindings: [],
      layoutBindings: [],
    }
    const workspace = {
      deck,
      brief: null,
      outline: null,
      sourcePolicy: {
        deckId: id,
        version: 1,
        revision: 1,
        policy: {
          mode: 'selected_only',
          knowledgeBaseIds: [],
          sourceVersionIds: [],
          webSearch: false,
          imageSearch: false,
          priority: ['user_material'],
        },
        affectedCitationCount: 0,
      },
      activeTaskIds: [],
      activeTasksTruncated: false,
      pendingOperationIds: [],
      pendingOperationsTruncated: false,
      eventCursor: 'fixture',
      documentModel: model,
      writeControl: { mode: 'editable', controlEpoch: 0, generationTaskId: null, revision: 1 },
    }
    const task = {
      id: taskId,
      ownerId: id,
      workspaceId: null,
      deckId: id,
      capability: 'agent.execute',
      state: 'succeeded',
      revision: 4,
      planVersion: 1,
      attemptNumber: 1,
      progress: {
        phase: 'completed',
        completedUnits: 1,
        totalUnits: 1,
        message: '问答完成',
        pageProgress: null,
      },
      waitReason: null as string | null,
      checkpoint: null,
      allowedActions: [],
      resultResourceUrl: null,
      eventCursor: 'done',
      error: null,
      createdAt: now,
      updatedAt: now,
      controlEpoch: 0,
      runtimeEpoch: 0,
      handlerVersion: 'agent-execute-v1',
      inputSchemaVersion: 1,
      waitEpisode: null,
      stepsUrl: `/api/v1/tasks/${taskId}/steps`,
      scope: 'personal',
      result: null,
      controlReceipts: [],
    }
    const history = [
      {
        id: pageId,
        deckId: id,
        role: 'user',
        text: '面向管理层，解释经营数据',
        createdAt: now,
        proposal: null,
      },
    ]
    const plan = {
      deckId: id,
      taskId,
      instructionId: pageId,
      planVersion: 1,
      status: 'active',
      steps: [],
      preservedPageIds: [],
      createdAt: now,
      pendingDecisions: [] as {
        decisionId: string
        reason: string
        message: string
        options: string[]
        basisHash: string
        status: string
      }[],
    }
    expect(publicValidator.check('WorkspaceSnapshot', workspace)).toEqual([])
    const submissions: { key: string; body: unknown }[] = []
    const list = (items: unknown[]) => ({
      items,
      nextCursor: null,
      totalCount: null,
      snapshotAt: now,
    })
    await page.route('**/api/v1/**', async (route) => {
      const url = new URL(route.request().url()),
        path = url.pathname.replace('/api/v1', '')
      if (path === `/decks/${id}/messages` && route.request().method() === 'POST') {
        expect(route.request().headers()['x-workspace-id']).toBe(workspaceId)
        submissions.push({
          key: route.request().headers()['idempotency-key'],
          body: route.request().postDataJSON(),
        })
        if (submissions.length === 1 || submissions.length === 4) {
          await route.fulfill(
            protocolResponse({
              status: 503,
              json: { code: 'UNAVAILABLE', message: '受理结果尚未确认' },
            })
          )
          return
        }
        expect(submissions[1]).toEqual(submissions[0])
        if (submissions.length === 5) {
          expect(submissions[4]).toEqual(submissions[3])
          plan.pendingDecisions = []
          task.state = 'running'
        }
        history.push({
          id: taskId,
          deckId: id,
          role: 'assistant',
          text: '经营数据应结合实际来源解释。',
          createdAt: now,
          proposal: null,
        })
        await route.fulfill(
          protocolResponse({
            status: 202,
            json: {
              requestId: pageId,
              resourceId: pageId,
              messageId: pageId,
              taskId,
              statusUrl: `/api/v1/tasks/${taskId}`,
              resourceUrl: `/api/v1/messages/${pageId}`,
            },
          })
        )
        return
      }
      if (path === `/decks/${id}/plans/1`)
        expect(route.request().headers()['x-workspace-id']).toBe(workspaceId)
      if (path === `/decks/${id}/proposals`) {
        await route.fulfill(protocolResponse({ json: list([]) }))
        return
      }
      if (path === `/decks/${id}/brief` || path === `/decks/${id}/outline`) {
        const isBrief = path.endsWith('/brief')
        const revision = {
          deckId: id,
          revision: 1,
          planVersion: 1,
          content: isBrief
            ? {
                topic: '年度经营汇报',
                audience: '管理层',
                goal: '解释经营数据',
                language: 'zh-CN',
                pageCount: 1,
                tone: '专业',
                constraints: [],
              }
            : {
                pages: [
                  { clientItemId: pageId, title: '经营概览', purpose: '解释数据', points: [] },
                ],
              },
        }
        expect(
          publicValidator.check(isBrief ? 'BriefRevision' : 'OutlineRevision', revision)
        ).toEqual([])
        await route.fulfill(protocolResponse({ json: revision, headers: { etag: '"1"' } }))
        return
      }
      const data =
        path === '/me'
          ? {
              user: { id, displayName: '创作会话用户' },
              csrfToken: 'test',
              personalActions: [
                'deck.read',
                'authoring.read',
                'authoring.write',
                'ai.use',
                'task.read',
                'knowledge.read',
                'source.read',
                'asset.read',
              ],
              platformActions: [],
              session: {
                createdAt: now,
                idleExpiresAt: now,
                absoluteExpiresAt: now,
                authorizationRevision: 1,
                identityCheckedAt: now,
              },
            }
          : path === '/knowledge-bases'
            ? list([
                {
                  id: pageId,
                  name: '经营资料库',
                  revision: 1,
                  documentCount: 1,
                  ownerId: id,
                  workspaceId: workspaceId ?? null,
                  visibility: workspaceId ? 'workspace' : 'private',
                },
              ])
            : path === `/knowledge-bases/${pageId}/documents`
              ? list([
                  {
                    id: pageId,
                    knowledgeBaseId: pageId,
                    title: '经营资料',
                    revision: 2,
                    status: 'available',
                    currentVersionId: taskId,
                    indexGeneration: 0,
                    activeTaskId: null,
                    enabled: true,
                    permissionVersion: 1,
                    deletionRevision: 0,
                    excerptPolicy: null,
                    cleanupTaskId: null,
                  },
                ])
              : path === `/source-documents/${pageId}/versions`
                ? list([
                    {
                      id: id,
                      sourceId: pageId,
                      version: 1,
                      assetId: id,
                      assetName: '经营旧版.pdf',
                      state: 'ready',
                      active: false,
                      taskId: null,
                      createdAt: now,
                      parserSnapshot: null,
                      parseArtifactAssetId: pageId,
                      chunkerVersion: 'v1',
                      chunkConfigVersion: 1,
                      manifestHash: 'a'.repeat(64),
                      failure: null,
                    },
                  ])
                : path === '/workspaces'
                  ? list(
                      workspaceId
                        ? [
                            {
                              id: workspaceId,
                              name: '创作团队',
                              revision: 1,
                              actions: ['ai.use', 'knowledge.read', 'source.read', 'asset.read'],
                            },
                          ]
                        : []
                    )
                  : workspaceId && path === `/workspaces/${workspaceId}`
                    ? {
                        id: workspaceId,
                        name: '创作团队',
                        revision: 1,
                        actions: ['ai.use', 'knowledge.read', 'source.read', 'asset.read'],
                      }
                    : path === '/decks'
                      ? list([deck])
                      : path === `/decks/${id}/workspace`
                        ? workspace
                        : path === `/decks/${id}/messages`
                          ? list(history)
                          : path === `/tasks/${taskId}`
                            ? task
                            : path === `/decks/${id}/plans/1`
                              ? plan
                              : null
      await route.fulfill(
        protocolResponse({
          status: data ? 200 : 404,
          json: data ?? { code: 'NOT_FOUND', message: '无夹具' },
        })
      )
    })
    if (workspaceId)
      await page.addInitScript(
        ({ id, workspaceId, key }) => {
          if (!sessionStorage.getItem(key))
            sessionStorage.setItem(
              key,
              JSON.stringify({ templateSelection: { versionId: id, workspaceId } })
            )
        },
        { id, workspaceId, key: fixtureRecoveryKey(`aippt:conversation:${id}:${id}`) }
      )
    await page.goto('/')
    await navigate(page, '我的演示文稿')
    await openConversation(page)
    await expect(page.getByRole('heading', { name: '年度经营汇报', exact: true })).toBeVisible()
    await expect(page.getByText('面向管理层，解释经营数据', { exact: true })).toBeVisible()
    await expect(page.getByLabel('本次创作方式')).toHaveCount(0)
    await expect(page.getByRole('button', { name: '选择或上传附件', exact: true })).toBeHidden()
    await page.getByRole('button', { name: '消息附件', exact: true }).focus()
    await page.keyboard.press('Enter')
    if (workspaceId) await chooseSelectOption(page, page, '知识库范围', '创作团队')
    await chooseSelectOption(page, page, '知识库', '经营资料库')
    await page.getByRole('button', { name: '选择原件版本', exact: true }).click()
    await page.getByRole('button', { name: '附加此版本', exact: true }).click()
    await expect(page.getByText(/经营旧版.pdf · 版本 1/)).toBeVisible()
    expect(await page.locator('form form').count()).toBe(0)
    await expect(page.getByLabel('本次对话目标')).toHaveCount(0)
    await page.getByLabel('消息', { exact: true }).fill('解释第一页面向管理层的内容')
    await setLanguage(page, 'en-US')
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue(
      '解释第一页面向管理层的内容'
    )
    await expect(page.getByRole('button', { name: 'Send message', exact: true })).toBeEnabled()
    await expect(page.getByText(/经营旧版.pdf · Version 1/)).toBeVisible()
    await captureLanguageLayouts(page, info, 'authoring-en')
    await setLanguage(page, 'zh-CN')
    await page.getByRole('button', { name: '发送消息', exact: true }).click()
    await expect(page.getByRole('button', { name: '核对上次消息', exact: true })).toBeVisible()
    expect(submissions[0].body).toMatchObject({
      attachmentIds: [id],
      target: { scope: 'deck' },
      intentHint: 'auto',
      basis: {
        contentRevision: 7,
        structureRevision: 2,
        environmentRevision: 3,
        elementRevisions: [{ elementId: draftIds.shape, elementRevision: 1 }],
      },
    })
    model.contentRevision = 9
    model.pages[0].elements[0].elementRevision = 3
    await page.getByRole('button', { name: '返回工作台', exact: true }).click()
    await openConversation(page)
    await expect(page.getByLabel('消息', { exact: true })).toHaveValue('解释第一页面向管理层的内容')
    await page.reload()
    await navigate(page, '我的演示文稿')
    await openConversation(page)
    await expect(page.getByRole('button', { name: '核对上次消息', exact: true })).toBeVisible()
    await page.getByRole('button', { name: '核对上次消息', exact: true }).click()
    await expect(page.getByText('经营数据应结合实际来源解释。', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeVisible()
    expect(submissions).toHaveLength(2)
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await page.screenshot({ path: info.outputPath(`authoring-${width}.png`) })
      await page.locator('#conversation-title').scrollIntoViewIfNeeded()
      await page.screenshot({ path: info.outputPath(`authoring-heading-${width}.png`) })
    }
    await page.getByLabel('消息', { exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeDisabled()
    task.state = 'running'
    await page.reload()
    await navigate(page, '我的演示文稿')
    await openConversation(page)
    await page.getByLabel('消息', { exact: true }).fill('保留前两页，后续减少技术细节')
    await expect(page.getByRole('button', { name: '追加要求', exact: true })).toBeEnabled()
    await page.getByRole('button', { name: '追加要求', exact: true }).click()
    await expect.poll(() => submissions.length).toBe(3)
    expect(submissions[2].body).toMatchObject({
      text: '保留前两页，后续减少技术细节',
      attachmentIds: [],
    })
    task.state = 'waiting'
    task.waitReason = 'user_decision'
    plan.pendingDecisions = [
      {
        decisionId: pageId,
        reason: 'high_impact_confirmation',
        message: '是否准备替换当前页的提案？',
        options: ['保留当前页', '准备替换提案'],
        basisHash: 'b'.repeat(64),
        status: 'waiting',
      },
    ]
    expect(publicValidator.check('AgentPlanSummary', plan)).toEqual([])
    await page.reload()
    await navigate(page, '我的演示文稿')
    await openConversation(page)
    await expect(page.getByRole('region', { name: '助手待确认问题' })).toBeVisible()
    await page.getByLabel('消息', { exact: true }).fill('稍后补充的文字，不应丢失')
    for (const width of [1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1000 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      await page.screenshot({ path: info.outputPath(`decision-${width}.png`) })
    }
    await page.getByRole('button', { name: '准备替换提案', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: '核对上次消息', exact: true })).toBeVisible()
    expect(submissions[3].body).toMatchObject({
      text: '准备替换提案',
      respondsToDecisionId: pageId,
      decisionBasisHash: 'b'.repeat(64),
    })
    await page.reload()
    await navigate(page, '我的演示文稿')
    await openConversation(page)
    await page.getByRole('button', { name: '核对上次消息', exact: true }).click()
    await expect(page.getByRole('button', { name: '准备替换提案', exact: true })).toHaveCount(0)
    await expect(page.getByLabel('消息', { exact: true })).toHaveValue('稍后补充的文字，不应丢失')
    expect(submissions).toHaveLength(5)
  })
