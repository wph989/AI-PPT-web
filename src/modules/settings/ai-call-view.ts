import type { AiCallLog, AiInvocation } from '@aippt/protocol/types'
import type { BadgeTone } from '@/components/ui/Badge.vue'
import { formatDateTime } from '../shared/format'

export const featureNames: Record<NonNullable<AiCallLog['featureKey']>, string> = {
  conversation: '创作 Agent',
  outline: '大纲规划',
  slide_generation: '页面生成',
  slide_edit: '页面修改',
  content_review: '内容检查',
  document_understanding: '资料理解',
  embedding: '向量检索',
  rerank: '检索重排',
  image_generation: '图片生成',
}
export const statusNames: Record<AiCallLog['status'], string> = {
  prepared: '待发送',
  in_flight: '请求中',
  succeeded: '成功',
  failed: '失败',
  unknown: '结果未知',
  canceled: '已取消',
}
export const callStatusTones: Record<AiCallLog['status'], BadgeTone> = {
  prepared: 'neutral',
  in_flight: 'brand',
  succeeded: 'success',
  failed: 'danger',
  unknown: 'warning',
  canceled: 'neutral',
}
export const physicalNames: Record<AiCallLog['physicalState'], string> = {
  not_started: '尚未开始',
  active: '仍在执行',
  unknown: '物理状态未知',
  ended: '已结束',
}
export const dispositionNames: Record<AiCallLog['resultDisposition'], string> = {
  pending: '待决定用途',
  used: '已采用',
  discarded: '已丢弃',
  not_applicable: '不涉及正文采用',
}
export const purposeNames: Record<AiCallLog['purpose'], string> = {
  execute: '业务执行',
  repair: '质量修复',
  test: '能力测试',
  discovery: '目录读取',
}
export const chainNames: Record<AiInvocation['status'], string> = {
  running: '进行中',
  waiting: '等待结果核对',
  succeeded: '成功',
  failed: '失败',
  canceled: '已取消',
  stale: '资格已失效',
}
export const stopNames: Record<NonNullable<AiInvocation['stopReason']>, string> = {
  completed: '已完成',
  candidates_exhausted: '候选已耗尽',
  requests_exhausted: '请求次数已耗尽',
  deadline: '超过截止时间',
  budget: '预算不足',
  no_available_model: '没有可用模型',
  unconfigured: '尚未配置',
  canceled: '已取消',
  authorization: '授权已失效',
  source_policy: '来源策略拒绝',
  stale: '输入版本已失效',
  terminal_error: '不可继续的错误',
}

/** 未知或不适用的用量不写成零：只列出确实有值的项目。 */
export function usageText(call: AiCallLog) {
  const usage = call.usage,
    parts: string[] = []
  if (usage.promptTokens !== null) parts.push(`输入 ${usage.promptTokens} tokens`)
  if (usage.completionTokens !== null) parts.push(`输出 ${usage.completionTokens} tokens`)
  if (usage.imageCount !== null) parts.push(`${usage.imageCount} 张图片`)
  if (usage.vectorCount !== null) parts.push(`${usage.vectorCount} 个向量`)
  if (usage.documentCount !== null) parts.push(`${usage.documentCount} 份文档`)
  if (usage.costAmount !== null && usage.currency)
    parts.push(`${usage.estimated ? '估算 ' : ''}${usage.costAmount} ${usage.currency}`)
  return parts.length ? parts.join('；') : '未知或不适用'
}
export const capacityReleased = (call: AiCallLog) =>
  Boolean(call.capacityReleaseAt && Date.parse(call.capacityReleaseAt) <= Date.now())
/** 本地容量租约到期只释放本机并发槽，不代表供应商一侧已经结束。 */
export function capacityLeaseText(call: AiCallLog) {
  if (!call.capacityReleaseAt) return ''
  return capacityReleased(call)
    ? `已于 ${formatDateTime(call.capacityReleaseAt)} 到期；供应商结果仍未知，不能视为成功`
    : `将于 ${formatDateTime(call.capacityReleaseAt)} 到期；供应商结果仍未知`
}
