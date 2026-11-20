import type { AiModel } from '@aippt/protocol/types'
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
