import type { AiModel, AiProvider, AiTestSummary } from '@aippt/protocol/types'
import type { BadgeTone } from '@/components/ui/Badge.vue'

export const protocols: Record<AiProvider['protocol'], string> = {
  openai: 'OpenAI',
  openai_compatible: 'OpenAI 兼容',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  rerank_http: '专用 Rerank HTTP',
}
export const credentialLabels: Record<AiProvider['credentialState'], string> = {
  configured: '已配置',
  not_configured: '未配置',
  unreadable: '无法解密',
  not_required: '无需密钥',
}
export const kindLabels: Record<AiModel['kind'], string> = {
  language: '语言模型',
  embedding: '向量模型',
  rerank: '重排模型',
  image_generation: '生图模型',
}
// 尚无生图业务消费方；历史模型继续展示，新建与导入仅提供已接通的种类。
export const activeKindLabels = {
  language: kindLabels.language,
  embedding: kindLabels.embedding,
  rerank: kindLabels.rerank,
}
export const capabilityLabels: Record<AiModel['capabilities'][number], string> = {
  text_input: '文本输入',
  image_input: '图片输入',
  text_output: '文本输出',
  image_output: '图片输出',
  structured_output: '结构化输出',
  tool_calling: '工具调用',
  streaming: '流式输出',
  embedding: '向量输出',
  rerank: '重排',
}
export const availabilityLabels: Record<AiModel['availability'], string> = {
  available: '配置可用',
  disabled: '模型停用',
  provider_disabled: '供应商停用',
  credential_missing: '缺少凭证',
  credential_unreadable: '凭证无法解密',
  authorization_revoked: '授权已撤销',
  network_denied: '网络策略拒绝',
  deleted: '已删除',
}
export const availabilityTones: Record<AiModel['availability'], BadgeTone> = {
  available: 'success',
  disabled: 'neutral',
  provider_disabled: 'warning',
  credential_missing: 'warning',
  credential_unreadable: 'danger',
  authorization_revoked: 'danger',
  network_denied: 'danger',
  deleted: 'neutral',
}

const testStatusLabels = {
  accepted: '等待测试',
  running: '测试中',
  succeeded: '测试通过',
  failed: '测试失败',
}
/** 列表里“最近测试”一栏。unsupported：远端不支持这类测试时的说法，供应商和模型各不相同。 */
export function lastTestText(test: AiTestSummary | null, unsupported: string) {
  if (!test) return '尚未测试'
  if (test.validity.state === 'invalidated') return '配置已变更，需重新测试'
  if (test.validity.state === 'expired') return '测试已过期'
  return test.status === 'unsupported' ? unsupported : testStatusLabels[test.status]
}
