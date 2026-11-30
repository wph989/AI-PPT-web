// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { fixtureProtocolHeaders } from '../../../tests/protocol-fixture'
import { clientRuntime } from '../shared/runtime-protocol'
import { recoverySession } from '../shared/recovery-storage'
import { readKnowledgeCommand, removeKnowledgeCommand } from './knowledge-command-recovery'

clientRuntime.observe(new Headers(fixtureProtocolHeaders), true)
const ownerId = '00000000-0000-4000-8000-000000000001'
const knowledgeId = '00000000-0000-4000-8000-000000000002'
const workspaceId = '00000000-0000-4000-8000-000000000003'
const original = {
  key: '00000000-0000-4000-8000-000000000004',
  etag: '"3"',
  body: {
    modelId: '00000000-0000-4000-8000-000000000005',
    modelRevision: 2,
    expectedActiveGeneration: 1,
  },
}
const legacyKey = `aippt:index-rebuild:${ownerId}:${knowledgeId}`
const restore = () => readKnowledgeCommand(ownerId, knowledgeId, 'rebuild', workspaceId)
afterEach(() => {
  vi.restoreAllMocks()
  sessionStorage.clear()
})

it('迁移已校验的旧重建请求，重开后仍使用原请求身份', () => {
  recoverySession.setItem(legacyKey, JSON.stringify(original))
  const command = restore()
  expect(command).toEqual({
    ...original,
    kind: 'rebuild',
    version: 1,
    ownerId,
    knowledgeId,
    workspaceId,
  })
  expect(recoverySession.getItem(legacyKey)).toBeNull()
  expect(restore()).toEqual(command)
})

it('新键写盘失败时仍能恢复原请求，结束后不会再次接回旧记录', () => {
  recoverySession.setItem(legacyKey, JSON.stringify(original))
  vi.spyOn(recoverySession, 'setItem').mockImplementationOnce(() => {
    throw new Error('存储空间不足')
  })
  const command = restore()
  expect(command).toMatchObject(original)
  expect(recoverySession.getItem(legacyKey)).toBe(JSON.stringify(original))
  removeKnowledgeCommand(command!)
  expect(restore()).toBeNull()
})

it('损坏的旧重建请求不会写入新键', () => {
  recoverySession.setItem(legacyKey, JSON.stringify({ ...original, etag: 'invalid' }))
  expect(restore).toThrow('本地知识库操作记录无效')
  expect(recoverySession.keys()).toEqual([legacyKey])
})
