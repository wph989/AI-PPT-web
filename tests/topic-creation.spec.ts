import { fixtureRecoveryKey, protocolResponse } from './protocol-fixture'
import { expect, test } from '@playwright/test'
import { draftFixture, draftNow } from './page-draft-fixture'

for (const scenario of ['503', '无效', '422'] as const)
  test(`主题创建${scenario}响应刷新后按受理状态恢复，会话确认后才发送生成`, async ({
    page,
  }, info) => {
    const invalid = scenario === '无效'
    const rejected = scenario === '422'
    const f = draftFixture(),
      owner = f.workspace.deck.ownerId,
      id = f.workspace.deck.id
    const topic = '为管理层制作年度经营汇报，先说明市场变化，再给出行动计划'
    const creates: { key: string; body: unknown }[] = [],
      messages: { key: string; body: { intentHint: string; target: unknown; text: string } }[] = []
    const list = (items: unknown[]) => ({
      items,
      nextCursor: null,
      totalCount: items.length,
      snapshotAt: draftNow,
    })
    f.workspace.deck.title = topic
    f.workspace.writeControl.mode = 'editable'
    f.workspace.writeControl.generationTaskId = null
    f.workspace.activeTaskIds = []
    await page.route('**/api/v1/**', async (route) => {
      const request = route.request(),
        path = new URL(request.url()).pathname.replace('/api/v1', '')
      if (path === '/me')
        return route.fulfill(
          protocolResponse({
            json: {
              user: { id: owner, displayName: '主题创作用户' },
              csrfToken: 'test',
              personalActions: [
                'deck.create',
                'deck.read',
                'authoring.read',
                'authoring.write',
                'ai.use',
                'task.read',
              ],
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
      if (path === '/workspaces') return route.fulfill(protocolResponse({ json: list([]) }))
      if (path === '/decks' && request.method() === 'POST') {
        creates.push({ key: request.headers()['idempotency-key'], body: request.postDataJSON() })
        if (rejected && creates.length === 1)
          return route.fulfill(
            protocolResponse({
              status: 422,
              json: { code: 'VALIDATION_FAILED', message: '请修改主题' },
            })
          )
        if (creates.length === 1)
          return route.fulfill(
            protocolResponse({
              status: invalid ? 201 : 503,
              json: invalid
                ? { accepted: true }
                : { code: 'UNAVAILABLE', message: '创建响应未确认' },
            })
          )
        return route.fulfill(
          protocolResponse({
            status: 201,
            json: { deck: f.workspace.deck, initializationTaskId: null },
          })
        )
      }
      if (path === '/decks') return route.fulfill(protocolResponse({ json: list([]) }))
      if (path === `/decks/${id}/workspace`)
        return route.fulfill(protocolResponse({ json: f.workspace }))
      if (path === `/decks/${id}/messages` && request.method() === 'POST') {
        messages.push({ key: request.headers()['idempotency-key'], body: request.postDataJSON() })
        return route.fulfill(
          protocolResponse({
            status: 503,
            json: { code: 'UNAVAILABLE', message: '消息受理未确认' },
          })
        )
      }
      if ([`/decks/${id}/messages`, `/decks/${id}/proposals`].includes(path))
        return route.fulfill(protocolResponse({ json: list([]) }))
      if (path === `/decks/${id}/source-policy`)
        return route.fulfill(protocolResponse({ json: f.workspace.sourcePolicy }))
      return route.fulfill(
        protocolResponse({ status: 404, json: { code: 'NOT_FOUND', message: '无夹具' } })
      )
    })
    await page.goto('/')
    await page.getByLabel('演示主题').fill(rejected ? '需要修改的主题' : topic)
    if (!invalid)
      for (const [width, height] of [
        [1440, 1000],
        [1920, 1000],
        [2560, 1000],
        [1440, 800],
      ]) {
        await page.setViewportSize({ width, height })
        await expect(page.getByRole('button', { name: '开始创作', exact: true })).toBeVisible()
        await page.screenshot({
          path: info.outputPath(`topic-entry-${width}x${height}.png`),
          animations: 'disabled',
        })
      }
    await page.getByRole('button', { name: '开始创作', exact: false }).click()
    if (rejected) {
      await expect(page.getByText('请修改主题', { exact: true })).toBeVisible()
      await page.reload()
      await expect(page.getByLabel('演示主题')).toBeEnabled()
      await page.getByLabel('演示主题').fill(topic)
      await page.getByRole('button', { name: '开始创作', exact: true }).click()
    } else {
      await expect(page.getByRole('button', { name: '核对上次创作', exact: false })).toBeEnabled()
      await page.reload()
      await expect(page.getByLabel('演示主题')).toBeDisabled()
      expect(creates).toHaveLength(1)
      await page.getByRole('button', { name: '核对上次创作', exact: false }).click()
    }
    await expect(page.getByRole('heading', { name: topic, exact: true })).toBeVisible()
    await expect(page.getByLabel('消息', { exact: true })).toHaveValue(topic)
    const handedOff = await page.evaluate(
      ({ owner, id }) => {
        const key = Object.keys(sessionStorage).find((value) =>
          value.endsWith(`:aippt:conversation:${owner}:${id}`)
        )
        return key ? JSON.parse(sessionStorage.getItem(key)!) : null
      },
      { owner, id }
    )
    expect(handedOff).not.toHaveProperty('targetPage')
    expect(handedOff).not.toHaveProperty('intent')
    await expect(page.getByLabel('本次创作方式')).toHaveCount(0)
    expect(creates).toHaveLength(2)
    if (rejected) {
      expect(creates[1].key).not.toBe(creates[0].key)
      expect(creates[1].body).toMatchObject({ title: topic })
    } else expect(creates[1]).toEqual(creates[0])
    expect(messages).toHaveLength(0)
    await page.getByLabel('消息', { exact: true }).fill(`${topic}，先生成大纲`)
    await page.getByRole('button', { name: '发送消息', exact: true }).click()
    await expect(
      page.getByText('上次消息受理结果待确认。原消息和目标已保留，核对完成后才能发送新指令。')
    ).toBeVisible()
    // 未决状态在本地落盘时已显示；请求抵达夹具后才可检查实际提交正文。
    await expect.poll(() => messages.length).toBe(1)
    expect(messages[0].body.intentHint).toBe('auto')
    expect(messages[0].body.text).toContain('先生成大纲')
    expect(messages[0].body.target).toEqual({ scope: 'deck' })
    await expect(page.getByLabel('消息', { exact: true })).toBeDisabled()
    expect(
      await page.evaluate(
        (key) => sessionStorage.getItem(key),
        fixtureRecoveryKey(`aippt:topic-creation:${owner}`)
      )
    ).toBeNull()
    if (!invalid)
      for (const width of [1440, 1920, 2560]) {
        await page.setViewportSize({ width, height: 1000 })
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true
        )
        await page.screenshot({
          path: info.outputPath(`topic-creation-${width}.png`),
          fullPage: true,
        })
      }
  })
