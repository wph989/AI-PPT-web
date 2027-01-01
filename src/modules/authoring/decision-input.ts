export interface AgentChoice {
  const: string
  title: string
}
export interface AgentQuestion {
  threadId: string
  decisionId: string
  message: string
  reason: string
  basisHash: string
  options: AgentChoice[]
  custom: { title: string; maxLength: number }
}
export type AgentAnswer = { decision: AgentQuestion; text: string; choice?: string }[]

/** 只有当前展示的单张生成确认卡可以用明确指令提交，沿用按钮的原问题、基准与选项身份。 */
export function typedPlanAnswer(questions: AgentQuestion[], text: string): AgentAnswer | undefined {
  const [decision] = questions
  const first = decision?.options[0]
  if (
    questions.length !== 1 ||
    decision?.reason !== 'high_impact_confirmation' ||
    decision.options.length !== 1 ||
    first?.const !== 'choice-1' ||
    first.title !== '确认，开始生成' ||
    decision.custom.title !== '自定义要求'
  )
    return
  const reply = text.trim()
  if (/^(?:确认[，,、\s]*)?(?:开始|继续)生成(?:\s*PPT)?[。！!]?$/iu.test(reply))
    return [{ decision, choice: first.const, text: first.title }]
  // 用户可以在主输入框直接修订方案。没有明确确认的文本一律作为自定义要求送回原任务。
  if (reply && reply.length <= decision.custom.maxLength) return [{ decision, text: reply }]
}
