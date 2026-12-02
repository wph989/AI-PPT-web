import { isUuid } from '../shared/identity'
export interface ConversationAttachment {
  assetId: string
  sourceVersionId: string
  sourceId: string
  title: string
  filename: string
  version: number
  workspaceId?: string | null
}

/** 本地标签仅用于恢复选择，访问资格和确切解析版本仍由服务端在发送/读取时核对。 */
export function restoreAttachments(value: unknown): ConversationAttachment[] {
  if (!Array.isArray(value) || value.length > 20) return []
  if (
    value.some(
      (item: ConversationAttachment) =>
        !item ||
        !isUuid(item.assetId) ||
        !isUuid(item.sourceId) ||
        !isUuid(item.sourceVersionId) ||
        typeof item.title !== 'string' ||
        typeof item.filename !== 'string' ||
        !Number.isSafeInteger(item.version) ||
        item.version < 1 ||
        (item.workspaceId !== undefined && item.workspaceId !== null && !isUuid(item.workspaceId))
    ) ||
    new Set(value.map((item: ConversationAttachment) => item.assetId)).size !== value.length
  )
    return []
  return value as ConversationAttachment[]
}
