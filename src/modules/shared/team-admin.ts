/** 团队管理员须同时具备的团队权限：凭这一组才能处理团队里别人创建的共享资源。 */
export const teamAdminActions = [
  'workspace.read',
  'workspace.manage',
  'workspace.members.manage',
  'workspace.roles.assign',
]

/** actions 所在的范围里，当前账号是不是团队管理员。 */
export const isTeamAdmin = (actions: readonly string[]) =>
  teamAdminActions.every((action) => actions.includes(action))

/**
 * 能否以管理者身份处理这项资源：自己创建的；或它属于团队共享范围，而自己是这个团队的管理员。
 * 只回答“是不是它的管理者”，具体动作的权限（如 knowledge.manage）由调用方另行判断。
 */
export function managesResource(
  resource: { ownerId: string; visibility: string },
  actions: readonly string[],
  me: string | undefined
) {
  return (
    (!!me && resource.ownerId === me) ||
    (resource.visibility === 'workspace' && isTeamAdmin(actions))
  )
}
