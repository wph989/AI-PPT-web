import type { Task } from '@aippt/protocol/types'

/** 任务已经结束，不会再有新的进度。 */
export const isTaskFinished = (task: Task) =>
  ['succeeded', 'failed', 'cancelled', 'skipped'].includes(task.state)
