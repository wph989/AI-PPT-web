import type { Task } from '@aippt/protocol/types'
import { taskStateLabels, taskWaitMessage } from '@/modules/tasks/task-labels'
import { isConversationReply, isGenerationTask } from './agent-task-completion'

// 任务进度也会包含工具回执，只翻译固定状态，保留文件名、算式等原文。
const progressEnglish = new Map(
  Object.entries({
    '正在回复你的要求…': 'Replying…',
    '正在回复…': 'Replying…',
    '正在准备文档…': 'Preparing your document…',
    '正在准备 CSV 表格…': 'Preparing your CSV…',
    '正在整理算式…': 'Setting up the calculation…',
    '正在准备演示文稿…': 'Preparing your presentation…',
    '正在制作幻灯片…': 'Creating slides…',
    '正在整理页面内容和版式…': 'Planning slide content and layouts…',
    '正在准备修改…': 'Preparing edits…',
    '模型暂时未能回复，正在重试…': 'The model couldn’t respond. Retrying…',
    '当前模型不可用，正在换用备用模型…': 'The model is unavailable. Switching to a backup model…',
  })
)

export function authoringTaskStatus(task: Task | null, isEn: boolean): string {
  if (!task) return ''
  const generating = isGenerationTask(task)
  if (task.state === 'paused' && generating) return isEn ? 'Generation paused' : '生成已暂停'
  if (task.state === 'cancelling') return isEn ? 'Stopping…' : '正在停止…'
  if (task.state === 'paused' || task.state === 'pausing') return taskStateLabels[task.state]
  if (task.state === 'waiting' && task.waitReason) {
    if (isConversationReply(task) && task.waitReason === 'external_reconciliation')
      return isEn
        ? 'Checking whether the model finished. Keep your draft here while you wait.'
        : '模型尚未返回完整结果，正在核对。可以继续写草稿。'
    // 编辑器打开后会自行接收页面草稿，无需提示用户再次打开文稿。
    if (task.waitReason === 'frontend_conversion')
      return isEn ? 'Preparing editable slides…' : '正在转换为可编辑页面…'
    return taskWaitMessage(task, true)
  }
  if (task.state === 'queued') return isEn ? 'Queued' : '已排队'
  const message = task.progress.message
  if (message && message !== '正在执行')
    return isEn ? (progressEnglish.get(message) ?? message) : message
  if (task.progress.phase === 'slide_edit') return isEn ? 'Preparing edits…' : '正在处理修改…'
  if (generating) return isEn ? 'Creating slides…' : '正在生成 PPT…'
  return isEn ? 'Replying…' : '正在回复…'
}
