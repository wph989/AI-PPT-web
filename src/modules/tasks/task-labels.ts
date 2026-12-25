import type { Task, TaskAction, TaskCommand, TaskState, TaskStep } from '@aippt/protocol/types'
import type { BadgeTone } from '@/components/ui/Badge.vue'
import { translate, type MessageKey } from './messages'

function localizedRecord<T extends string>(keys: Record<T, MessageKey>): Record<T, string> {
  const labels = {} as Record<T, string>
  for (const name of Object.keys(keys) as T[]) {
    Object.defineProperty(labels, name, {
      enumerable: true,
      get: () => translate(keys[name]),
    })
  }
  return labels
}

/** 任务状态的叫法。定时任务的触发记录用的是同一组状态，共用这一份。 */
export const taskStateLabels = localizedRecord<TaskState>({
  queued: 'task.status.queued',
  running: 'task.status.running',
  waiting: 'task.status.waiting',
  pausing: 'task.status.pausing',
  paused: 'task.status.paused',
  cancelling: 'task.status.cancelling',
  cancelled: 'task.status.cancelled',
  succeeded: 'task.status.succeeded',
  failed: 'task.status.failed',
  skipped: 'task.status.skipped',
})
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
export const taskCapabilityLabels: Record<string, string> = localizedRecord({
  'ppt.author': 'task.capability.author',
  'agent.execute': 'task.capability.agent',
  'ai.model.test': 'task.capability.modelTest',
  'ai.provider.test': 'task.capability.providerTest',
  'source.parse': 'task.capability.parse',
  'source.search': 'task.capability.search',
  'image.select': 'task.capability.image',
  'quality.check': 'task.capability.quality',
  'deck.copy': 'task.capability.copy',
  'deck.trash': 'task.capability.trash',
  'deck.restore_version': 'task.capability.restore',
  'deck.purge': 'task.capability.purge',
})
/** 没有收录的类型统一叫“后台任务”，不把内部代码露给用户。 */
export const taskCapabilityLabel = (capability: string) =>
  taskCapabilityLabels[capability] ?? translate('task.capability.other')

/** 控制动作的短名称，用在列表行和控制记录里。 */
export const taskActionLabels = localizedRecord<TaskAction>({
  pause: 'task.action.pause',
  resume: 'task.action.resume',
  cancel: 'task.action.cancel',
  retry: 'task.action.retry',
})
export const taskReceiptLabels = localizedRecord<TaskCommand['status']>({
  accepted: 'task.receipt.accepted',
  applying: 'task.receipt.applying',
  completed: 'task.receipt.completed',
  rejected: 'task.receipt.rejected',
})

const waitLabels = localizedRecord<NonNullable<Task['waitReason']>>({
  user_decision: 'task.wait.decision',
  missing_material: 'task.wait.material',
  authorization_required: 'task.wait.authorization',
  resource_capacity: 'task.wait.capacity',
  external_reconciliation: 'task.wait.reconciliation',
  backoff: 'task.wait.backoff',
  frontend_conversion: 'task.wait.conversion',
  browser_export: 'task.wait.export',
})

const stepWaitLabels = localizedRecord<NonNullable<TaskStep['waitReason']>>({
  resource: 'task.wait.capacity',
  confirmation: 'task.wait.decision',
  reconciliation: 'task.wait.reconciliation',
  backoff: 'task.wait.backoff',
  frontend_conversion: 'task.wait.conversion',
  browser_export: 'task.wait.export',
})

export const taskStepWaitLabel = (reason: NonNullable<TaskStep['waitReason']>) =>
  stepWaitLabels[reason]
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
    if (!task.deckId) return translate('task.wait.missingDeck')
    if (!canOpenDeck) return translate('task.wait.deckAccessDenied')
  }
  return waitLabels[task.waitReason]
}
