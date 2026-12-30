import type { Task } from '@aippt/protocol/types'
import { taskStateLabels, taskWaitMessage } from '@/modules/tasks/task-labels'
import { isGenerationTask } from './agent-task-completion'

export function authoringTaskStatus(task: Task | null, isEn: boolean): string {
  if (!task) return ''
  const generating = isGenerationTask(task)
  if (task.state === 'paused' && generating) return isEn ? 'Generation paused' : '生成已暂停'
  if (task.state === 'cancelling') return isEn ? 'Stopping…' : '正在停止…'
  if (task.state === 'paused' || task.state === 'pausing') return taskStateLabels[task.state]
  if (task.state === 'waiting' && task.waitReason) {
    // 编辑器打开后会自行接收页面草稿，无需提示用户再次打开文稿。
    if (task.waitReason === 'frontend_conversion')
      return isEn ? 'Preparing editable slides…' : '正在转换为可编辑页面…'
    return taskWaitMessage(task, true)
  }
  if (task.state === 'queued') return isEn ? 'Queued' : '已排队'
  if (task.progress.message && task.progress.message !== '正在执行') return task.progress.message
  if (task.progress.phase === 'slide_edit') return isEn ? 'Preparing edits…' : '正在处理修改…'
  if (generating) return isEn ? 'Creating slides…' : '正在生成 PPT…'
  return isEn ? 'Replying…' : '正在回复…'
}
