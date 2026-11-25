import { isUuid } from '../shared/identity'
import { recoverySession } from '../shared/recovery-storage'
import type { ScheduleInput } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'

export interface ScheduleCreation {
  key: string
  body: ScheduleInput
}
const key = (ownerId: string) => `aippt:schedule-create:${ownerId}`
export function saveScheduleCreation(ownerId: string, value: ScheduleCreation) {
  // 创建可能成功而回执丢失，刷新前保存正文和幂等键，避免重复安排未来触发。
  recoverySession.setItem(key(ownerId), JSON.stringify(value))
}
export function readScheduleCreation(ownerId: string): ScheduleCreation | null {
  const raw = recoverySession.getItem(key(ownerId))
  if (!raw) return null
  const value = JSON.parse(raw) as ScheduleCreation
  if (!isUuid(value.key) || publicValidator.check('ScheduleInput', value.body).length)
    throw new Error('原定时创建记录无效，请检查浏览器存储后核对。')
  return value
}
export function clearScheduleCreation(ownerId: string) {
  recoverySession.removeItem(key(ownerId))
}
