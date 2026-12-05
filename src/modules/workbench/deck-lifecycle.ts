import { translate } from './messages'
import type { Deck, Me } from '@aippt/protocol/types'

/** 文稿生命周期操作。菜单、操作窗口、权限判定和恢复存储都以这里为准。 */
export type LifecycleAction = 'copy' | 'trash' | 'restore' | 'version' | 'purge'
export const lifecycleActions: readonly LifecycleAction[] = [
  'copy',
  'trash',
  'restore',
  'version',
  'purge',
]

/** 操作名称：菜单项与窗口标题共用。 */
export const lifecycleLabels: Record<LifecycleAction, string> = {
  get copy() {
    return translate('decks.copy')
  },
  get trash() {
    return translate('decks.trash')
  },
  get restore() {
    return translate('decks.restore')
  },
  get version() {
    return translate('decks.versions')
  },
  get purge() {
    return translate('decks.purge')
  },
}
/** 原请求结果待核对时的入口名称。 */
export const lifecycleReconcileLabels: Record<LifecycleAction, string> = {
  get copy() {
    return translate('decks.verifyCopy')
  },
  get trash() {
    return translate('decks.verifyTrash')
  },
  get restore() {
    return translate('decks.verifyRestore')
  },
  get version() {
    return translate('decks.verifyVersion')
  },
  get purge() {
    return translate('decks.verifyPurge')
  },
}
/** 请求正文对应的协议结构；发出前和从本地记录恢复时都按它校验。 */
export const lifecycleBodySchemas: Record<LifecycleAction, string> = {
  copy: 'CopyDeck',
  trash: 'TrashDeck',
  restore: 'RestoreDeck',
  version: 'RestoreVersion',
  purge: 'DeleteDeck',
}
/** 接在 /decks/{id} 之后的路径；永久删除直接作用于文稿本身。 */
export const lifecyclePaths: Record<LifecycleAction, string> = {
  copy: '/copies',
  trash: '/trash',
  restore: '/restore',
  version: '/version-restorations',
  purge: '',
}
const lifecyclePermissions: Record<LifecycleAction, string> = {
  copy: 'deck.copy',
  trash: 'deck.delete',
  restore: 'deck.manage',
  version: 'deck.read',
  purge: 'deck.delete',
}

/**
 * 当前账号能否对这份文稿发起或核对某个操作。ownerId 是页面挂载时的账号，中途换了账号就不再放行。
 * 复制、回收和永久删除由后台任务完成，还需要任务读取权限才能跟进结果。
 */
export function canRunLifecycle(
  me: Me | null | undefined,
  ownerId: string | undefined,
  deck: Pick<Deck, 'ownerId'>,
  action: LifecycleAction
) {
  return (
    !!me &&
    me.user.id === ownerId &&
    deck.ownerId === ownerId &&
    me.personalActions.includes('deck.read') &&
    me.personalActions.includes(lifecyclePermissions[action]) &&
    (action === 'restore' || action === 'version' || me.personalActions.includes('task.read'))
  )
}
