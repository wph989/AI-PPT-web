import type { SourceDocument, SourcePatch } from '@aippt/protocol/types'
import { api } from '../shared/api'

const scope = (workspaceId: string | null) => (workspaceId ? { workspaceId } : {})

/** 读取一份资料的当前版本；回执里的 ETag 用于随后的条件写入。 */
export const readSource = (id: string, workspaceId: string | null) =>
  api.request<SourceDocument>(`/source-documents/${id}`, {
    ...scope(workspaceId),
    schema: 'SourceDocument',
  })

/** 按读到的 ETag 修改资料；资料在此期间有过变化时服务器以 412 拒绝。 */
export const patchSource = (
  id: string,
  workspaceId: string | null,
  etag: string,
  body: SourcePatch
) =>
  api.request<SourceDocument>(`/source-documents/${id}`, {
    ...scope(workspaceId),
    method: 'PATCH',
    schema: 'SourceDocument',
    etag,
    body,
  })
