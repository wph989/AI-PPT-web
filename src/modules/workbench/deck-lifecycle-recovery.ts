import { recoverySession } from '../shared/recovery-storage'
export const deckLifecycleRecoveryKey = (ownerId: string, deckId: string, action: string) =>
  `aippt:deck-lifecycle:${ownerId}:${deckId}:${action}`
export function clearDeckLifecycleRecovery(ownerId: string) {
  const prefix = `aippt:deck-lifecycle:${ownerId}:`
  for (let index = recoverySession.length - 1; index >= 0; index--) {
    const key = recoverySession.key(index)
    if (key?.startsWith(prefix)) recoverySession.removeItem(key)
  }
}
