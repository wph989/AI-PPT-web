import { translate } from './messages'
import type { AiCallLog, AiInvocation } from '@aippt/protocol/types'
import type { BadgeTone } from '@/components/ui/Badge.vue'
import { formatDateTime } from '../shared/format'

export const featureNames: Record<NonNullable<AiCallLog['featureKey']>, string> = {
  get conversation() {
    return translate('创作 Agent')
  },
  get outline() {
    return translate('大纲规划')
  },
  get slide_generation() {
    return translate('页面生成')
  },
  get slide_edit() {
    return translate('页面修改')
  },
  get content_review() {
    return translate('内容检查')
  },
  get document_understanding() {
    return translate('资料理解')
  },
  get embedding() {
    return translate('向量检索')
  },
  get rerank() {
    return translate('检索重排')
  },
  get image_generation() {
    return translate('图片生成')
  },
}
export const statusNames: Record<AiCallLog['status'], string> = {
  get prepared() {
    return translate('待发送')
  },
  get in_flight() {
    return translate('请求中')
  },
  get succeeded() {
    return translate('成功')
  },
  get failed() {
    return translate('失败')
  },
  get unknown() {
    return translate('结果未知')
  },
  get canceled() {
    return translate('已取消')
  },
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
  get not_started() {
    return translate('尚未开始')
  },
  get active() {
    return translate('仍在执行')
  },
  get unknown() {
    return translate('物理状态未知')
  },
  get ended() {
    return translate('已结束')
  },
}
export const dispositionNames: Record<AiCallLog['resultDisposition'], string> = {
  get pending() {
    return translate('待决定用途')
  },
  get used() {
    return translate('已采用')
  },
  get discarded() {
    return translate('已丢弃')
  },
  get not_applicable() {
    return translate('不涉及正文采用')
  },
}
export const purposeNames: Record<AiCallLog['purpose'], string> = {
  get execute() {
    return translate('业务执行')
  },
  get repair() {
    return translate('质量修复')
  },
  get test() {
    return translate('能力测试')
  },
  get discovery() {
    return translate('目录读取')
  },
}
export const chainNames: Record<AiInvocation['status'], string> = {
  get running() {
    return translate('进行中')
  },
  get waiting() {
    return translate('等待结果核对')
  },
  get succeeded() {
    return translate('成功')
  },
  get failed() {
    return translate('失败')
  },
  get canceled() {
    return translate('已取消')
  },
  get stale() {
    return translate('资格已失效')
  },
}
export const stopNames: Record<NonNullable<AiInvocation['stopReason']>, string> = {
  get completed() {
    return translate('已完成')
  },
  get candidates_exhausted() {
    return translate('候选已耗尽')
  },
  get requests_exhausted() {
    return translate('请求次数已耗尽')
  },
  get deadline() {
    return translate('超过截止时间')
  },
  get budget() {
    return translate('预算不足')
  },
  get no_available_model() {
    return translate('没有可用模型')
  },
  get unconfigured() {
    return translate('尚未配置')
  },
  get canceled() {
    return translate('已取消')
  },
  get authorization() {
    return translate('授权已失效')
  },
  get source_policy() {
    return translate('来源策略拒绝')
  },
  get stale() {
    return translate('输入版本已失效')
  },
  get terminal_error() {
    return translate('不可继续的错误')
  },
}

/** 未知或不适用的用量不写成零：只列出确实有值的项目。 */
export function usageText(call: AiCallLog) {
  const usage = call.usage,
    parts: string[] = []
  if (usage.promptTokens !== null)
    parts.push(translate('输入 {value1} tokens', { value1: usage.promptTokens }))
  if (usage.completionTokens !== null)
    parts.push(translate('输出 {value1} tokens', { value1: usage.completionTokens }))
  if (usage.imageCount !== null)
    parts.push(translate('{value1} 张图片', { value1: usage.imageCount }))
  if (usage.vectorCount !== null)
    parts.push(translate('{value1} 个向量', { value1: usage.vectorCount }))
  if (usage.documentCount !== null)
    parts.push(translate('{value1} 份文档', { value1: usage.documentCount }))
  if (usage.costAmount !== null && usage.currency)
    parts.push(`${usage.estimated ? translate('估算 ') : ''}${usage.costAmount} ${usage.currency}`)
  return parts.length ? parts.join('；') : translate('未知或不适用')
}
export const capacityReleased = (call: AiCallLog) =>
  Boolean(call.capacityReleaseAt && Date.parse(call.capacityReleaseAt) <= Date.now())
/** 本地容量租约到期只释放本机并发槽，不代表供应商一侧已经结束。 */
export function capacityLeaseText(call: AiCallLog) {
  if (!call.capacityReleaseAt) return ''
  return capacityReleased(call)
    ? translate('已于 {value1} 到期；供应商结果仍未知，不能视为成功', {
        value1: formatDateTime(call.capacityReleaseAt),
      })
    : translate('将于 {value1} 到期；供应商结果仍未知', {
        value1: formatDateTime(call.capacityReleaseAt),
      })
}
