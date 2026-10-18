export const imageSearchRecoveryKey = (ownerId: string, deckId: string) =>
  `aippt:image-search:${ownerId}:${deckId}`

export function clearImageSearchRecovery(ownerId: string) {
  const prefix = `aippt:image-search:${ownerId}:`
  for (let index = sessionStorage.length - 1; index >= 0; index--) {
    const key = sessionStorage.key(index)
    if (key?.startsWith(prefix)) sessionStorage.removeItem(key)
  }
}
