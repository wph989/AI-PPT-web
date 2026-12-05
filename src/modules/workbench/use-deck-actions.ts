import { translate } from './messages'
import { computed, shallowRef, watch, type Ref } from 'vue'
import type { Deck } from '@aippt/protocol/types'
import type { MenuAction } from '@/components/ui/DropdownMenu.vue'
import { useSession } from '../identity/session'
import {
  canRunLifecycle,
  lifecycleActions,
  lifecycleLabels,
  lifecycleReconcileLabels,
  type LifecycleAction,
} from './deck-lifecycle'
import { unsettledLifecycleRequests } from './deck-lifecycle-recovery'
import type { MetadataAction } from './use-deck-metadata'

/** 列表里的一份文稿及其可用操作。卡片与表格只按它呈现，不各自推导权限。 */
export type DeckRow = {
  deck: Deck
  /** 不能打开的原因；空串表示可以打开。回收站里的文稿没有打开入口，不看这一项。 */
  openBlocked: string
  canRestore: boolean
  menu: MenuAction[]
}
type Opened<Action> = { deck: Deck; action: Action; trigger: HTMLElement }

/**
 * 文稿库里对单份文稿的操作：哪些可用、“更多”菜单的内容，以及当前打开的是哪个操作窗口。
 * 结果怎样写回列表、焦点回到哪里由页面决定。
 */
export function useDeckActions(options: {
  ownerId: string | undefined
  canRead: Ref<boolean>
  items: Ref<Deck[]>
}) {
  const session = useSession()
  const allows = (action: string) =>
    options.canRead.value && !!session.me?.personalActions.includes(action)
  const canManage = computed(() => allows('deck.manage')),
    canAuthoring = computed(() => allows('authoring.read')),
    canExportRead = computed(() => allows('export.read'))
  const canLifecycle = (deck: Deck, action: LifecycleAction) =>
    canRunLifecycle(session.me, options.ownerId, deck, action)

  const metadata = shallowRef<Opened<MetadataAction> | null>(null),
    lifecycle = shallowRef<Opened<LifecycleAction> | null>(null),
    exporting = shallowRef<{ deck: Deck; trigger: HTMLElement } | null>(null)
  /**
   * 本地留有待核对原请求的操作。存储不是响应式的：列表重读和生命周期窗口关闭时重新扫描。
   * 已执行的回收或恢复会让文稿换到另一个列表，核对入口要跟着文稿走。
   */
  const unsettled = shallowRef(new Set<string>())
  function scanUnsettled() {
    unsettled.value = options.ownerId ? unsettledLifecycleRequests(options.ownerId) : new Set()
  }
  watch(options.items, scanUnsettled, { immediate: true })

  function openMetadata(deck: Deck, action: MetadataAction, trigger: HTMLElement) {
    if (metadata.value || !canManage.value || deck.ownerId !== session.me?.user.id) return
    metadata.value = { deck, action, trigger }
  }
  function openLifecycle(deck: Deck, action: LifecycleAction, trigger: HTMLElement) {
    if (canLifecycle(deck, action)) lifecycle.value = { deck, action, trigger }
  }
  function closeLifecycle() {
    lifecycle.value = null
    scanUnsettled()
  }
  function openExports(deck: Deck, trigger: HTMLElement) {
    if (canExportRead.value && deck.status !== 'trashed') exporting.value = { deck, trigger }
  }

  function menuFor(deck: Deck): MenuAction[] {
    const trashed = deck.status === 'trashed'
    const items: MenuAction[] = []
    items.push({
      key: 'export',
      get label() {
        return translate('decks.exports')
      },
      disabled: !canExportRead.value || trashed,
    })
    if (!trashed) {
      const disabled =
        !canManage.value ||
        deck.status === 'needs_attention' ||
        deck.ownerId !== session.me?.user.id
      items.push(
        {
          key: 'metadata:rename',
          get label() {
            return translate('decks.rename')
          },
          disabled,
        },
        {
          key: 'metadata:favorite',
          label: deck.favorite ? translate('decks.unfavorite') : translate('decks.favorite'),
          disabled,
        },
        {
          key: 'metadata:archive',
          label:
            deck.status === 'archived' ? translate('decks.unarchive') : translate('decks.archive'),
          disabled,
        }
      )
    }
    // 回收站里的“恢复”是列表上的主按钮，菜单不再重复。
    const regular: LifecycleAction[] = trashed ? ['purge'] : ['version', 'copy', 'trash']
    const offered = trashed ? ['restore', ...regular] : regular
    const entries = [
      ...regular.map((action) => ({ action, label: lifecycleLabels[action] })),
      ...lifecycleActions
        .filter(
          (action) => !offered.includes(action) && unsettled.value.has(`${deck.id}:${action}`)
        )
        .map((action) => ({ action, label: lifecycleReconcileLabels[action] })),
    ]
    for (const { action, label } of entries)
      items.push({
        key: `lifecycle:${action}`,
        label,
        disabled: !canLifecycle(deck, action),
        danger: action === 'trash' || action === 'purge',
      })
    // 直接切换状态期间禁止并发操作，避免卸载尚在等待响应的保存组件。
    return metadata.value ? items.map((item) => ({ ...item, disabled: true })) : items
  }
  function selectMenu(deck: Deck, key: string, trigger: HTMLElement) {
    if (metadata.value) return
    const [group, action] = key.split(':')
    if (group === 'export') openExports(deck, trigger)
    else if (group === 'metadata') openMetadata(deck, action as MetadataAction, trigger)
    else if (group === 'lifecycle') openLifecycle(deck, action as LifecycleAction, trigger)
  }

  const rows = computed<DeckRow[]>(() =>
    options.items.value.map((deck) => ({
      deck,
      openBlocked: !canAuthoring.value
        ? translate('decks.conversationDenied')
        : deck.status === 'needs_attention'
          ? translate('decks.transitionBlocked')
          : '',
      canRestore: canLifecycle(deck, 'restore'),
      menu: menuFor(deck),
    }))
  )

  // 撤权后不能留下仍可操作的文稿快照。
  watch(options.canRead, (allowed) => {
    if (allowed) return
    metadata.value = null
    lifecycle.value = null
  })
  watch(canExportRead, (allowed) => {
    if (!allowed) exporting.value = null
  })

  return {
    canExportRead,
    canLifecycle,
    rows,
    metadata,
    lifecycle,
    exporting,
    openLifecycle,
    closeLifecycle,
    openExports,
    selectMenu,
  }
}
