import type { CreateDeck } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'

export interface TopicCreation {
  ownerId: string
  topic: string
  create: { key: string; body: CreateDeck }
  deckId?: string
}
export const topicCreationKey = (ownerId: string) => `aippt:topic-creation:${ownerId}`
export function readTopicCreation(ownerId: string): TopicCreation | null {
  const raw = sessionStorage.getItem(topicCreationKey(ownerId))
  if (!raw) return null
  const value = JSON.parse(raw) as TopicCreation
  const uuid = (id: unknown) =>
    typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)
  if (
    value.ownerId !== ownerId ||
    typeof value.topic !== 'string' ||
    !value.topic.trim() ||
    value.topic.length > 20_000 ||
    !uuid(value.create?.key) ||
    publicValidator.check('CreateDeck', value.create?.body).length ||
    value.create.body.origin !== 'blank' ||
    (value.deckId !== undefined && !uuid(value.deckId))
  )
    throw new Error('原主题创作记录无效，请先核对文稿与任务记录。')
  return value
}
export function saveTopicCreation(value: TopicCreation) {
  sessionStorage.setItem(topicCreationKey(value.ownerId), JSON.stringify(value))
}
export function clearTopicCreation(ownerId: string) {
  sessionStorage.removeItem(topicCreationKey(ownerId))
}
