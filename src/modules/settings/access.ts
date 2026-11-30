import { computed } from 'vue'
import { useSession } from '../identity/session'

/** 管理中心各面板用到的平台级权限。集中在一处，同一条规则不会在各面板里写出不同的口径。 */
export function usePlatformAccess() {
  const session = useSession()
  const platform = (action: string) => !!session.me?.platformActions.includes(action)
  return {
    /** 运行设置：并发、联网搜索、人工等待期限、执行与扫描。 */
    runtimeRead: computed(() => platform('runtime.read')),
    runtimeManage: computed(() => platform('runtime.manage')),
    statusRead: computed(() => platform('platform.status.read')),
    queueRead: computed(() => platform('queue.read')),
    /** 平台管理：数据保留期限、Agent 预算。 */
    platformManage: computed(() => platform('platform.manage')),
    /** 模型运行策略：个人的模型读取权限或平台的模型读取权限都可以查看。 */
    aiPolicyRead: computed(
      () => !!session.me?.personalActions.includes('ai.read') || platform('platform.ai.read')
    ),
    aiPolicyManage: computed(() => platform('platform.ai.manage')),
  }
}
