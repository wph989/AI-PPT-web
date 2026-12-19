import { translate, type MessageKey } from './messages'
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import type { Deck, DeckList, DocumentModel, WorkspaceSnapshot } from '@aippt/protocol/types'
import { api, isAccessDenied } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'

type ElementKind = DocumentModel['pages'][number]['elements'][number]['kind']
const elementKindLabels: Record<ElementKind, MessageKey> = {
  text: 'task.scheduleForm.element.text',
  shape: 'task.scheduleForm.element.shape',
  connector: 'task.scheduleForm.element.connector',
  image: 'task.scheduleForm.element.image',
  table: 'task.scheduleForm.element.table',
  chart: 'task.scheduleForm.element.chart',
  group: 'task.scheduleForm.element.group',
  preserved: 'task.scheduleForm.element.preserved',
}

/** 一份文稿里可以选作定时任务目标的页面和对象，按放映顺序排列。 */
export interface DeckOutline {
  pages: { id: string; label: string; objects: { id: string; label: string }[] }[]
}
function toOutline(model: DocumentModel): DeckOutline {
  const pages = new Map(model.pages.map((page) => [page.slideId, page]))
  return {
    pages: model.slideOrder.map((id, index) => ({
      id,
      // 清单会被缓存，标签在读取时翻译，切换语言无需重新请求文稿。
      get label() {
        return translate('task.scheduleForm.pageLabel', { page: index + 1 })
      },
      objects: (pages.get(id)?.elements ?? []).map((element, position) => ({
        id: element.elementId,
        get label() {
          return translate('task.scheduleForm.objectLabel', {
            page: index + 1,
            object: position + 1,
            kind: translate(elementKindLabels[element.kind]),
          })
        },
      })),
    })),
  }
}

/**
 * 定时任务可选的目标文稿，以及各文稿的页面清单。由页面持有：换一条规则编辑时，已经读到的内容继续可用。
 * 文稿列表在第一次打开编辑器时才读。须在组件 setup 中调用。
 */
export function useScheduleDecks(canRead: () => boolean) {
  const list = useAppendList<Deck>({
    canRead,
    key: (deck) => deck.id,
    get failureText() {
      return translate('task.scheduleForm.deckListReadFailed')
    },
    dropOnFailure: isAccessDenied,
    async read(cursor) {
      const merged: Deck[] = []
      let next: string | null = cursor ?? null
      for (let pageIndex = 0; pageIndex < 10; pageIndex += 1) {
        const path = `/decks${next ? `?cursor=${encodeURIComponent(next)}` : ''}`
        const page = (await api.request<DeckList>(path, { schema: 'DeckList' })).data
        merged.push(...page.items)
        next = page.nextCursor ?? null
        if (!next) break
      }
      return { items: merged, nextCursor: next }
    },
  })
  /** 当前规则指向的列表外文稿；刷新后重新核对其可见性。 */
  const pinned = shallowRef<Deck[]>([]),
    pinning = ref(0)
  const outlines = new Map<string, Promise<DeckOutline>>(),
    /** 页面清单的缓存每作废一次加一，正在显示清单的编辑器据此重读。 */
    outlineEpoch = ref(0)
  let first: Promise<void> | null = null,
    wanted = false,
    /** 读取资格每变化一次加一：此前在途的单份文稿读取不再采用。 */
    accessEpoch = 0

  const options = computed(() => {
    const listed = new Set(list.items.value.map((deck) => deck.id))
    return [...pinned.value.filter((deck) => !listed.has(deck.id)), ...list.items.value]
  })

  /** 第一次需要文稿列表时读取；之后的调用等的是同一次读取。 */
  function ensure() {
    wanted = true
    if (!canRead()) return Promise.resolve()
    return (first ??= list.reload())
  }
  /** 从第一页重读文稿列表，读取失败后重试用。 */
  function reload() {
    accessEpoch++
    pinned.value = []
    list.clear()
    outlines.clear()
    outlineEpoch.value++
    first = list.reload()
    return first
  }
  /** 显式刷新也要核对曾经追加过的选项；用户打开编辑器前不读取文稿。 */
  function refresh() {
    return first ? reload() : Promise.resolve()
  }
  /** 确保这份文稿出现在选项里：不在已读列表中时单独读取它。读不到时不报错，选择框保留占位项。 */
  async function pin(deckId: string) {
    const epoch = accessEpoch
    await ensure()
    if (epoch !== accessEpoch || !canRead()) return
    if (options.value.some((deck) => deck.id === deckId)) return
    pinning.value++
    try {
      const deck = (await api.request<Deck>(`/decks/${deckId}`, { schema: 'Deck' })).data
      if (epoch !== accessEpoch || deck.id !== deckId) return
      if (!pinned.value.some((item) => item.id === deckId)) pinned.value = [...pinned.value, deck]
    } catch {
      // 文稿名称读不到不影响规则本身，这里不再打断编辑。
    } finally {
      pinning.value--
    }
  }
  /** 一份文稿的页面清单。同一份文稿只读一次，直到下一次刷新；读取失败不留在缓存里。 */
  function outline(deckId: string) {
    let reading = outlines.get(deckId)
    if (!reading) {
      const request = api
        .request<WorkspaceSnapshot>(`/decks/${deckId}/workspace`, { schema: 'WorkspaceSnapshot' })
        .then((result) => toOutline(result.data.documentModel))
      void request.catch(() => {
        if (outlines.get(deckId) === request) outlines.delete(deckId)
      })
      outlines.set(deckId, request)
      reading = request
    }
    return reading
  }

  watch(
    canRead,
    (allowed) => {
      accessEpoch++
      if (allowed) {
        // 之前有人要过文稿列表：资格回来后补读。
        if (wanted) void ensure()
        return
      }
      list.clear()
      pinned.value = []
      first = null
      outlines.clear()
      outlineEpoch.value++
    },
    { flush: 'sync' }
  )

  return reactive({
    options,
    busy: computed(() => list.busy.value || pinning.value > 0),
    error: list.error,
    nextCursor: list.nextCursor,
    outlineEpoch,
    ensure,
    reload,
    more: list.more,
    refresh,
    pin,
    outline,
  })
}
export type ScheduleDecks = ReturnType<typeof useScheduleDecks>
