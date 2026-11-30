import { computed } from 'vue'
import { useSession } from '../identity/session'
import { isTeamAdmin } from '../shared/team-admin'

/**
 * 所选管理范围（个人空间或某个团队）里对模型资源能做什么。actions 是这个范围的权限清单。
 * 集中在一处，列表、编辑器和子面板不会各写出一套口径。
 */
export function useAiAccess(actions: () => readonly string[]) {
  const session = useSession()
  const has = (action: string) => actions().includes(action)
  const canUse = computed(() => has('ai.use'))
  const canRead = computed(() => has('ai.use') || has('ai.manage'))
  const canManage = computed(() => has('ai.manage'))
  const canTest = computed(() => has('ai.use') && has('ai.test'))
  const teamAdmin = computed(() => isTeamAdmin(actions()))
  /** 本人创建的；或它属于团队共享范围，而自己是这个团队的管理员。 */
  function owns(ownerId: string | undefined, shared: boolean) {
    const me = session.me?.user.id
    return canManage.value && ((!!me && ownerId === me) || (shared && teamAdmin.value))
  }
  /** 能否修改、删除这项供应商或模型。 */
  const manages = (resource: { ownerId: string; visibility: 'private' | 'workspace' }) =>
    owns(resource.ownerId, resource.visibility === 'workspace')
  return { canUse, canRead, canManage, canTest, owns, manages }
}
