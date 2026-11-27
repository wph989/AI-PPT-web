import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '../shared/api'
import { fileSha256 } from '../shared/asset-upload'
import { templateMime } from './template-import'
import {
  canResetTemplateEdit,
  resumeTemplateEdit,
  type TemplateEditSave,
} from './template-edit-save'

afterEach(() => vi.restoreAllMocks())
async function fixture(team = false) {
  const id = '00000000-0000-4000-8000-000000000001',
    assetId = '00000000-0000-4000-8000-000000000002'
  const blob = new Blob(['saved-template'])
  const state: TemplateEditSave = {
    ownerId: id,
    templateId: id,
    sourceVersionId: id,
    blob,
    input: {
      purpose: 'template',
      filename: 'brand.pptx',
      mimeType: templateMime,
      sizeBytes: blob.size,
      sha256: await fileSha256(blob),
      visibility: team ? 'workspace' : 'private',
      workspaceId: team ? id : null,
    },
    createKey: 'upload-key',
    completeKey: 'complete-key',
    versionKey: 'version-key',
  }
  const requests: {
    path: string
    body: unknown
    key?: string
    etag?: string
    workspaceId?: string
  }[] = []
  let lost = false,
    rejected = false,
    allowed = true
  let uploadStatus = 'ready'
  const accepted = {
    requestId: id,
    resourceId: id,
    taskId: id,
    statusUrl: `/api/v1/tasks/${id}`,
    resourceUrl: `/api/v1/template-versions/${id}`,
  }
  const persist = vi.fn(() => Promise.resolve())
  vi.spyOn(api, 'request').mockImplementation(async (path, options = {}) => {
    await Promise.resolve()
    requests.push({
      path,
      body: options.body,
      key: options.idempotencyKey,
      etag: options.etag,
      workspaceId: options.workspaceId,
    })
    if (path.startsWith('/uploads'))
      return {
        data: {
          id,
          purpose: 'template',
          status: uploadStatus,
          assetId,
          actualSha256: state.input.sha256,
        },
        etag: null,
      }
    if (path.endsWith('/versions')) {
      if (lost) {
        lost = false
        throw new TypeError('回执丢失')
      }
      if (rejected) throw new ApiError(412, 'REVISION_CONFLICT', '模板已变化', null)
      return { data: accepted, etag: null }
    }
    return {
      data: { id, ownerId: id, workspaceId: team ? id : null, visibility: state.input.visibility },
      etag: '"7"',
    }
  })
  return {
    state,
    accepted,
    persist,
    requests,
    valid: () => allowed,
    terminate: (status: 'failed' | 'expired') => {
      uploadStatus = status
    },
    lose: () => {
      lost = true
    },
    reject: () => {
      rejected = true
    },
    revoke: () => {
      allowed = false
    },
  }
}

describe('模板编辑保存', () => {
  it('新原件绑定源版本，响应丢失后不重新读取修订或更换请求键', async () => {
    const f = await fixture()
    f.lose()
    await expect(resumeTemplateEdit(f.state, f.persist, f.valid, () => {})).rejects.toThrow(
      '回执丢失'
    )
    const original = structuredClone(f.state.command)
    await expect(resumeTemplateEdit(f.state, f.persist, f.valid, () => {})).resolves.toEqual(
      f.accepted
    )
    expect(f.state.command).toEqual(original)
    const writes = f.requests.filter((request) => request.path.endsWith('/versions'))
    expect(writes).toHaveLength(2)
    expect(writes[1]).toEqual(writes[0])
    expect(
      f.requests.filter((request) => request.path === `/templates/${f.state.templateId}`)
    ).toHaveLength(1)
    expect(f.state.command?.body.replacementAssetId).toBeTruthy()
  })
  it('团队原件、读取与版本写入始终携带同一工作区', async () => {
    const f = await fixture(true)
    await resumeTemplateEdit(f.state, f.persist, f.valid, () => {})
    expect(f.requests.every((request) => request.workspaceId === f.state.input.workspaceId)).toBe(
      true
    )
    expect(f.state.input.visibility).toBe('workspace')
  })
  it('明确的修订冲突停止自动重试，保留原件供用户继续调整', async () => {
    const f = await fixture()
    f.reject()
    await expect(resumeTemplateEdit(f.state, f.persist, f.valid, () => {})).rejects.toThrow(
      '模板已变化'
    )
    expect(f.state.rejected).toBe(true)
    const count = f.requests.length
    await expect(resumeTemplateEdit(f.state, f.persist, f.valid, () => {})).rejects.toThrow(
      '已被拒绝'
    )
    expect(f.requests).toHaveLength(count)
  })
  it('撤权后不上传文件或创建模板版本', async () => {
    const f = await fixture()
    f.revoke()
    await expect(resumeTemplateEdit(f.state, f.persist, f.valid, () => {})).rejects.toThrow(
      '资格已变化'
    )
    expect(f.requests).toEqual([])
  })
  it.each(['failed', 'expired'] as const)(
    '上传%s允许结束保存且保留编辑原件，恢复后仍可识别',
    async (status) => {
      const f = await fixture()
      f.terminate(status)
      await expect(resumeTemplateEdit(f.state, f.persist, f.valid, () => {})).rejects.toThrow(
        '失败或到期'
      )
      expect(canResetTemplateEdit(f.state)).toBe(true)
      expect(canResetTemplateEdit(structuredClone(f.state))).toBe(true)
      expect(f.state.blob.size).toBe(f.state.input.sizeBytes)
      expect(f.state.attempted).toBeUndefined()
      expect(f.persist).toHaveBeenCalled()
      expect(f.requests.some((request) => request.path.endsWith('/versions'))).toBe(false)
    }
  )
  it('上传终态不能丢弃此前结果未知的版本写入', async () => {
    const f = await fixture()
    f.lose()
    await expect(resumeTemplateEdit(f.state, f.persist, f.valid, () => {})).rejects.toThrow(
      '回执丢失'
    )
    const original = structuredClone(f.state.command)
    f.terminate('expired')
    f.state.uploadTerminated = true
    expect(canResetTemplateEdit(f.state)).toBe(false)
    const uploadReads = f.requests.filter((request) => request.path.startsWith('/uploads')).length
    await expect(resumeTemplateEdit(f.state, f.persist, f.valid, () => {})).resolves.toEqual(
      f.accepted
    )
    expect(f.requests.filter((request) => request.path.startsWith('/uploads'))).toHaveLength(
      uploadReads
    )
    expect(f.state.command).toEqual(original)
    expect(f.state.versionKey).toBe('version-key')
    const writes = f.requests.filter((request) => request.path.endsWith('/versions'))
    expect(writes[1]).toEqual(writes[0])
  })
})
