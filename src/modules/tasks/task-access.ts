import { computed } from 'vue'
import { useSession } from '../identity/session'

/**
 * 调用时记下账号：此后会话换成了另一个账号，一律视为无权，
 * 旧页面不能替新账号读取或操作。须在组件 setup 中调用。
 */
function useOwnedActions() {
  const session = useSession(),
    ownerId = session.me?.user.id
  return {
    ownerId,
    allows: (action: string) =>
      session.me?.user.id === ownerId && !!session.me?.personalActions.includes(action),
  }
}

/** 当前账号对任务的权限。 */
export function useTaskAccess() {
  const { ownerId, allows } = useOwnedActions()
  const canRead = computed(() => allows('task.read'))
  return {
    ownerId,
    canRead,
    canControl: computed(() => canRead.value && allows('task.control')),
    /** 能打开任务关联的文稿继续处理。 */
    canOpenDeck: computed(() => allows('deck.read') && allows('authoring.read')),
  }
}

/** 当前账号对定时任务的权限。 */
export function useScheduleAccess() {
  const { ownerId, allows } = useOwnedActions()
  const canRead = computed(() => allows('schedule.read'))
  return {
    ownerId,
    canRead,
    canManage: computed(() => canRead.value && allows('schedule.manage')),
    /** 能列出文稿、读取页面，用来选择定时任务的目标。 */
    canReadDecks: computed(() => canRead.value && allows('deck.read')),
    /** 能查看触发记录关联的任务。 */
    canReadTasks: computed(() => allows('task.read')),
  }
}
