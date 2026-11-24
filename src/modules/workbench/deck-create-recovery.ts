import { recoverySession } from '../shared/recovery-storage'
// 只存个人文稿创建的冻结请求；按账号隔离，退出后清理，避免切换身份重用请求。
export const deckCreateRecoveryKey = (ownerId: string) => `aippt:deck-create:${ownerId}`
export function clearDeckCreateRecovery(ownerId: string) {
  recoverySession.removeItem(deckCreateRecoveryKey(ownerId))
}
