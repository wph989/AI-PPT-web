import type { AiModel, AiProvider } from '@aippt/protocol/types'

type Kind = AiModel['kind']
type Mode = AiModel['apiMode']
type Capability = AiModel['capabilities'][number]
type Protocol = AiProvider['protocol']

/**
 * 每个模型种类的固有规则，手动登记和目录导入共用：
 * mode 是手动登记时的默认 API 模式；base 是这个种类必备的能力，optional 是可以另外声明的能力。
 */
const kinds: Record<Kind, { mode: Mode; base: Capability[]; optional: Capability[] }> = {
  language: {
    mode: 'chat_completions',
    base: ['text_input', 'text_output'],
    optional: ['image_input', 'structured_output', 'tool_calling', 'streaming'],
  },
  embedding: { mode: 'embeddings', base: ['text_input', 'embedding'], optional: [] },
  rerank: { mode: 'rerank', base: ['text_input', 'rerank'], optional: [] },
  image_generation: {
    mode: 'image_generation',
    base: ['text_input', 'image_output'],
    optional: [],
  },
}
// 各协议下每个种类可以导入的 API 模式；没有列出的组合不能从目录导入。
const importModes: Record<Protocol, Partial<Record<Kind, Mode[]>>> = {
  openai: { language: ['responses', 'chat_completions'], embedding: ['embeddings'] },
  openai_compatible: { language: ['responses', 'chat_completions'], embedding: ['embeddings'] },
  anthropic: { language: ['messages'] },
  gemini: { language: ['generate_content'], embedding: ['embeddings'] },
  rerank_http: { rerank: ['rerank'] },
}

/** 手动登记时切换种类后的默认模式与能力。 */
export const kindDefaults = (kind: Kind) => ({
  apiMode: kinds[kind].mode,
  capabilities: [...kinds[kind].base],
})

/** 目录导入时这个种类可以勾选的能力；尚未接通的种类没有可选项。 */
export const importCapabilities = (kind: Kind | ''): Capability[] =>
  kind && kind !== 'image_generation' ? [...kinds[kind].base, ...kinds[kind].optional] : []

/** 目录导入时这个协议和种类可用的 API 模式。 */
export const importModesFor = (protocol: Protocol, kind: Kind | ''): Mode[] =>
  (kind && importModes[protocol][kind]) || []

/** 手动登记时列出的 API 模式；生图模式只对历史上的生图模型保留。 */
export const manualModes = (legacyImage: boolean): Mode[] => [
  'responses',
  'chat_completions',
  'messages',
  'generate_content',
  'embeddings',
  'rerank',
  ...(legacyImage ? ['image_generation' as const] : []),
]

/** 能力测试默认测这个种类的基础能力。 */
export const testCapabilityOf = (kind: Kind | undefined) =>
  kind === 'embedding' ? 'embedding' : kind === 'rerank' ? 'rerank' : 'text'

const EMBEDDING_KEY_RE =
  /(?:^|[-_/.:])(embed|embeddings|text-embedding|bge-(?:large|base|small|m3)|gte-|e5-|m3e|jina-embeddings|voyage)(?:$|[-_/.:\d])/i
const VISION_KEY_RE =
  /(?:gpt-4o|gpt-4\.1|gpt-5|claude-3|claude-4|gemini-|vl|vision|pixtral|omni|glm-4v|qvq|multimodal)/i
const RERANK_KEY_RE = /(?:rerank|bge-reranker|jina-reranker)/i

/**
 * 远程目录拉取时的前端智能预设：严格遵循协议允许的种类与模式边界，
 * 让用户勾选模型后即可一键启用导入，同时保留按行微调能力。
 */
export function inferCatalogDraft(
  protocol: Protocol,
  modelKey: string,
  displayName?: string | null
): {
  displayName: string
  kind: Kind
  apiMode: Mode
  capabilities: Capability[]
  hintCategory: 'chat' | 'vision' | 'embedding' | 'rerank'
} {
  const cleanName = (displayName?.trim() || modelKey).slice(0, 100)
  const combined = `${modelKey} ${displayName ?? ''}`
  if (protocol === 'rerank_http') {
    return {
      displayName: cleanName,
      kind: 'rerank',
      apiMode: 'rerank',
      capabilities: ['text_input', 'rerank'],
      hintCategory: 'rerank',
    }
  }
  if (
    (protocol === 'openai' || protocol === 'openai_compatible' || protocol === 'gemini') &&
    EMBEDDING_KEY_RE.test(combined) &&
    !RERANK_KEY_RE.test(combined)
  ) {
    return {
      displayName: cleanName,
      kind: 'embedding',
      apiMode: 'embeddings',
      capabilities: ['text_input', 'embedding'],
      hintCategory: 'embedding',
    }
  }
  const apiMode: Mode =
    protocol === 'anthropic'
      ? 'messages'
      : protocol === 'gemini'
        ? 'generate_content'
        : 'chat_completions'
  const hasVision = VISION_KEY_RE.test(combined)
  const capabilities: Capability[] = [
    'text_input',
    'text_output',
    ...(hasVision ? (['image_input'] as const) : []),
    'structured_output',
    'tool_calling',
    'streaming',
  ]
  return {
    displayName: cleanName,
    kind: 'language',
    apiMode,
    capabilities,
    hintCategory: hasVision ? 'vision' : 'chat',
  }
}

/** 根据供应商协议与根地址生成单行接口端点预览。 */
export function buildEndpointPreview(protocol: Protocol, baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  if (protocol === 'anthropic') return `${trimmed}/messages`
  if (protocol === 'gemini') return `${trimmed}/models/{model}:generateContent`
  if (protocol === 'rerank_http') return `${trimmed}/rerank`
  return `${trimmed}/chat/completions`
}
