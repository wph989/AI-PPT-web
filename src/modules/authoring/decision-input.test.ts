import { expect, it } from 'vitest'
import { typedPlanAnswer, type AgentQuestion } from './decision-input'

const question: AgentQuestion = {
  decisionId: 'd',
  threadId: 't',
  message: '生成方案',
  basisHash: 'basis',
  reason: 'high_impact_confirmation',
  options: [{ const: 'choice-1', title: '确认，开始生成' }],
  custom: { title: '自定义要求', maxLength: 300 },
}

it('键入明确的生成指令时按当前按钮提交，含修改的回复只作为自定义正文', () => {
  for (const text of ['确认，继续生成', '开始生成', '继续生成PPT', '开始生成 PPT！']) {
    expect(typedPlanAnswer([question], text)).toEqual([
      { decision: question, text: '确认，开始生成', choice: 'choice-1' },
    ])
  }
  for (const text of ['继续', '确认，开始生成前帮我看看', '把方案改成八页']) {
    expect(typedPlanAnswer([question], text)).toEqual([{ decision: question, text }])
  }
  for (const questions of [
    [],
    [question, question],
    [{ ...question, reason: 'missing_context' }],
    [{ ...question, options: [{ const: 'choice-1', title: '确认删除' }] }],
  ])
    expect(typedPlanAnswer(questions, '开始生成')).toBeUndefined()
})
