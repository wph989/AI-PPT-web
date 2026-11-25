import { recoverySession } from '../shared/recovery-storage'
export const imageSearchRecoveryKey = (ownerId: string, deckId: string) =>
  `aippt:image-search:${ownerId}:${deckId}`

export function clearImageSearchRecovery(ownerId: string) {
  const prefix = `aippt:image-search:${ownerId}:`
  for (const key of recoverySession.keys()) {
    if (key?.startsWith(prefix)) recoverySession.removeItem(key)
  }
}
