import { describe, expect, it } from 'vitest'
import type { Task } from '@aippt/protocol/types'
import { agentTaskCompletion, isConversationReply, isGenerationTask } from './agent-task-completion'

const task = {
  state: 'succeeded',
  error: null,
  progress: {
    phase: 'succeeded',
    completedUnits: 1,
    totalUnits: 1,
    message: '已完成',
    pageProgress: null,
  },
} satisfies Pick<Task, 'state' | 'error' | 'progress'>

describe('Agent 任务结束反馈', () => {
  it('通用和文稿问答均可排队，进入页面制作后不能按普通回复处理', () => {
    const pageProgress = {
      plannedPages: 1,
      draftPages: 0,
      adoptedPages: 0,
      failedPages: 0,
      awaitingConversionPages: 0,
    }
    for (const phase of ['conversation', 'deck_conversation']) {
      const progress = { ...task.progress, phase }
      expect(isConversationReply({ progress })).toBe(true)
      expect(isConversationReply({ progress: { ...progress, pageProgress } })).toBe(false)
    }
  })

  it('普通对话完成时不会报告 PPT 已生成', () => {
    expect(isGenerationTask(task)).toBe(false)
    expect(agentTaskCompletion(task, false)).toEqual({
      heading: '回复已完成',
      announcement: '助手已回复。',
    })
  })

  it('已确认的任务在第一页交付前也能识别，但不报告已写入', () => {
    const generation = { ...task, progress: { ...task.progress, phase: 'slide_generation' } }
    expect(isGenerationTask(generation)).toBe(true)
    expect(isConversationReply(generation)).toBe(false)
    expect(agentTaskCompletion(generation, false).heading).toBe('画布无变化')
    expect(agentTaskCompletion({ ...generation, state: 'cancelled' }, false).heading).toBe(
      '生成已停止'
    )
  })

  it('修改既有页面不报告整稿生成', () => {
    const edit = {
      ...task,
      progress: {
        ...task.progress,
        phase: 'slide_edit',
        pageProgress: {
          plannedPages: 1,
          draftPages: 1,
          adoptedPages: 1,
          failedPages: 0,
          awaitingConversionPages: 0,
        },
      },
    }
    expect(isGenerationTask(edit)).toBe(false)
    expect(isConversationReply(edit)).toBe(false)
    expect(agentTaskCompletion(edit, false).heading).toBe('修改请求已处理')
  })

  it('只有实际写入页面后才报告 PPT 已生成', () => {
    expect(
      agentTaskCompletion(
        {
          ...task,
          progress: {
            ...task.progress,
            pageProgress: {
              plannedPages: 2,
              draftPages: 2,
              adoptedPages: 1,
              failedPages: 0,
              awaitingConversionPages: 0,
            },
          },
        },
        false
      )
    ).toEqual({ heading: 'PPT 已生成', announcement: 'PPT 已生成，已写入画布 1 页。' })
  })
})
