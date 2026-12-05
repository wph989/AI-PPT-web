import { translate } from './messages'
import type { AiModel, AiProvider, AiTestSummary } from '@aippt/protocol/types'
import type { BadgeTone } from '@/components/ui/Badge.vue'

export const protocols: Record<AiProvider['protocol'], string> = {
  openai: 'OpenAI',
  get openai_compatible() {
    return translate('OpenAI 兼容')
  },
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  get rerank_http() {
    return translate('专用 Rerank HTTP')
  },
}
export const credentialLabels: Record<AiProvider['credentialState'], string> = {
  get configured() {
    return translate('已配置')
  },
  get not_configured() {
    return translate('未配置')
  },
  get unreadable() {
    return translate('无法解密')
  },
  get not_required() {
    return translate('无需密钥')
  },
}
export const kindLabels: Record<AiModel['kind'], string> = {
  get language() {
    return translate('语言模型')
  },
  get embedding() {
    return translate('向量模型')
  },
  get rerank() {
    return translate('重排模型')
  },
  get image_generation() {
    return translate('生图模型')
  },
}
// 尚无生图业务消费方；历史模型继续展示，新建与导入仅提供已接通的种类。
export const activeKindLabels = {
  get language() {
    return kindLabels.language
  },
  get embedding() {
    return kindLabels.embedding
  },
  get rerank() {
    return kindLabels.rerank
  },
}
export const capabilityLabels: Record<AiModel['capabilities'][number], string> = {
  get text_input() {
    return translate('文本输入')
  },
  get image_input() {
    return translate('图片输入')
  },
  get text_output() {
    return translate('文本输出')
  },
  get image_output() {
    return translate('图片输出')
  },
  get structured_output() {
    return translate('结构化输出')
  },
  get tool_calling() {
    return translate('工具调用')
  },
  get streaming() {
    return translate('流式输出')
  },
  get embedding() {
    return translate('向量输出')
  },
  get rerank() {
    return translate('重排')
  },
}
export const availabilityLabels: Record<AiModel['availability'], string> = {
  get available() {
    return translate('配置可用')
  },
  get disabled() {
    return translate('模型停用')
  },
  get provider_disabled() {
    return translate('供应商停用')
  },
  get credential_missing() {
    return translate('缺少凭证')
  },
  get credential_unreadable() {
    return translate('凭证无法解密')
  },
  get authorization_revoked() {
    return translate('授权已撤销')
  },
  get network_denied() {
    return translate('网络策略拒绝')
  },
  get deleted() {
    return translate('已删除')
  },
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
  get accepted() {
    return translate('等待测试')
  },
  get running() {
    return translate('测试中')
  },
  get succeeded() {
    return translate('测试通过')
  },
  get failed() {
    return translate('测试失败')
  },
}
/** 列表里“最近测试”一栏。unsupported：远端不支持这类测试时的说法，供应商和模型各不相同。 */
export function lastTestText(test: AiTestSummary | null, unsupported: string) {
  if (!test) return translate('尚未测试')
  if (test.validity.state === 'invalidated') return translate('配置已变更，需重新测试')
  if (test.validity.state === 'expired') return translate('测试已过期')
  return test.status === 'unsupported' ? unsupported : testStatusLabels[test.status]
}
