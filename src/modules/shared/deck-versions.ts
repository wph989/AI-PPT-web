import { translate } from './messages'
import type { VersionList } from '@aippt/protocol/types'
import { api } from './api'

/** 读取一份文稿的一页保存版本，每页 20 个；读到不属于这份文稿的版本视为读取失败。 */
export async function readDeckVersions(
  deckId: string,
  cursor: string | null
): Promise<VersionList> {
  const query = new URLSearchParams({ limit: '20' })
  if (cursor) query.set('cursor', cursor)
  const { data } = await api.request<VersionList>(`/decks/${deckId}/versions?${query}`, {
    schema: 'VersionList',
  })
  if (data.items.some((version) => version.deckId !== deckId))
    throw new Error(translate('历史版本与当前文稿不一致。'))
  return data
}
