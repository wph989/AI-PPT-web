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
