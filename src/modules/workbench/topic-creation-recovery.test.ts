import { clientRuntime, protocolVersion, documentRulesVersion } from '../shared/runtime-protocol'
import { recoverySession } from '../shared/recovery-storage'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearTopicCreation,
  readTopicCreation,
  readWorkbenchDraft,
  saveTopicCreation,
  topicCreationKey,
  workbenchDraftKey,
  type TopicCreation,
} from './topic-creation-recovery'

const owner = '00000000-0000-4000-8000-000000000001'
const library = { id: '00000000-0000-4000-8000-000000000002', name: '经营知识库' }
const attachment = {
  assetId: '00000000-0000-4000-8000-000000000003',
  sourceId: '00000000-0000-4000-8000-000000000004',
  sourceVersionId: '00000000-0000-4000-8000-000000000005',
  title: '经营资料',
  filename: '经营.md',
  version: 1,
}
function pending(): TopicCreation {
  return {
    ownerId: owner,
    deckId: owner,
    topic: '年度总结',
    create: { key: owner, body: { title: '年度总结', origin: 'blank' } },
    libraries: [library],
    attachments: [attachment],
    sourceRequest: {
      version: 1,
      ownerId: owner,
      deckId: owner,
      key: library.id,
      etag: '"2"',
      body: {
        mode: 'selected_only',
        knowledgeBaseIds: [library.id],
        sourceVersionIds: [attachment.sourceVersionId],
        webSearch: false,
        imageSearch: false,
        knowledgeBaseImages: false,
        priority: ['user_material'],
      },
    },
  }
}
describe('工作台草稿及未知请求恢复', () => {
  const records = new Map<string, string>()
  beforeEach(() => {
    records.clear()
    clientRuntime.observe(
      new Headers({
        'x-aippt-protocol': protocolVersion,
        'x-aippt-document-rules': documentRulesVersion,
        'x-aippt-dataset': '00000000-0000-4000-8000-000000000099',
      }),
      true
    )
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => records.get(key) ?? null,
      setItem: (key: string, value: string) => records.set(key, value),
      removeItem: (key: string) => records.delete(key),
    })
  })
  afterEach(() => vi.unstubAllGlobals())
  it('刷新保留已建文稿、原键、ETag、完整正文及显式旧版本', () => {
    const original = pending()
    saveTopicCreation(original)
    expect(readTopicCreation(owner)).toEqual(original)
    expect(readTopicCreation(library.id)).toBeNull()
  })
  it('损坏选择必须阻断恢复，不能静默丢掉来源后继续创作', () => {
    for (const change of [
      { attachments: [null] },
      { libraries: [library, library] },
      { libraries: [{ ...library, id: '-'.repeat(36) }] },
      { attachments: [attachment, { ...attachment, assetId: owner }] },
      { ownerId: library.id },
      { sourceRequest: null },
      { attachments: [] },
    ]) {
      recoverySession.setItem(topicCreationKey(owner), JSON.stringify({ ...pending(), ...change }))
      expect(() => readTopicCreation(owner)).toThrow()
    }
  })
  it('明确拒绝后可恢复修改后的选择，同时保留原文稿身份', () => {
    const original = { ...pending(), sourceRejected: true, attachments: [], libraries: [] }
    saveTopicCreation(original)
    expect(readTopicCreation(owner)).toEqual(original)
  })
  it('普通草稿按账号恢复，完成或退出只清除当前账号两类记录', () => {
    const draft = { topic: '未发送的主题', attachments: [attachment], libraries: [library] }
    recoverySession.setItem(workbenchDraftKey(owner), JSON.stringify(draft))
    recoverySession.setItem(workbenchDraftKey(library.id), JSON.stringify(draft))
    saveTopicCreation(pending())
    expect(readWorkbenchDraft(owner)).toEqual(draft)
    clearTopicCreation(owner)
    expect(readWorkbenchDraft(owner)).toBeNull()
    expect(readTopicCreation(owner)).toBeNull()
    expect(readWorkbenchDraft(library.id)).toEqual(draft)
  })
})
