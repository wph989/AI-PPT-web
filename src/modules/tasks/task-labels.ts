import type { Task, TaskAction, TaskCommand, TaskState } from '@aippt/protocol/types'
import type { BadgeTone } from '@/components/ui/Badge.vue'

/** 任务状态的叫法。定时任务的触发记录用的是同一组状态，共用这一份。 */
export const taskStateLabels: Record<TaskState, string> = {
  queued: '排队中',
  running: '运行中',
  waiting: '等待条件',
  pausing: '正在暂停',
  paused: '已暂停',
  cancelling: '正在取消',
  cancelled: '已取消',
  succeeded: '已完成',
  failed: '失败',
  skipped: '已跳过',
}
export const taskStateTones: Record<TaskState, BadgeTone> = {
  queued: 'neutral',
  running: 'brand',
  waiting: 'warning',
  pausing: 'warning',
  paused: 'neutral',
  cancelling: 'warning',
  cancelled: 'neutral',
  succeeded: 'success',
  failed: 'danger',
  skipped: 'neutral',
}
/** 不会再变化的状态：到了这里就不必继续跟进。 */
export const settledTaskStates: readonly TaskState[] = [
  'succeeded',
  'failed',
  'cancelled',
  'skipped',
]

/** 任务类型的叫法：筛选项、列表、详情和定时任务共用这一份。 */
export const taskCapabilityLabels: Record<string, string> = {
  'ppt.author': '文稿创作',
  'agent.execute': 'AI 创作与修改',
  'source.parse': '资料解析',
  'source.search': '资料检索',
  'image.select': '配图准备',
  'quality.check': '内容检查',
  'deck.copy': '复制文稿',
  'deck.trash': '文稿回收',
  'deck.restore_version': '恢复历史版本',
  'deck.purge': '永久删除文稿',
}
/** 没有收录的类型统一叫“后台任务”，不把内部代码露给用户。 */
export const taskCapabilityLabel = (capability: string) =>
  taskCapabilityLabels[capability] ?? '后台任务'

/** 控制动作的短名称，用在列表行和控制记录里。 */
export const taskActionLabels: Record<TaskAction, string> = {
  pause: '暂停',
  resume: '恢复',
  cancel: '取消',
  retry: '重试',
}
export const taskReceiptLabels: Record<TaskCommand['status'], string> = {
  accepted: '已受理',
  applying: '正在处理',
  completed: '已完成',
  rejected: '已拒绝',
}

const waitLabels: Record<NonNullable<Task['waitReason']>, string> = {
  user_decision: '等待确认，请回到对应文稿处理。',
  missing_material: '等待补充资料。',
  authorization_required: '等待恢复资源授权。',
  resource_capacity: '等待可用资源。',
  external_reconciliation: '正在核对外部调用结果。',
  backoff: '等待重试。',
  frontend_conversion: '请打开文稿，完成页面转换。',
  browser_export: '请打开文稿，完成浏览器导出。',
}
/** 要回到文稿里才能继续的等待原因。 */
const deckWaits: ReadonlyArray<Task['waitReason']> = [
  'user_decision',
  'missing_material',
  'frontend_conversion',
  'browser_export',
]

/**
 * 任务当前在等什么；没有在等待时就是它的状态。
 * 要回到文稿里处理的等待，说明须与实际入口一致：打不开文稿时直接说明原因，不让用户去找不存在的继续按钮。
 */
export function taskWaitMessage(task: Task, canOpenDeck: boolean) {
  if (!task.waitReason) return taskStateLabels[task.state]
  if (deckWaits.includes(task.waitReason)) {
    if (!task.deckId) return '任务缺少关联文稿，无法继续处理。请联系管理员核对任务关联。'
    if (!canOpenDeck)
      return '此任务需要在文稿中继续处理。当前账号缺少文稿或会话读取权限，请联系管理员恢复访问权限。'
  }
  return waitLabels[task.waitReason]
}
