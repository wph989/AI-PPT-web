import { recoverySession } from '../shared/recovery-storage'
import type {
  DeleteSource,
  KnowledgeBase,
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
    | {
        kind: 'delete'
        etag: string
        body: DeleteSource
        snapshot: KnowledgeBase
        receipt?: SourceDeletionAccepted
      }
  )
const prefix = 'aippt:knowledge-command:'
export const knowledgeCommandKey = (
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
  kind: KnowledgeCommand['kind']
): KnowledgeCommand | null {
  const raw = recoverySession.getItem(knowledgeCommandKey(ownerId, knowledgeId, kind))
  if (!raw) return null
  const value = JSON.parse(raw) as KnowledgeCommand
  const uuid = (id: unknown) => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id)
  if (
    value.version !== 1 ||
    value.ownerId !== ownerId ||
    value.knowledgeId !== knowledgeId ||
    value.kind !== kind ||
    !uuid(value.ownerId) ||
    !uuid(value.knowledgeId) ||
    (value.workspaceId !== null && !uuid(value.workspaceId)) ||
    (value.kind === 'batch'
      ? !uuid(value.key) || publicValidator.check('SourceBatchInput', value.body).length
      : !/^"\d+"$/.test(value.etag) ||
        publicValidator.check('DeleteSource', value.body).length ||
        publicValidator.check('KnowledgeBase', value.snapshot).length ||
        value.snapshot.id !== knowledgeId ||
        value.snapshot.workspaceId !== value.workspaceId ||
        (value.receipt &&
          (publicValidator.check('SourceDeletionAccepted', value.receipt).length ||
            value.receipt.resourceId !== knowledgeId)))
  )
    throw new Error('本地知识库操作记录无效，请先检查浏览器存储。')
  return value
}
export function removeKnowledgeCommand(value: KnowledgeCommand) {
  recoverySession.removeItem(knowledgeCommandKey(value.ownerId, value.knowledgeId, value.kind))
}
export function pendingKnowledgeDeletions(
  ownerId: string,
  workspaceId: string | null
): KnowledgeBase[] {
  const result: KnowledgeBase[] = []
  for (let i = 0; i < recoverySession.length; i++) {
    const key = recoverySession.key(i)
    if (!key?.startsWith(`${prefix}${ownerId}:`) || !key.endsWith(':delete')) continue
    const id = key.slice(`${prefix}${ownerId}:`.length, -':delete'.length)
    const saved = readKnowledgeCommand(ownerId, id, 'delete')
    if (saved?.kind === 'delete' && saved.workspaceId === workspaceId) result.push(saved.snapshot)
  }
  return result
}
export function clearKnowledgeCommands(ownerId: string) {
  for (let i = recoverySession.length - 1; i >= 0; i--) {
    const key = recoverySession.key(i)
    if (key?.startsWith(`${prefix}${ownerId}:`)) recoverySession.removeItem(key)
  }
}
