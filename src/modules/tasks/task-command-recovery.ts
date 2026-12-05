import { translate } from './messages'
import { isUuid } from '../shared/identity'
import { recoverySession } from '../shared/recovery-storage'
import type { TaskControlInput } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'

export interface PendingTaskControl {
  ownerId: string
  taskId: string
  etag: string
  body: TaskControlInput
}
const prefix = 'aippt:task-control:'
const key = (value: Pick<PendingTaskControl, 'ownerId' | 'taskId'>) =>
  `${prefix}${value.ownerId}:${value.taskId}`
export function saveTaskControl(value: PendingTaskControl) {
  // 写前冻结版本和命令身份；断线、导航与刷新后只能核对同一次控制。
  recoverySession.setItem(key(value), JSON.stringify(value))
}
export function removeTaskControl(value: PendingTaskControl) {
  recoverySession.removeItem(key(value))
}
export function readTaskControls(ownerId: string): PendingTaskControl[] {
  const result: PendingTaskControl[] = []
  for (const storageKey of recoverySession.keys()) {
    if (!storageKey?.startsWith(`${prefix}${ownerId}:`)) continue
    const value = JSON.parse(recoverySession.getItem(storageKey)!) as PendingTaskControl
    if (
      value.ownerId !== ownerId ||
      key(value) !== storageKey ||
      !isUuid(value.taskId) ||
      !/^"\d+"$/.test(value.etag) ||
      publicValidator.check('TaskControlInput', value.body).length
    )
      throw new Error(translate('task.message.controlRecoveryInvalid'))
    result.push(value)
  }
  return result
}
export function clearTaskControls(ownerId: string) {
  for (const storageKey of recoverySession.keys()) {
    if (storageKey?.startsWith(`${prefix}${ownerId}:`)) recoverySession.removeItem(storageKey)
  }
}
