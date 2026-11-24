import { recoverySession } from '../shared/recovery-storage'
export const imageSearchRecoveryKey = (ownerId: string, deckId: string) =>
  `aippt:image-search:${ownerId}:${deckId}`

export function clearImageSearchRecovery(ownerId: string) {
  const prefix = `aippt:image-search:${ownerId}:`
  for (let index = recoverySession.length - 1; index >= 0; index--) {
    const key = recoverySession.key(index)
    if (key?.startsWith(prefix)) recoverySession.removeItem(key)
  }
}
