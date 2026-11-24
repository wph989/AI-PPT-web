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
  for (let i = 0; i < recoverySession.length; i++) {
    const storageKey = recoverySession.key(i)
    if (!storageKey?.startsWith(`${prefix}${ownerId}:`)) continue
    const value = JSON.parse(recoverySession.getItem(storageKey)!) as PendingTaskControl
    if (
      value.ownerId !== ownerId ||
      key(value) !== storageKey ||
      !/^[a-f0-9-]{36}$/i.test(value.taskId) ||
      !/^"\d+"$/.test(value.etag) ||
      publicValidator.check('TaskControlInput', value.body).length
    )
      throw new Error('原任务控制记录无效，请检查浏览器存储后核对。')
    result.push(value)
  }
  return result
}
export function clearTaskControls(ownerId: string) {
  for (let i = recoverySession.length - 1; i >= 0; i--) {
    const storageKey = recoverySession.key(i)
    if (storageKey?.startsWith(`${prefix}${ownerId}:`)) recoverySession.removeItem(storageKey)
  }
}
