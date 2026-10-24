import type { KnowledgeInput } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'

export interface KnowledgeCreation {
  ownerId: string
  workspaceId: string | null
  body: KnowledgeInput
  key: string
}
const prefix = 'aippt:knowledge-create:'
const storageKey = (ownerId: string, workspaceId: string | null) =>
  `${prefix}${ownerId}:${workspaceId ?? 'personal'}`
export function readKnowledgeCreation(
  ownerId: string,
  workspaceId: string | null
): KnowledgeCreation | null {
  const raw = sessionStorage.getItem(storageKey(ownerId, workspaceId))
  if (!raw) return null
  const value = JSON.parse(raw) as KnowledgeCreation
  if (
    value.ownerId !== ownerId ||
    value.workspaceId !== workspaceId ||
    value.body.workspaceId !== workspaceId ||
    !/^[a-f0-9-]{36}$/i.test(value.key) ||
    publicValidator.check('KnowledgeInput', value.body).length
  )
    throw new Error('原知识库创建记录无效，请检查浏览器存储后核对。')
  return value
}
export function saveKnowledgeCreation(value: KnowledgeCreation) {
  // 发请求前保存正文和原键，刷新后只能核对这一笔创建，避免重复建库。
  sessionStorage.setItem(storageKey(value.ownerId, value.workspaceId), JSON.stringify(value))
}
export function removeKnowledgeCreation(value: KnowledgeCreation) {
  sessionStorage.removeItem(storageKey(value.ownerId, value.workspaceId))
}
export function clearKnowledgeCreations(ownerId: string) {
  for (let i = sessionStorage.length - 1; i >= 0; i--) {
    const key = sessionStorage.key(i)
    if (key?.startsWith(`${prefix}${ownerId}:`)) sessionStorage.removeItem(key)
  }
}
