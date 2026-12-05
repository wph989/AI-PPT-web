import { translate } from './messages'
import { isUuid } from '../shared/identity'
import { recoverySession } from '../shared/recovery-storage'
import type {
  DeleteSource,
  KnowledgeBase,
  KnowledgeRebuildInput,
  SourceBatchInput,
  SourceDeletionAccepted,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'

interface CommandBase {
  version: 1
  ownerId: string
  knowledgeId: string
  workspaceId: string | null
}
export type KnowledgeCommand = CommandBase &
  (
    | { kind: 'batch'; key: string; body: SourceBatchInput }
    | { kind: 'rebuild'; key: string; etag: string; body: KnowledgeRebuildInput }
    | {
        kind: 'delete'
        etag: string
        body: DeleteSource
        snapshot: KnowledgeBase
        receipt?: SourceDeletionAccepted
      }
  )
const prefix = 'aippt:knowledge-command:'
// 旧版未确认的重建请求保存在标签页会话中，迁移成功、请求结束或退出账号后清理。
const legacyRebuildPrefix = 'aippt:index-rebuild:'
const legacyRebuildKey = (ownerId: string, knowledgeId: string) =>
  `${legacyRebuildPrefix}${ownerId}:${knowledgeId}`
const etagPattern = /^"\d+"$/
const knowledgeCommandKey = (
  ownerId: string,
  knowledgeId: string,
  kind: KnowledgeCommand['kind']
) => `${prefix}${ownerId}:${knowledgeId}:${kind}`
export function saveKnowledgeCommand(value: KnowledgeCommand) {
  recoverySession.setItem(
    knowledgeCommandKey(value.ownerId, value.knowledgeId, value.kind),
    JSON.stringify(value)
  )
}
export function readKnowledgeCommand(
  ownerId: string,
  knowledgeId: string,
  kind: KnowledgeCommand['kind'],
  workspaceId?: string | null
): KnowledgeCommand | null {
  let raw = recoverySession.getItem(knowledgeCommandKey(ownerId, knowledgeId, kind))
  const legacy = raw === null && kind === 'rebuild' && workspaceId !== undefined
  if (legacy) raw = recoverySession.getItem(legacyRebuildKey(ownerId, knowledgeId))
  if (raw === null) return null
  let value = JSON.parse(raw) as KnowledgeCommand
  if (legacy) {
    // 旧格式的账号和库身份来自存储键，团队范围取自本次已授权读取的同一知识库。
    value = { ...value, version: 1, kind, ownerId, knowledgeId, workspaceId } as KnowledgeCommand
  }
  if (
    value.version !== 1 ||
    value.ownerId !== ownerId ||
    value.knowledgeId !== knowledgeId ||
    value.kind !== kind ||
    !isUuid(value.ownerId) ||
    !isUuid(value.knowledgeId) ||
    (value.workspaceId !== null && !isUuid(value.workspaceId)) ||
    (value.kind === 'batch'
      ? !isUuid(value.key) || publicValidator.check('SourceBatchInput', value.body).length
      : value.kind === 'rebuild'
        ? !isUuid(value.key) ||
          !etagPattern.test(value.etag) ||
          publicValidator.check('KnowledgeRebuildInput', value.body).length
        : !etagPattern.test(value.etag) ||
          publicValidator.check('DeleteSource', value.body).length ||
          publicValidator.check('KnowledgeBase', value.snapshot).length ||
          value.snapshot.id !== knowledgeId ||
          value.snapshot.workspaceId !== value.workspaceId ||
          (value.receipt &&
            (publicValidator.check('SourceDeletionAccepted', value.receipt).length ||
              value.receipt.resourceId !== knowledgeId)))
  )
    throw new Error(translate('knowledge.detail.invalidKnowledgeRecord'))
  if (legacy) {
    try {
      saveKnowledgeCommand(value)
      recoverySession.removeItem(legacyRebuildKey(ownerId, knowledgeId))
    } catch {
      // 配额不足时旧记录仍可恢复；本次核对直接使用刚刚校验过的原请求。
    }
  }
  return value
}
export function removeKnowledgeCommand(
  value: Pick<KnowledgeCommand, 'ownerId' | 'knowledgeId' | 'kind'>
) {
  if (value.kind === 'rebuild')
    recoverySession.removeItem(legacyRebuildKey(value.ownerId, value.knowledgeId))
  recoverySession.removeItem(knowledgeCommandKey(value.ownerId, value.knowledgeId, value.kind))
}
export function pendingKnowledgeDeletions(
  ownerId: string,
  workspaceId: string | null
): KnowledgeBase[] {
  const result: KnowledgeBase[] = []
  for (const key of recoverySession.keys()) {
    if (!key?.startsWith(`${prefix}${ownerId}:`) || !key.endsWith(':delete')) continue
    const id = key.slice(`${prefix}${ownerId}:`.length, -':delete'.length)
    const saved = readKnowledgeCommand(ownerId, id, 'delete')
    if (saved?.kind === 'delete' && saved.workspaceId === workspaceId) result.push(saved.snapshot)
  }
  return result
}
export function clearKnowledgeCommands(ownerId: string) {
  for (const key of recoverySession.keys()) {
    if (
      key.startsWith(`${prefix}${ownerId}:`) ||
      key.startsWith(`${legacyRebuildPrefix}${ownerId}:`)
    )
      recoverySession.removeItem(key)
  }
}
