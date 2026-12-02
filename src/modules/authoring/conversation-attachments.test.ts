import { describe, expect, it } from 'vitest'
import { restoreAttachments } from './conversation-attachments'

describe('会话附件恢复', () => {
  const attachment = {
    assetId: '00000000-0000-4000-8000-000000000001',
    sourceId: '00000000-0000-4000-8000-000000000002',
    sourceVersionId: '00000000-0000-4000-8000-000000000003',
    title: '经营资料',
    filename: '经营资料.pdf',
    version: 2,
  }
  it('保留显式旧版本，不换成当前版本或重新上传身份', () => {
    expect(restoreAttachments([attachment])).toEqual([attachment])
    const teamAttachment = { ...attachment, workspaceId: '00000000-0000-4000-8000-000000000009' }
    expect(restoreAttachments([teamAttachment])).toEqual([teamAttachment])
    expect(restoreAttachments([{ ...attachment, workspaceId: null }])).toEqual([
      { ...attachment, workspaceId: null },
    ])
  })
  it('重复、畸形和超额记录不能恢复为可发送附件', () => {
    for (const value of [
      null,
      [null],
      [attachment, attachment],
      [{ ...attachment, sourceVersionId: 'invalid' }],
      [{ ...attachment, workspaceId: 'invalid' }],
      [{ ...attachment, version: 0 }],
      Array(21).fill(attachment),
    ])
      expect(restoreAttachments(value)).toEqual([])
  })
})
