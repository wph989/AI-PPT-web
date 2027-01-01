import type { Task } from '@aippt/protocol/types'

type CompletionTask = Pick<Task, 'state' | 'progress' | 'error'>

// 确认后可能还没有首份设计，改稿则也会产生页面进度。
export function isGenerationTask(task: Pick<Task, 'progress'>) {
  const { phase, pageProgress } = task.progress
  return phase === 'slide_generation' || (phase !== 'slide_edit' && !!pageProgress?.plannedPages)
}

// 文稿中的普通问答可以排队，也需要保留主任务身份来接收决策和同步画布。
export function isConversationReply(task: Pick<Task, 'progress'>) {
  const { phase } = task.progress
  return (phase === 'conversation' || phase === 'deck_conversation') && !isGenerationTask(task)
}

export function agentTaskCompletion(task: CompletionTask, isEn: boolean) {
  const adoptedPages = task.progress.pageProgress?.adoptedPages ?? 0
  const generating = isGenerationTask(task)
  if (task.state === 'skipped')
    return {
      heading: isEn ? 'Skipped' : '已跳过',
      announcement: isEn ? 'Task skipped.' : '任务已跳过。',
    }
  if (task.state === 'succeeded') {
    if (task.progress.phase === 'slide_edit')
      return {
        heading: isEn ? 'Edit processed' : '修改请求已处理',
        announcement: isEn ? 'Review the edit in chat.' : '请在对话中查看修改结果。',
      }
    if (generating && !adoptedPages)
      return {
        heading: isEn ? 'No changes' : '画布无变化',
        announcement: isEn ? 'No slides added.' : '本次没有新增页面。',
      }
    return generating
      ? {
          heading: isEn ? 'Presentation ready' : 'PPT 已生成',
          announcement: isEn
            ? `Presentation ready. ${adoptedPages} slides added to the canvas.`
            : `PPT 已生成，已写入画布 ${adoptedPages} 页。`,
        }
      : {
          heading: isEn ? 'Reply complete' : '回复已完成',
          announcement: isEn ? 'The assistant replied.' : '助手已回复。',
        }
  }
  if (task.state === 'cancelled') {
    return generating
      ? {
          heading: isEn ? 'Generation stopped' : '生成已停止',
          announcement: isEn ? 'Generation stopped.' : '生成已停止。',
        }
      : {
          heading: isEn ? 'Conversation cancelled' : '对话已取消',
          announcement: isEn ? 'Conversation cancelled.' : '本轮对话已取消。',
        }
  }
  return {
    heading: generating
      ? isEn
        ? 'Generation needs attention'
        : '生成遇到问题'
      : isEn
        ? 'Reply failed'
        : '回复遇到问题',
    announcement:
      task.error?.message ||
      (generating
        ? isEn
          ? 'Generation failed.'
          : '生成失败。'
        : isEn
          ? 'The assistant could not reply.'
          : '助手回复失败。'),
  }
}
