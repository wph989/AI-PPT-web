import { recoverySession } from '../shared/recovery-storage'
const prefix = 'aippt:template-catalog:'

export const templateCatalogRecoveryKey = (
  ownerId: string | undefined,
  workspaceId: string | undefined,
  templateId: string
) => `${prefix}${ownerId}:${workspaceId ?? 'personal'}:${templateId}`

export function clearTemplateCatalogRecovery(ownerId: string) {
  // 退出时清理此账号所有模板的原请求，不能只清当前面板，也不能删其他账号的隔离记录。
  for (const key of recoverySession.keys()) {
    if (key.startsWith(`${prefix}${ownerId}:`)) recoverySession.removeItem(key)
  }
}
