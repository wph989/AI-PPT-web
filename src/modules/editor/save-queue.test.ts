import { describe, expect, it, vi } from 'vitest'
import type {
  DocumentModel,
  DocumentOperationReceipt,
  ManualDocumentOperationInput,
  DeckVersion,
  SaveInput,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { cloneJson } from '@aippt/protocol/json'
import { diffDocumentModels } from '@aippt/protocol/diff'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import { draftFixture } from '../../../tests/page-draft-fixture'
import { ApiError } from '../shared/api'
import {
  createEditorRecovery,
  DocumentSaveQueue,
  validateEditorRecovery,
  type EditorRecovery,
} from './save-queue'

function fixture() {
  const { workspace, envelope } = draftFixture()
  workspace.writeControl.mode = 'editable'
  workspace.writeControl.generationTaskId = null
  workspace.documentModel.pages = [cloneJson(envelope.draft.semanticPage)]
  workspace.documentModel.slideOrder = [envelope.draft.slideId]
  const saved = new Map<string, DocumentOperationReceipt>(),
    sent: ManualDocumentOperationInput[] = []
  let state: EditorRecovery | null = null,
    allowed = true
  const storage = {
    save: vi.fn((next: EditorRecovery) => {
      state = cloneJson(next)
      return Promise.resolve()
    }),
  }
  const transport = {
    snapshot: vi.fn(() => Promise.resolve(cloneJson(workspace))),
    receipt: vi.fn((id: string) => {
      const receipt = saved.get(id)
      if (!receipt) throw new ApiError(404, 'NOT_FOUND', '未找到', null)
      return Promise.resolve(cloneJson(receipt))
    }),
    submit: vi.fn((command: ManualDocumentOperationInput): Promise<DocumentOperationReceipt> => {
      sent.push(cloneJson(command))
      const result = applyDocumentChanges(workspace.documentModel, command.basis, command.changes)
      workspace.documentModel = result.model
      const receipt: DocumentOperationReceipt = {
        operationId: command.operationId,
        deckId: workspace.deck.id,
        origin: 'manual',
        schemaVersion: 1,
        inputRevision: command.basis.contentRevision,
        manualContext: command.manualContext,
        confirmedAt: '2026-10-17T00:00:00Z',
        writeControl: workspace.writeControl,
        cursor: command.operationId,
        status: 'committed',
        resultRevision: result.model.contentRevision,
        structureRevision: result.model.structureRevision,
        environmentRevision: result.model.environmentRevision,
        elementRevisions: [],
        removedElementIds: result.removedElementIds,
        removedSlideIds: result.removedSlideIds,
        normalizedChanges: command.changes,
        ...(command.undoRelation ? { undoRelation: command.undoRelation } : {}),
        ruleVersion: 'document-rules.v1',
      }
      expect(publicValidator.check('DocumentOperationReceipt', receipt)).toEqual([])
      saved.set(command.operationId, cloneJson(receipt))
      return Promise.resolve(cloneJson(receipt))
    }),
    saveVersion: vi.fn((_key: string, body: SaveInput): Promise<DeckVersion> =>
      Promise.resolve({
        id: crypto.randomUUID(),
        deckId: workspace.deck.id,
        sha256: 'a'.repeat(64),
        createdAt: '2026-10-17T00:00:00Z',
        contentRevision: body.expectedContentRevision,
        schemaVersion: 1,
        snapshotEncodingVersion: 'jcs-utf8-v1',
        reason: body.reason,
        snapshot: {
          model: cloneJson(workspace.documentModel),
          brief: {
            topic: '保存验证',
            audience: '团队',
            goal: '验证',
            language: 'zh-CN',
            pageCount: 1,
            tone: '专业',
            constraints: [],
          },
          outline: {
            pages: [
              {
                clientItemId: crypto.randomUUID(),
                title: '验证页',
                purpose: '验证保存回执',
                points: [],
              },
            ],
          },
          sourcePolicy: workspace.sourcePolicy.policy,
        },
      })
    ),
  }
  const initial = createEditorRecovery(workspace.deck.ownerId, workspace.documentModel)
  const queue = new DocumentSaveQueue(initial, storage, transport, () => allowed)
  function moved(x: number, model: DocumentModel = queue.snapshot.projected) {
    const next = cloneJson(model)
    next.pages[0].elements[0].geometry.x = x
    return next
  }
  function enqueueView(edited: DocumentModel, completeSlideIds: string[]) {
    // 编辑工作区先计算差异，队列单测沿同一增量入口核对落盘和重放。
    const delta = diffDocumentModels(queue.snapshot.projected, edited, { completeSlideIds })
    return queue.enqueueChanges(delta)
  }
  return {
    queue,
    enqueueView,
    workspace,
    transport,
    storage,
    sent,
    saved,
    moved,
    state: () => state!,
    revoke: () => {
      allowed = false
    },
  }
}

describe('文稿串行保存与离线恢复', () => {
  it('容量预检失败保留草稿和原操作身份，既有未知请求不因本次未发送而重置', async () => {
    for (const alreadySent of [false, true]) {
      const f = fixture()
      await f.enqueueView(f.moved(80), f.queue.snapshot.projected.slideOrder)
      const original = f.queue.snapshot
      original.edits[0].sent = alreadySent
      const queue = new DocumentSaveQueue(original, f.storage, f.transport, () => true)
      f.transport.submit.mockRejectedValue(
        new ApiError(413, 'REQUEST_TOO_LARGE', '请求总字节数超限', null, true)
      )
      await expect(queue.flush()).rejects.toMatchObject({ code: 'REQUEST_TOO_LARGE' })
      expect(queue.snapshot.edits[0].sent).toBe(alreadySent)
      expect(queue.snapshot.edits[0].command).toEqual(original.edits[0].command)
      expect(queue.snapshot.projected).toEqual(original.projected)
      expect(f.state().edits[0].sent).toBe(alreadySent)
    }
  })
  it('受控撤销保存空意图，丢失响应刷新后核对原回执，不应用客户端旧整稿', async () => {
    const f = fixture(),
      sourceId = crypto.randomUUID()
    f.workspace.operationHistory = { undo: sourceId, redo: null }
    const submit = f.transport.submit.getMockImplementation()!
    f.transport.submit.mockImplementation(async (command) => {
      expect(command.changes).toEqual([])
      expect(command.undoRelation).toEqual({ kind: 'undo', operationId: sourceId })
      f.workspace.documentModel.pages[0].elements[0].geometry.x = 44
      await submit(command)
      f.workspace.operationHistory = { undo: null, redo: command.operationId }
      throw new ApiError(503, 'UNAVAILABLE', '响应丢失', null)
    })
    const initial = cloneJson(f.queue.snapshot.projected)
    await f.queue.enqueueHistory('undo', sourceId)
    expect(f.queue.snapshot.projected.pages[0].elements[0].geometry).toEqual(
      initial.pages[0].elements[0].geometry
    )
    await expect(f.queue.flush()).rejects.toThrow('响应丢失')
    const original = cloneJson(f.state())
    validateEditorRecovery(original, original.ownerId, original.deckId)
    const recovered = new DocumentSaveQueue(original, f.storage, f.transport, () => true)
    const actual = await recovered.flush()
    expect(actual.pages[0].elements[0].geometry.x).toBe(44)
    expect(f.transport.submit).toHaveBeenCalledTimes(1)
    expect(f.transport.receipt).toHaveBeenCalledWith(original.edits[0].command.operationId)
    expect(recovered.snapshot.edits).toHaveLength(0)
    expect(recovered.history?.redo).toBe(original.edits[0].command.operationId)
  })
  it('历史入口变化或仍有本地编辑时不创建新撤销请求', async () => {
    const f = fixture(),
      sourceId = crypto.randomUUID()
    f.workspace.operationHistory = { undo: crypto.randomUUID(), redo: null }
    await expect(f.queue.enqueueHistory('undo', sourceId)).rejects.toThrow('编辑历史已变化')
    expect(f.queue.snapshot.edits).toHaveLength(0)
    f.workspace.operationHistory.undo = sourceId
    await f.enqueueView(f.moved(80), f.queue.snapshot.projected.slideOrder)
    await expect(f.queue.enqueueHistory('undo', sourceId)).rejects.toThrow('请先核对原保存结果')
    expect(f.transport.submit).not.toHaveBeenCalled()
  })
  it('未发送的对象冲突可比较并明确放弃，读取最新稿后继续编辑', async () => {
    const f = fixture()
    await f.enqueueView(f.moved(80), f.queue.snapshot.projected.slideOrder)
    const original = f.queue.snapshot
    f.workspace.documentModel.pages[0].elements[0].geometry.x = 100
    f.workspace.documentModel.pages[0].elements[0].elementRevision++
    f.workspace.documentModel.contentRevision++
    await expect(f.queue.flush()).rejects.toThrow()
    expect(f.transport.submit).not.toHaveBeenCalled()
    expect(f.queue.conflict!.local.pages[0].elements[0].geometry.x).toBe(80)
    expect(f.queue.conflict!.server.pages[0].elements[0].geometry.x).toBe(100)
    const model = await f.queue.discardConflict(f.queue.conflict!.local)
    expect(model.pages[0].elements[0].geometry.x).toBe(100)
    expect(f.queue.snapshot.edits).toHaveLength(0)
    expect(f.queue.snapshot.clientInstanceId).not.toBe(original.clientInstanceId)
    expect(f.queue.conflict).toBeNull()
    await f.enqueueView(f.moved(105), model.slideOrder)
    await f.queue.flush()
    expect(f.workspace.documentModel.pages[0].elements[0].geometry.x).toBe(105)
    expect(f.sent).toHaveLength(1)
  })

  it('未知受理、比较后新草稿、撤权及落盘失败不能清除原编辑身份', async () => {
    const f = fixture()
    await f.enqueueView(f.moved(80), f.queue.snapshot.projected.slideOrder)
    f.transport.submit.mockRejectedValueOnce(new TypeError('结果未知'))
    await expect(f.queue.flush()).rejects.toThrow('结果未知')
    const unknown = f.queue.snapshot
    await expect(f.queue.discardConflict(unknown.projected)).rejects.toThrow()
    expect(f.queue.snapshot).toEqual(unknown)
    expect(f.queue.conflict).toBeNull()
    const g = fixture()
    await g.enqueueView(g.moved(80), g.queue.snapshot.projected.slideOrder)
    g.workspace.documentModel.pages[0].elements[0].elementRevision++
    g.workspace.documentModel.contentRevision++
    await expect(g.queue.flush()).rejects.toThrow()
    const comparison = g.queue.conflict!.local
    await g.enqueueView(g.moved(81), comparison.slideOrder)
    await expect(g.queue.discardConflict(comparison)).rejects.toThrow('草稿已变化')
    const unchanged = g.queue.snapshot
    g.storage.save.mockRejectedValueOnce(new Error('落盘失败'))
    await expect(g.queue.discardConflict(g.queue.conflict!.local)).rejects.toThrow('落盘失败')
    expect(g.queue.snapshot).toEqual(unchanged)
    g.revoke()
    await expect(g.queue.discardConflict(g.queue.conflict!.local)).rejects.toThrow('资格已变化')
    expect(g.queue.snapshot).toEqual(unchanged)
  })

  it('明确修订冲突解除旧请求，重开后使用最新修订和新键保存', async () => {
    const f = fixture()
    f.transport.saveVersion.mockImplementationOnce(() => {
      f.workspace.documentModel.contentRevision++
      throw new ApiError(409, 'SAVE_REVISION_CONFLICT', '当前内容已变化', null)
    })
    await expect(f.queue.saveVersion()).rejects.toThrow('当前内容已变化')
    const original = f.transport.saveVersion.mock.calls[0]
    expect(f.state().saveRequest).toBeUndefined()
    const resumed = new DocumentSaveQueue(f.state(), f.storage, f.transport, () => true)
    await resumed.saveVersion()
    const next = f.transport.saveVersion.mock.calls[1]
    expect(next[0]).not.toBe(original[0])
    expect(next[1].expectedContentRevision).toBe(f.workspace.documentModel.contentRevision)
  })
  it('未知服务端错误仍保留历史请求身份与修订', async () => {
    const f = fixture()
    f.transport.saveVersion.mockRejectedValueOnce(
      new ApiError(503, 'UNAVAILABLE', '稍后核对', null)
    )
    await expect(f.queue.saveVersion()).rejects.toThrow('稍后核对')
    expect(f.state().saveRequest).toMatchObject({
      key: f.transport.saveVersion.mock.calls[0][0],
      body: f.transport.saveVersion.mock.calls[0][1],
    })
  })
  it('历史保存先冲刷正文，未知版本请求恢复后保留原键和修订', async () => {
    const f = fixture()
    const complete = f.transport.saveVersion.getMockImplementation()!
    await f.enqueueView(f.moved(75), f.queue.snapshot.projected.slideOrder)
    f.transport.saveVersion.mockRejectedValueOnce(new TypeError('版本响应丢失'))
    await expect(f.queue.saveVersion()).rejects.toThrow('版本响应丢失')
    expect(f.transport.submit).toHaveBeenCalledTimes(1)
    const request = f.queue.snapshot.saveRequest!
    expect(request.body.expectedContentRevision).toBe(f.workspace.documentModel.contentRevision)
    const version = await complete(request.key, request.body)
    expect(publicValidator.check('DeckVersion', version)).toEqual([])
    f.transport.saveVersion.mockResolvedValueOnce(version)
    const resumed = new DocumentSaveQueue(f.queue.snapshot, f.storage, f.transport, () => true)
    expect(await resumed.saveVersion()).toEqual(version)
    expect(f.transport.saveVersion.mock.calls[1]).toEqual([request.key, request.body])
    expect(resumed.snapshot.saveRequest).toBeUndefined()
  })
  it('两次完整视图比较串行提交，序号与对象修订递增，不重复排队', async () => {
    const f = fixture()
    await f.enqueueView(f.moved(50), f.queue.snapshot.projected.slideOrder)
    await f.enqueueView(f.moved(80), f.queue.snapshot.projected.slideOrder)
    await f.enqueueView(f.moved(80), f.queue.snapshot.projected.slideOrder)
    expect(f.queue.snapshot.edits).toHaveLength(2)
    const one = f.queue.flush(),
      two = f.queue.flush()
    expect(one).toBe(two)
    const result = await one
    expect(result.pages[0].elements[0].geometry.x).toBe(80)
    expect(f.sent.map((command) => command.manualContext.clientSequence)).toEqual([1, 2])
    expect(f.queue.snapshot.edits).toEqual([])
    expect(f.queue.snapshot.nextSequence).toBe(3)
  })

  it('服务端已提交但响应丢失，刷新先GET原回执且不重复POST', async () => {
    const f = fixture(),
      post = f.transport.submit.getMockImplementation()!
    f.transport.submit.mockImplementationOnce(async (command) => {
      await post(command)
      throw new TypeError('断线')
    })
    await f.enqueueView(f.moved(56), f.queue.snapshot.projected.slideOrder)
    await expect(f.queue.flush()).rejects.toThrow('断线')
    const pending = f.state(),
      id = pending.edits[0].command.operationId
    const resumed = new DocumentSaveQueue(pending, f.storage, f.transport, () => true)
    await resumed.flush()
    expect(f.transport.receipt).toHaveBeenCalledWith(id)
    expect(f.transport.submit).toHaveBeenCalledTimes(1)
    expect(resumed.snapshot.edits).toEqual([])
  })

  it('发送失败且原回执404，只以原ID和原正文重试', async () => {
    const f = fixture()
    f.transport.submit.mockRejectedValueOnce(new TypeError('尚未发送'))
    await f.enqueueView(f.moved(60), f.queue.snapshot.projected.slideOrder)
    const original = f.queue.snapshot.edits[0].command
    await expect(f.queue.flush()).rejects.toThrow()
    await f.queue.flush()
    expect(f.transport.receipt).toHaveBeenCalledWith(original.operationId)
    expect(f.transport.submit.mock.calls[0][0]).toEqual(original)
    expect(f.transport.submit.mock.calls[1][0]).toEqual(original)
  })

  it('离线先保留原请求，重连目标变化时停止提交，不覆盖新稿', async () => {
    const f = fixture()
    await f.enqueueView(f.moved(61), f.queue.snapshot.projected.slideOrder)
    f.transport.snapshot.mockRejectedValueOnce(new TypeError('离线'))
    await expect(f.queue.flush()).rejects.toThrow('离线')
    expect(f.queue.snapshot.edits).toHaveLength(1)
    expect(f.transport.submit).not.toHaveBeenCalled()
    f.workspace.documentModel.pages[0].elements[0].elementRevision++
    await expect(f.queue.flush()).rejects.toThrow('对象已变化')
    expect(f.transport.submit).not.toHaveBeenCalled()
  })

  it('恢复只读时先核对已提交操作，未提交操作保持草稿', async () => {
    const f = fixture(),
      post = f.transport.submit.getMockImplementation()!
    f.transport.submit.mockImplementationOnce(async (command) => {
      await post(command)
      throw new TypeError('断线')
    })
    await f.enqueueView(f.moved(62), f.queue.snapshot.projected.slideOrder)
    await expect(f.queue.flush()).rejects.toThrow()
    f.workspace.writeControl.mode = 'generating'
    await f.queue.flush()
    expect(f.queue.snapshot.edits).toHaveLength(0)
    const g = fixture()
    await g.enqueueView(g.moved(63), g.queue.snapshot.projected.slideOrder)
    g.workspace.writeControl.mode = 'generating'
    await expect(g.queue.flush()).rejects.toThrow('正文只读')
    expect(g.transport.submit).not.toHaveBeenCalled()
  })

  it('落盘失败、撤权或错误身份回执均阻止继续保存', async () => {
    const f = fixture()
    f.storage.save.mockRejectedValueOnce(new Error('存储不足'))
    await expect(f.enqueueView(f.moved(64), f.queue.snapshot.projected.slideOrder)).rejects.toThrow(
      '存储不足'
    )
    expect(f.queue.snapshot.edits).toEqual([])
    await f.enqueueView(f.moved(65), f.queue.snapshot.projected.slideOrder)
    f.revoke()
    await expect(f.queue.flush()).rejects.toThrow('资格已变化')
    expect(f.transport.submit).not.toHaveBeenCalled()
    const g = fixture(),
      post = g.transport.submit.getMockImplementation()!
    g.transport.submit.mockImplementationOnce(async (command) => ({
      ...(await post(command)),
      deckId: crypto.randomUUID(),
    }))
    await g.enqueueView(g.moved(66), g.queue.snapshot.projected.slideOrder)
    await expect(g.queue.flush()).rejects.toThrow('回执与原操作不一致')
    expect(g.queue.snapshot.edits[0].sent).toBe(true)
  })

  it('持久拒绝回执停止后续编辑，保留完整本地投影与原操作', async () => {
    const f = fixture()
    await f.enqueueView(f.moved(67), f.queue.snapshot.projected.slideOrder)
    f.transport.submit.mockImplementationOnce((command) =>
      Promise.resolve({
        operationId: command.operationId,
        deckId: f.workspace.deck.id,
        origin: 'manual',
        schemaVersion: 1,
        inputRevision: command.basis.contentRevision,
        manualContext: command.manualContext,
        confirmedAt: '2026-10-17T00:00:00Z',
        writeControl: f.workspace.writeControl,
        cursor: command.operationId,
        status: 'rejected',
        resultRevision: null,
        error: {
          code: 'TARGET_PROTECTED',
          message: '已锁定',
          requestId: command.operationId,
          retryable: false,
        },
      })
    )
    await expect(f.queue.flush()).rejects.toThrow('已锁定')
    await expect(f.enqueueView(f.moved(68), f.queue.snapshot.projected.slideOrder)).rejects.toThrow(
      '前一保存操作已被拒绝'
    )
    expect(f.queue.snapshot.projected.pages[0].elements[0].geometry.x).toBe(67)
    expect(f.queue.snapshot.edits).toHaveLength(1)
  })

  it('原回执核对的授权错误不能被当作404重新发送', async () => {
    const f = fixture()
    await f.enqueueView(f.moved(69), f.queue.snapshot.projected.slideOrder)
    f.transport.submit.mockRejectedValueOnce(new TypeError('网络错误'))
    await expect(f.queue.flush()).rejects.toThrow()
    f.transport.receipt.mockRejectedValueOnce(new ApiError(403, 'PERMISSION_DENIED', '撤权', null))
    await expect(f.queue.flush()).rejects.toThrow('撤权')
    expect(f.transport.submit).toHaveBeenCalledTimes(1)
  })

  it('本地恢复复核账号、文稿及原序号，损坏记录不能自动发包', async () => {
    const f = fixture()
    await f.enqueueView(f.moved(70), f.queue.snapshot.projected.slideOrder)
    const state = f.state()
    expect(() => validateEditorRecovery(state, crypto.randomUUID(), state.deckId)).toThrow()
    state.edits[0].command.manualContext.clientSequence++
    expect(() => validateEditorRecovery(state, state.ownerId, state.deckId)).toThrow('序列无效')
  })
})
