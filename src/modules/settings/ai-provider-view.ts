import type { AiProvider } from '@aippt/protocol/types'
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
export const formatTime = (value: string) =>
  new Date(value).toLocaleString('zh-CN', { hour12: false })
