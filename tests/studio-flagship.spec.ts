import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { publicValidator } from '@aippt/protocol/validate'
import type {
  AiModel,
  AiProvider,
  AiRemoteModel,
  AiTest,
  Deck,
  DocumentModel,
  KnowledgeBase,
  SourceChunk,
  SourceDocument,
  Task,
} from '@aippt/protocol/types'
import { draftFixture, draftIds, draftNow } from './page-draft-fixture'
import { protocolResponse, unloadFixturePage } from './protocol-fixture'

test.afterEach(unloadFixturePage)

const screenDir = resolve(process.cwd(), 'test-results/flagship-screens')

function buildCoverModel(
  deckId: string,
  idx: number,
  bgHex: string,
  accentHex: string,
  headline: string,
  subtitle: string
): DocumentModel {
  const { workspace } = draftFixture()
  const base = structuredClone(workspace.documentModel)
  const uid = (n: number) => `00000000-0000-4000-8000-${String(idx * 100 + n).padStart(12, '0')}`
  const slideId = uid(1)
  const barId = uid(2)
  const cardId = uid(3)
  const titleId = uid(4)
  const subId = uid(5)
  const isDark = bgHex.startsWith('#0') || bgHex.startsWith('#1')

  base.deckId = deckId
  base.slideOrder = [slideId]
  base.pages = [
    {
      slideId,
      slideRevision: 1,
      layoutRef: null,
      background: {
        kind: 'solid',
        color: { kind: 'srgb', value: bgHex, alpha: 1 },
      },
      notes: '',
      sourceBindings: [],
      elementOrder: [cardId, barId, titleId, subId],
      elements: [
        {
          kind: 'shape',
          elementId: cardId,
          elementRevision: 1,
          parentId: null,
          geometry: {
            x: 36,
            y: 36,
            width: 648,
            height: 333,
            rotation: 0,
            flipX: false,
            flipY: false,
          },
          style: {
            fill: {
              kind: 'solid',
              color: {
                kind: 'srgb',
                value: isDark ? '#1e293b' : '#ffffff',
                alpha: isDark ? 0.6 : 0.92,
              },
            },
            line: null,
            opacity: 1,
            shadow: null,
          },
          protection: {
            content: false,
            style: false,
            geometry: false,
            structure: false,
            brandPolicyRef: null,
            revision: 1,
          },
          overrides: { content: false, style: false, geometry: false, layout: false },
          originRef: null,
          sourceBindings: [],
          content: {
            geometrySource: { kind: 'preset', name: 'rect', adjustments: [] },
            text: null,
          },
        },
        {
          kind: 'shape',
          elementId: barId,
          elementRevision: 1,
          parentId: null,
          geometry: { x: 64, y: 74, width: 76, height: 8, rotation: 0, flipX: false, flipY: false },
          style: {
            fill: { kind: 'solid', color: { kind: 'srgb', value: accentHex, alpha: 1 } },
            line: null,
            opacity: 1,
            shadow: null,
          },
          protection: {
            content: false,
            style: false,
            geometry: false,
            structure: false,
            brandPolicyRef: null,
            revision: 1,
          },
          overrides: { content: false, style: false, geometry: false, layout: false },
          originRef: null,
          sourceBindings: [],
          content: {
            geometrySource: { kind: 'preset', name: 'rect', adjustments: [] },
            text: null,
          },
        },
        {
          kind: 'text',
          elementId: titleId,
          elementRevision: 1,
          parentId: null,
          geometry: {
            x: 64,
            y: 108,
            width: 580,
            height: 110,
            rotation: 0,
            flipX: false,
            flipY: false,
          },
          style: {},
          originRef: null,
          sourceBindings: [],
          protection: {
            content: false,
            geometry: false,
            style: false,
            structure: false,
            brandPolicyRef: null,
            revision: 1,
          },
          overrides: { content: false, geometry: false, style: false, layout: false },
          content: {
            paragraphs: [
              {
                paragraphId: uid(11),
                paragraphStyle: { lineSpacing: { kind: 'multiple', value: 1.25 } },
                runs: [
                  {
                    kind: 'text',
                    runId: uid(12),
                    text: headline,
                    runStyle: {
                      fontSize: 30,
                      bold: true,
                      color: {
                        kind: 'srgb',
                        value: isDark ? '#f8fafc' : '#0f172a',
                        alpha: 1,
                      },
                    },
                  },
                ],
              },
            ],
            textFrame: {
              direction: 'horizontal',
              overflow: 'error',
              verticalAlign: 'top',
              margins: { left: 0, right: 0, top: 0, bottom: 0 },
            },
          },
        },
        {
          kind: 'text',
          elementId: subId,
          elementRevision: 1,
          parentId: null,
          geometry: {
            x: 64,
            y: 236,
            width: 560,
            height: 80,
            rotation: 0,
            flipX: false,
            flipY: false,
          },
          style: {},
          originRef: null,
          sourceBindings: [],
          protection: {
            content: false,
            geometry: false,
            style: false,
            structure: false,
            brandPolicyRef: null,
            revision: 1,
          },
          overrides: { content: false, geometry: false, style: false, layout: false },
          content: {
            paragraphs: [
              {
                paragraphId: uid(21),
                paragraphStyle: { lineSpacing: { kind: 'multiple', value: 1.45 } },
                runs: [
                  {
                    kind: 'text',
                    runId: uid(22),
                    text: subtitle,
                    runStyle: {
                      fontSize: 15,
                      color: {
                        kind: 'srgb',
                        value: isDark ? '#94a3b8' : '#475569',
                        alpha: 1,
                      },
                    },
                  },
                ],
              },
            ],
            textFrame: {
              direction: 'horizontal',
              overflow: 'error',
              verticalAlign: 'top',
              margins: { left: 0, right: 0, top: 0, bottom: 0 },
            },
          },
        },
      ],
    },
  ]
  expect(publicValidator.check('DocumentModel', base)).toEqual([])
  return base
}

async function installStudioFlagshipFixtures(page: Page, beforeTestResponse?: () => Promise<void>) {
  const ownerId = draftIds.deck
  const decks: Deck[] = [
    {
      id: '00000000-0000-4000-8000-000000000101',
      workspaceId: null,
      title: '2026 集团 AI 原生战略与经营路线图',
      revision: 3,
      status: 'completed',
      currentVersionId: '00000000-0000-4000-8000-000000000201',
      templateVersionId: null,
      favorite: true,
      updatedAt: '2026-12-19T14:30:00Z',
      trashedAt: null,
      ownerId,
    },
    {
      id: '00000000-0000-4000-8000-000000000102',
      workspaceId: null,
      title: 'PageCraft 智能演示工作台 3.0 发布会主题演讲',
      revision: 5,
      status: 'completed',
      currentVersionId: '00000000-0000-4000-8000-000000000202',
      templateVersionId: null,
      favorite: true,
      updatedAt: '2026-12-19T11:15:00Z',
      trashedAt: null,
      ownerId,
    },
    {
      id: '00000000-0000-4000-8000-000000000103',
      workspaceId: null,
      title: '企业级多模态 RAG 知识引擎技术白皮书',
      revision: 2,
      status: 'generating',
      currentVersionId: '00000000-0000-4000-8000-000000000203',
      templateVersionId: null,
      favorite: false,
      updatedAt: '2026-12-18T19:40:00Z',
      trashedAt: null,
      ownerId,
    },
    {
      id: '00000000-0000-4000-8000-000000000104',
      workspaceId: null,
      title: 'Q4 亚太区核心客户增长与商业化复盘',
      revision: 1,
      status: 'draft',
      currentVersionId: '00000000-0000-4000-8000-000000000204',
      templateVersionId: null,
      favorite: false,
      updatedAt: '2026-12-17T09:20:00Z',
      trashedAt: null,
      ownerId,
    },
  ]

  const deckCovers = new Map<string, DocumentModel>([
    [
      decks[0]!.id,
      buildCoverModel(
        decks[0]!.id,
        31,
        '#0f172a',
        '#14b8a6',
        '2026 AI 原生战略路线图',
        '集团经营管理委员会 · 年度核心战略规划与关键指标拆解'
      ),
    ],
    [
      decks[1]!.id,
      buildCoverModel(
        decks[1]!.id,
        32,
        '#f1f5f9',
        '#0d9488',
        'PageCraft Studio 3.0',
        '新一代知识驱动叙事画布与企业级视觉资产中心'
      ),
    ],
    [
      decks[2]!.id,
      buildCoverModel(
        decks[2]!.id,
        33,
        '#18181b',
        '#38bdf8',
        '多模态 RAG 知识引擎架构',
        '混合检索 · 细粒度版面分块 · 端到端溯源引用'
      ),
    ],
    [
      decks[3]!.id,
      buildCoverModel(
        decks[3]!.id,
        34,
        '#eef2ff',
        '#6366f1',
        'Q4 商业化增长与渠道复盘',
        'ARR 同比增长 142% · 企业续约率与行业标杆案例'
      ),
    ],
  ])

  const providers: AiProvider[] = [
    {
      id: '00000000-0000-4000-8000-000000000401',
      revision: 2,
      scope: 'personal',
      workspaceId: null,
      name: '薄荷聚合 API',
      protocol: 'openai_compatible',
      baseUrl: 'https://x666.me/v1',
      authMode: 'api_key',
      enabled: true,
      credentialState: 'configured',
      apiKeyHint: 'sk-...cwPo',
      apiKeyUpdatedAt: '2026-12-19T12:21:38Z',
      credentialRevision: 1,
      lastTest: null,
      deletedAt: null,
      createdAt: draftNow,
      updatedAt: '2026-12-19T12:21:38Z',
      deletionImpact: null,
      ownerId,
      visibility: 'private',
    },
    {
      id: '00000000-0000-4000-8000-000000000402',
      revision: 1,
      scope: 'personal',
      workspaceId: null,
      name: 'OpenAI Official',
      protocol: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      authMode: 'api_key',
      enabled: true,
      credentialState: 'configured',
      apiKeyHint: 'sk-...9fA2',
      apiKeyUpdatedAt: '2026-12-18T10:00:00Z',
      credentialRevision: 1,
      lastTest: null,
      deletedAt: null,
      createdAt: draftNow,
      updatedAt: draftNow,
      deletionImpact: null,
      ownerId,
      visibility: 'private',
    },
    {
      id: '00000000-0000-4000-8000-000000000403',
      revision: 1,
      scope: 'personal',
      workspaceId: null,
      name: 'Anthropic Claude',
      protocol: 'anthropic',
      baseUrl: 'https://api.anthropic.com',
      authMode: 'api_key',
      enabled: true,
      credentialState: 'configured',
      apiKeyHint: 'sk-ant-...71Kx',
      apiKeyUpdatedAt: '2026-12-18T08:00:00Z',
      credentialRevision: 1,
      lastTest: null,
      deletedAt: null,
      createdAt: draftNow,
      updatedAt: draftNow,
      deletionImpact: null,
      ownerId,
      visibility: 'private',
    },
    {
      id: '00000000-0000-4000-8000-000000000404',
      revision: 1,
      scope: 'personal',
      workspaceId: null,
      name: 'DeepSeek 深度求索',
      protocol: 'openai_compatible',
      baseUrl: 'https://api.deepseek.com/v1',
      authMode: 'api_key',
      enabled: false,
      credentialState: 'not_configured',
      apiKeyHint: null,
      apiKeyUpdatedAt: null,
      credentialRevision: 0,
      lastTest: null,
      deletedAt: null,
      createdAt: draftNow,
      updatedAt: draftNow,
      deletionImpact: null,
      ownerId,
      visibility: 'private',
    },
  ]

  const registeredModels: AiModel[] = [
    {
      id: '00000000-0000-4000-8000-000000000501',
      revision: 1,
      scope: 'personal',
      workspaceId: null,
      access: 'owned',
      providerName: '薄荷聚合 API',
      protocol: 'openai_compatible',
      providerId: providers[0]!.id,
      modelKey: 'claude-sonnet-4-20250514',
      displayName: 'Claude Sonnet 4',
      kind: 'language',
      apiMode: 'chat_completions',
      capabilities: [
        'text_input',
        'image_input',
        'text_output',
        'structured_output',
        'tool_calling',
        'streaming',
      ],
      timeoutSeconds: 60,
      temperature: 0.4,
      maxTokens: 8192,
      extraRetries: 1,
      parameters: {},
      embeddingSpaceId: null,
      enabled: true,
      availability: 'available',
      embeddingCompatibility: 'not_applicable',
      lastTest: null,
      deletedAt: null,
      createdAt: draftNow,
      updatedAt: draftNow,
      supportedParameters: ['temperature', 'maxTokens'],
      deletionImpact: null,
      embeddingInputType: null,
      contextWindowTokens: 200000,
      tokenCountingMode: 'conservative_estimate',
      ownerId,
      visibility: 'private',
    },
    {
      id: '00000000-0000-4000-8000-000000000502',
      revision: 1,
      scope: 'personal',
      workspaceId: null,
      access: 'owned',
      providerName: '薄荷聚合 API',
      protocol: 'openai_compatible',
      providerId: providers[0]!.id,
      modelKey: 'gpt-4.1',
      displayName: 'GPT-4.1',
      kind: 'language',
      apiMode: 'chat_completions',
      capabilities: [
        'text_input',
        'image_input',
        'text_output',
        'structured_output',
        'tool_calling',
        'streaming',
      ],
      timeoutSeconds: 60,
      temperature: 0.3,
      maxTokens: 8192,
      extraRetries: 1,
      parameters: {},
      embeddingSpaceId: null,
      enabled: true,
      availability: 'available',
      embeddingCompatibility: 'not_applicable',
      lastTest: null,
      deletedAt: null,
      createdAt: draftNow,
      updatedAt: draftNow,
      supportedParameters: ['temperature', 'maxTokens'],
      deletionImpact: null,
      embeddingInputType: null,
      contextWindowTokens: 128000,
      tokenCountingMode: 'conservative_estimate',
      ownerId,
      visibility: 'private',
    },
    {
      id: '00000000-0000-4000-8000-000000000503',
      revision: 1,
      scope: 'personal',
      workspaceId: null,
      access: 'owned',
      providerName: '薄荷聚合 API',
      protocol: 'openai_compatible',
      providerId: providers[0]!.id,
      modelKey: 'deepseek-r1-0528',
      displayName: 'DeepSeek R1 (0528)',
      kind: 'language',
      apiMode: 'chat_completions',
      capabilities: ['text_input', 'text_output', 'streaming'],
      timeoutSeconds: 90,
      temperature: 0.6,
      maxTokens: 8192,
      extraRetries: 1,
      parameters: {},
      embeddingSpaceId: null,
      enabled: true,
      availability: 'available',
      embeddingCompatibility: 'not_applicable',
      lastTest: null,
      deletedAt: null,
      createdAt: draftNow,
      updatedAt: draftNow,
      supportedParameters: ['temperature', 'maxTokens'],
      deletionImpact: null,
      embeddingInputType: null,
      contextWindowTokens: 64000,
      tokenCountingMode: 'conservative_estimate',
      ownerId,
      visibility: 'private',
    },
    {
      id: '00000000-0000-4000-8000-000000000504',
      revision: 1,
      scope: 'personal',
      workspaceId: null,
      access: 'owned',
      providerName: '薄荷聚合 API',
      protocol: 'openai_compatible',
      providerId: providers[0]!.id,
      modelKey: 'bge-m3',
      displayName: 'BAAI BGE-M3 Multilingual',
      kind: 'embedding',
      apiMode: 'embeddings',
      capabilities: ['text_input', 'embedding'],
      timeoutSeconds: 30,
      temperature: null,
      maxTokens: null,
      extraRetries: 1,
      parameters: { dimensions: 1024 },
      embeddingSpaceId: 'bge-m3-1024',
      enabled: true,
      availability: 'available',
      embeddingCompatibility: 'verified',
      lastTest: null,
      deletedAt: null,
      createdAt: draftNow,
      updatedAt: draftNow,
      supportedParameters: ['dimensions'],
      deletionImpact: null,
      embeddingInputType: 'text',
      contextWindowTokens: 8192,
      tokenCountingMode: 'conservative_estimate',
      ownerId,
      visibility: 'private',
    },
    {
      id: '00000000-0000-4000-8000-000000000505',
      revision: 1,
      scope: 'personal',
      workspaceId: null,
      access: 'owned',
      providerName: '薄荷聚合 API',
      protocol: 'openai_compatible',
      providerId: providers[0]!.id,
      modelKey: 'bge-reranker-v2-m3',
      displayName: 'BGE Reranker v2 M3',
      kind: 'rerank',
      apiMode: 'rerank',
      capabilities: ['text_input', 'rerank'],
      timeoutSeconds: 30,
      temperature: null,
      maxTokens: null,
      extraRetries: 1,
      parameters: {},
      embeddingSpaceId: null,
      enabled: false,
      availability: 'disabled',
      embeddingCompatibility: 'not_applicable',
      lastTest: null,
      deletedAt: null,
      createdAt: draftNow,
      updatedAt: draftNow,
      supportedParameters: [],
      deletionImpact: null,
      embeddingInputType: null,
      contextWindowTokens: 8192,
      tokenCountingMode: 'conservative_estimate',
      ownerId,
      visibility: 'private',
    },
  ]

  // 68 remote models across Chat / Vision / Embedding / Rerank to showcase auto-full-fetch + client-side numbered pagination (7 pages)
  const featuredCatalog: AiRemoteModel[] = [
    { modelKey: 'gpt-4.1-mini-2025-04-14', displayName: 'GPT-4.1 Mini', suggestedKind: 'language' },
    { modelKey: 'claude-opus-4-20250514', displayName: 'Claude Opus 4', suggestedKind: 'language' },
    {
      modelKey: 'gemini-2.5-pro-preview-06-05',
      displayName: 'Gemini 2.5 Pro',
      suggestedKind: 'language',
    },
    {
      modelKey: 'qwen2.5-vl-72b-instruct',
      displayName: 'Qwen 2.5 VL 72B Vision',
      suggestedKind: 'language',
    },
    {
      modelKey: 'text-embedding-3-large',
      displayName: 'OpenAI Embedding 3 Large',
      suggestedKind: 'embedding',
    },
    {
      modelKey: 'jina-reranker-v2-base-multilingual',
      displayName: 'Jina Reranker v2 Multilingual',
      suggestedKind: 'rerank',
    },
    { modelKey: 'deepseek-v3-0324', displayName: 'DeepSeek V3 (0324)', suggestedKind: 'language' },
    {
      modelKey: 'claude-sonnet-4-20250514',
      displayName: 'Claude Sonnet 4',
      suggestedKind: 'language',
    },
    { modelKey: 'gpt-4.1', displayName: 'GPT-4.1', suggestedKind: 'language' },
    {
      modelKey: 'glm-4.5-airx-vision',
      displayName: 'GLM-4.5 AirX Vision',
      suggestedKind: 'language',
    },
  ]
  const extraCatalog: AiRemoteModel[] = Array.from({ length: 58 }, (_, i) => {
    const idx = i + 11
    const kind = idx % 7 === 0 ? 'embedding' : idx % 9 === 0 ? 'rerank' : 'language'
    const prefix =
      kind === 'embedding'
        ? 'text-embedding-enterprise'
        : kind === 'rerank'
          ? 'cohere-rerank-multilingual'
          : idx % 3 === 0
            ? 'qwen3-vision-instruct'
            : 'llama-4-maverick-instruct'
    return {
      modelKey: `${prefix}-v${idx}`,
      displayName: `${prefix.replace(/-/g, ' ').toUpperCase()} #${idx}`,
      suggestedKind: kind,
    }
  })
  const fullRemoteCatalog = [...featuredCatalog, ...extraCatalog]

  const knowledgeBases: KnowledgeBase[] = [
    {
      id: '00000000-0000-4000-8000-000000000601',
      name: '2026 战略研报与经营资料库',
      description:
        '涵盖年度财务指引、亚太区行业白皮书、核心产品路线图及季度董事会纪要，供 AI 大纲起稿与事实溯源检索。',
      revision: 4,
      documentCount: 12,
      enabledDocumentCount: 11,
      ownerId,
      updatedAt: '2026-12-19T13:45:00Z',
      workspaceId: null,
      visibility: 'private',
    },
    {
      id: '00000000-0000-4000-8000-000000000602',
      name: 'PageCraft 企业品牌规范与客户案例集',
      description: '标准视觉话术、金融与制造标杆客户 ROI 案例、安全合规审计说明文档。',
      revision: 2,
      documentCount: 8,
      enabledDocumentCount: 8,
      ownerId,
      updatedAt: '2026-12-18T16:10:00Z',
      workspaceId: null,
      visibility: 'private',
    },
    {
      id: '00000000-0000-4000-8000-000000000603',
      name: '智能演示与多模态 Agent 架构研究',
      description: '大模型结构化排版论文、OOXML 渲染保真度评测报告与检索增强基准数据。',
      revision: 1,
      documentCount: 5,
      enabledDocumentCount: 5,
      ownerId,
      updatedAt: '2026-12-16T09:00:00Z',
      workspaceId: null,
      visibility: 'private',
    },
  ]

  const sourceDocs: SourceDocument[] = [
    {
      id: '00000000-0000-4000-8000-000000000701',
      knowledgeBaseId: knowledgeBases[0]!.id,
      title: '2026 集团 AI 原生产品战略规划白皮书',
      assetName: '2026-AI-Strategy-Whitepaper.pdf',
      fileType: 'pdf',
      revision: 3,
      status: 'available',
      enabled: true,
      currentVersionId: '00000000-0000-4000-8000-000000000801',
      indexGeneration: 3,
      activeTaskId: null,
      updatedAt: '2026-12-19T13:40:00Z',
      permissionVersion: 1,
      deletionRevision: 0,
      excerptPolicy: null,
      cleanupTaskId: null,
    },
    {
      id: '00000000-0000-4000-8000-000000000702',
      knowledgeBaseId: knowledgeBases[0]!.id,
      title: 'Q4 亚太区企业级订阅 ARR 增长财务分析',
      assetName: 'Q4-APAC-ARR-Financial-Review.docx',
      fileType: 'docx',
      revision: 2,
      status: 'available',
      enabled: true,
      currentVersionId: '00000000-0000-4000-8000-000000000802',
      indexGeneration: 3,
      activeTaskId: null,
      updatedAt: '2026-12-19T10:15:00Z',
      permissionVersion: 1,
      deletionRevision: 0,
      excerptPolicy: null,
      cleanupTaskId: null,
    },
    {
      id: '00000000-0000-4000-8000-000000000703',
      knowledgeBaseId: knowledgeBases[0]!.id,
      title: '董事会季度经营指标口径与客户留存基准',
      assetName: 'Board-Metrics-Benchmark-2026.pptx',
      fileType: 'pptx',
      revision: 1,
      status: 'available',
      enabled: true,
      currentVersionId: '00000000-0000-4000-8000-000000000803',
      indexGeneration: 2,
      activeTaskId: null,
      updatedAt: '2026-12-18T17:20:00Z',
      permissionVersion: 1,
      deletionRevision: 0,
      excerptPolicy: null,
      cleanupTaskId: null,
    },
    {
      id: '00000000-0000-4000-8000-000000000704',
      knowledgeBaseId: knowledgeBases[0]!.id,
      title: '多模态文档分块与重排模型评测记录',
      assetName: 'rag-chunking-evaluation.md',
      fileType: 'md',
      revision: 1,
      status: 'processing',
      enabled: true,
      currentVersionId: null,
      indexGeneration: 2,
      activeTaskId: '00000000-0000-4000-8000-000000000901',
      updatedAt: '2026-12-19T13:44:00Z',
      permissionVersion: 1,
      deletionRevision: 0,
      excerptPolicy: null,
      cleanupTaskId: null,
    },
  ]

  const sourceChunks: SourceChunk[] = Array.from({ length: 14 }, (_, idx) => ({
    id: `00000000-0000-4000-8000-${String(850 + idx).padStart(12, '0')}`,
    versionId: '00000000-0000-4000-8000-000000000801',
    page: Math.floor(idx / 2) + 3,
    section:
      idx % 3 === 0
        ? '§ 2.1 企业级 AI 演示生产力核心飞轮'
        : idx % 3 === 1
          ? '§ 3.2 知识库溯源引用与版面自适应机制'
          : '§ 4.1 2026 年度 ARR 增长与续约率目标',
    text:
      idx === 0
        ? '企业级演示创作的核心瓶颈已从「单页视觉美化」转向「私有研报知识的精准结构化表达」。通过将多格式 PDF/DOCX/PPTX 文档解析为带页码与章节锚点的语义分块，AI 可在起稿阶段实现每一条关键经营数据 100% 关联原始出处。'
        : idx === 1
          ? '2026 年产品路线图聚焦三大支柱：(1) 零嵌套沉浸式创作工作台，支持一句话关联知识库与母版直接生成全套汇报；(2) 双阶段混合检索（BM25 + BGE-M3 稠密向量 + Cross-Encoder 重排）；(3) 桌面级高保真 16:9 画布微调与原生 OOXML 导出。'
          : `第 ${idx + 1} 号语义分块：亚太区大型政企与科技客户在季度经营复盘、投委会汇报及技术白皮书宣讲三类高频场景中，平均单份文稿制作耗时由 6.5 小时缩短至 28 分钟，关键结论引用准确率达 99.2%。`,
    ocrConfidence: 0.99,
    needsReview: false,
    location: {
      kind: 'paragraph',
      page: Math.floor(idx / 2) + 3,
      section: '§ 2.1 核心指标',
      sourcePart: null,
      structuralId: `p-${idx + 1}`,
      startOffset: idx * 180,
      endOffset: (idx + 1) * 180,
      bboxPt: null,
    },
    contentSha256: 'a'.repeat(64),
    generation: 3,
    chunkerVersion: 'semantic-v2',
    unitContext: '2026 集团 AI 原生产品战略规划白皮书',
    mediaAssetId: null,
  }))

  await page.route('**/api/v1/**', async (route) => {
    const reqUrl = new URL(route.request().url())
    const path = reqUrl.pathname.replace('/api/v1', '')

    if (path.endsWith('/events')) {
      return route.fulfill(protocolResponse({ contentType: 'text/event-stream', body: '' }))
    }

    const coverMatch = path.match(/^\/decks\/([^/]+)\/cover$/)
    if (coverMatch) {
      const model = deckCovers.get(coverMatch[1]!) ?? deckCovers.values().next().value!
      return route.fulfill(protocolResponse({ json: model }))
    }

    if (path === '/me') {
      return route.fulfill(
        protocolResponse({
          json: {
            user: { id: ownerId, displayName: '林知微' },
            csrfToken: 'studio-csrf',
            personalActions: [
              'deck.read',
              'deck.create',
              'deck.edit',
              'deck.save',
              'deck.manage',
              'authoring.read',
              'authoring.write',
              'ai.use',
              'ai.read',
              'ai.manage',
              'task.read',
              'source.read',
              'source.manage',
              'knowledge.read',
              'knowledge.manage',
              'template.read',
              'template.manage',
              'asset.read',
              'export.read',
            ],
            platformActions: ['platform.admin', 'user.manage', 'role.manage', 'runtime.read'],
            session: {
              createdAt: draftNow,
              idleExpiresAt: '2026-12-20T12:00:00Z',
              absoluteExpiresAt: '2026-12-25T12:00:00Z',
              authorizationRevision: 1,
              identityCheckedAt: draftNow,
            },
          },
        })
      )
    }

    if (path === '/workspaces') {
      return route.fulfill(
        protocolResponse({
          json: {
            items: [
              {
                id: '00000000-0000-4000-8000-000000000911',
                name: '集团战略与品牌中心',
                revision: 1,
                actions: ['deck.read', 'knowledge.read'],
              },
              {
                id: '00000000-0000-4000-8000-000000000912',
                name: 'AI 产品研究院',
                revision: 1,
                actions: ['deck.read', 'knowledge.read'],
              },
            ],
            nextCursor: null,
            totalCount: 2,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (path === '/decks') {
      return route.fulfill(
        protocolResponse({
          json: {
            items: decks,
            nextCursor: null,
            totalCount: decks.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (path === '/ai/providers') {
      return route.fulfill(
        protocolResponse({
          json: {
            items: providers,
            nextCursor: null,
            totalCount: providers.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    const model = registeredModels[0]!
    const provider = providers[0]!
    const isModelTest = path.startsWith(`/ai/models/${model.id}`)
    const target = isModelTest ? model : provider
    const targetPath = `/ai/${isModelTest ? 'models' : 'providers'}/${target.id}`
    const modelTestId = '00000000-0000-4000-8000-000000000801'
    const providerTestId = '00000000-0000-4000-8000-000000000802'
    if (path === targetPath) {
      if (!isModelTest && route.request().method() === 'PATCH') {
        const patch = route.request().postDataJSON()
        if (patch.baseUrl) provider.baseUrl = patch.baseUrl
        if (patch.apiKey) provider.credentialRevision++
        provider.revision++
        provider.lastTest = null
        model.lastTest = null
      }
      return route.fulfill(protocolResponse({ json: target, headers: { etag: '"1"' } }))
    }
    if (path === `${targetPath}/tests` && route.request().method() === 'POST') {
      const taskId = isModelTest ? modelTestId : providerTestId
      return route.fulfill(
        protocolResponse({
          status: 202,
          json: {
            requestId: taskId,
            resourceId: taskId,
            taskId,
            statusUrl: `/api/v1/tasks/${taskId}`,
            resourceUrl: `/api/v1/tasks/${taskId}`,
          },
        })
      )
    }
    if (path === `/tasks/${modelTestId}` || path === `/tasks/${providerTestId}`) {
      const id = path.endsWith(modelTestId) ? modelTestId : providerTestId
      const modelFailed = id === modelTestId
      const result = {
        id,
        scope: 'personal',
        workspaceId: null,
        providerId: provider.id,
        modelId: modelFailed ? model.id : null,
        capability: modelFailed ? 'text' : 'catalog',
        status: modelFailed ? 'failed' : 'succeeded',
        configRevision: modelFailed ? model.revision : provider.revision,
        credentialRevision: provider.credentialRevision,
        stale: false,
        callLogId: null,
        previewAssetId: null,
        error: modelFailed
          ? {
              code: 'AI_TEST_FAILED',
              message: '模型未返回有效文本，请检查调用记录',
              classification: 'terminal',
              httpStatus: 200,
            }
          : null,
        createdAt: draftNow,
        finishedAt: draftNow,
        statusUrl: `/api/v1/tasks/${id}`,
        validity: {
          configFingerprint: '0'.repeat(64),
          adapterVersion: 'fixture-v1',
          policyRevision: 1,
          validForSeconds: 3600,
          state: modelFailed ? 'not_proven' : 'valid',
          validFrom: modelFailed ? null : draftNow,
          expiresAt: modelFailed ? null : '2026-10-13T01:00:00Z',
          invalidatedAt: null,
          reasons: [],
        },
      } satisfies AiTest
      const { createdAt: startedAt, ...fields } = result
      ;(modelFailed ? model : provider).lastTest = {
        id,
        startedAt,
        capability: fields.capability,
        status: fields.status,
        configRevision: fields.configRevision,
        credentialRevision: fields.credentialRevision,
        stale: fields.stale,
        finishedAt: fields.finishedAt,
        error: fields.error,
        validity: fields.validity,
      }
      const task = {
        ...draftFixture().task,
        id,
        deckId: null,
        capability: modelFailed ? 'ai.model.test' : 'ai.provider.test',
        state: 'succeeded',
        waitReason: null,
        waitEpisode: null,
        result,
        error: null,
        stepsUrl: `/api/v1/tasks/${id}/steps`,
      } satisfies Task
      expect(publicValidator.check('Task', task)).toEqual([])
      await beforeTestResponse?.()
      return route.fulfill(protocolResponse({ json: task }))
    }

    const remoteMatch = path.match(/^\/ai\/providers\/([^/]+)\/remote-models$/)
    if (remoteMatch) {
      const cursor = reqUrl.searchParams.get('cursor')
      const slice =
        cursor === 'page2' ? fullRemoteCatalog.slice(40) : fullRemoteCatalog.slice(0, 40)
      return route.fulfill(
        protocolResponse({
          json: {
            items: slice,
            nextCursor: cursor === 'page2' ? null : 'page2',
            totalCount: fullRemoteCatalog.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (path === '/ai/models') {
      const kind = reqUrl.searchParams.get('kind')
      const query = (reqUrl.searchParams.get('query') ?? '').toLowerCase()
      const filtered = registeredModels.filter((m) => {
        if (kind && m.kind !== kind) return false
        if (
          query &&
          !m.modelKey.toLowerCase().includes(query) &&
          !m.displayName.toLowerCase().includes(query)
        )
          return false
        return true
      })
      return route.fulfill(
        protocolResponse({
          json: {
            items: filtered,
            nextCursor: null,
            totalCount: filtered.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (path === '/knowledge-bases') {
      return route.fulfill(
        protocolResponse({
          json: {
            items: knowledgeBases,
            nextCursor: null,
            totalCount: knowledgeBases.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (/^\/knowledge-bases\/[^/]+\/documents$/.test(path)) {
      return route.fulfill(
        protocolResponse({
          json: {
            items: sourceDocs,
            nextCursor: null,
            totalCount: sourceDocs.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    if (/^\/source-documents\/[^/]+\/versions\/[^/]+\/chunks$/.test(path)) {
      const limit = Number(reqUrl.searchParams.get('limit') ?? '10')
      const cursor = reqUrl.searchParams.get('cursor')
      const start = cursor === 'chunk-p2' ? 10 : 0
      const items = sourceChunks.slice(start, start + limit)
      return route.fulfill(
        protocolResponse({
          json: {
            items,
            nextCursor: start === 0 && sourceChunks.length > limit ? 'chunk-p2' : null,
            totalCount: sourceChunks.length,
            snapshotAt: draftNow,
          },
        })
      )
    }

    return route.fulfill(
      protocolResponse({
        json: {
          items: [],
          nextCursor: null,
          totalCount: 0,
          snapshotAt: draftNow,
        },
        headers: { ETag: '"r1"' },
      })
    )
  })
}

test('captures flagship Studio UI screens & verifies desktop viewports and keyboard navigation', async ({
  page,
}) => {
  mkdirSync(screenDir, { recursive: true })
  await installStudioFlagshipFixtures(page)

  // Verify zero horizontal overflow across all 4 required desktop Chrome viewports
  for (const vp of [
    { width: 1440, height: 1000 },
    { width: 1920, height: 1000 },
    { width: 2560, height: 1000 },
    { width: 1440, height: 800 },
  ]) {
    await page.setViewportSize(vp)
    await page.goto('/#/decks')
    await expect(page.getByRole('heading', { name: '今天想和大家分享什么？' })).toBeVisible()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    )
    expect(overflow).toBeLessThanOrEqual(0)
  }

  // Set crisp 1440x980 desktop frame for flagship visual review screenshots
  await page.setViewportSize({ width: 1440, height: 980 })
  await page.goto('/#/decks')
  await expect(page.getByText('2026 AI 原生战略路线图')).toBeVisible()
  await page.waitForTimeout(550)

  // Verify cursor-tracking spotlight directive (v-spotlight) updates CSS coordinates on hover
  const firstBento = page.getByRole('button', { name: /空白 16:9 演示画布/ })
  await firstBento.hover()
  const spotOpacity = await firstBento.evaluate((el) => el.style.getPropertyValue('--spot-opacity'))
  expect(spotOpacity).toBe('1')
  await page.mouse.move(10, 10)

  // 1. Flagship 1 (Light Mode): Aurora Stage + Conic Beam Composer + Interactive Bento + 16:9 Gallery
  await page.screenshot({
    path: resolve(screenDir, '01-studio-home-light.png'),
  })

  // Test Command Palette keyboard shortcut (Ctrl+K -> Esc)
  await page.keyboard.press('Control+k')
  await expect(page.getByPlaceholder(/输入指令或快速跳转/i)).toBeVisible()
  await page.keyboard.press('Escape')

  // 2. Flagship 1 (Dark Mode): Toggle Dark Theme (View Transition circular reveal) & capture cosmos obsidian stage
  await page.getByRole('button', { name: '切换暗色模式' }).click()
  await page.waitForTimeout(550)
  await page.screenshot({
    path: resolve(screenDir, '02-studio-home-dark.png'),
  })

  // Switch back to Light Mode for crisp comparison of Settings & Model Catalog against user's original screenshots
  await page.getByRole('button', { name: '切换浅色模式' }).click()
  await page.waitForTimeout(550)

  // 3. Flagship 2a: Open Centered Two-Column Settings Modal (Ctrl+,) -> Cherry Studio AI Model Hub
  await page.keyboard.press('Control+,')
  const settingsDialog = page.getByRole('dialog', { name: /设置与 AI 模型中心|Studio Settings/i })
  await expect(settingsDialog).toBeVisible()
  await expect(settingsDialog.getByText('Claude Sonnet 4')).toBeVisible()
  await page.waitForTimeout(380)
  await page.screenshot({
    path: resolve(screenDir, '03-settings-ai-hub.png'),
  })

  // 4. Flagship 2b: Click [拉取模型目录] -> Auto-fetches all 68 models across pages, shows numbered pagination 1..7 & capability badges
  await settingsDialog.getByRole('button', { name: '拉取模型目录' }).click()
  const catalogDialog = page.getByRole('dialog', { name: /薄荷聚合 API · 远程模型目录/ })
  await expect(catalogDialog).toBeVisible()
  await expect(catalogDialog.getByText('共 68 个模型')).toBeVisible()
  // Select 3 models to demonstrate active selection highlight & [导入并启用 (3)] CTA
  await catalogDialog.getByText('gpt-4.1-mini-2025-04-14').click()
  await catalogDialog.getByText('claude-opus-4-20250514').click()
  await catalogDialog.getByText('qwen2.5-vl-72b-instruct').click()
  await expect(catalogDialog.getByRole('button', { name: '导入并启用 (3)' })).toBeVisible()
  await page.waitForTimeout(320)
  await page.screenshot({
    path: resolve(screenDir, '04-remote-catalog-paginated.png'),
  })

  // Close Catalog & Settings Modal cleanly
  await catalogDialog.getByRole('button', { name: '关闭', exact: true }).first().click()
  await page.keyboard.press('Escape')
  await expect(settingsDialog).toBeHidden()

  // 5. Flagship 3a: Navigate to Knowledge Base Studio -> RAG Pipeline Banner + Dataset Card Gallery
  await page.getByRole('button', { name: '知识库', exact: true }).click()
  await expect(page.getByText('2026 战略研报与经营资料库')).toBeVisible()
  await page.waitForTimeout(550)
  await page.screenshot({
    path: resolve(screenDir, '05-knowledge-gallery.png'),
  })

  // 6. Flagship 3b: Open Dataset Workbench (Document Table)
  await page
    .getByRole('button', { name: /管理文档/ })
    .first()
    .click()
  await expect(page.getByText('2026 集团 AI 原生产品战略规划白皮书')).toBeVisible()
  await page.waitForTimeout(420)
  await page.screenshot({
    path: resolve(screenDir, '06-knowledge-documents.png'),
  })

  // 7. Flagship 3c: Switch to Chunk Inspector (解析分块预览) with full-text cards, page/section pills & pagination
  await page.getByRole('button', { name: '解析分块预览' }).click()
  await expect(page.getByText(/企业级演示创作的核心瓶颈/)).toBeVisible()
  await page.waitForTimeout(420)
  await page.screenshot({
    path: resolve(screenDir, '07-knowledge-chunks.png'),
  })
})

test('shows the outcome of provider and model tests separately from queue success', async ({
  page,
}) => {
  await installStudioFlagshipFixtures(page)
  await page.goto('/#/decks')
  await expect(page.getByRole('heading', { name: '今天想和大家分享什么？' })).toBeVisible()
  await page.keyboard.press('Control+,')
  const settings = page.getByRole('dialog', { name: /设置与 AI 模型中心|Studio Settings/i })
  const model = settings.getByRole('row').filter({ hasText: 'Claude Sonnet 4' })
  await model.getByRole('button', { name: '测试', exact: true }).click()
  await expect(settings.getByRole('alert')).toContainText('模型未返回有效文本')
  await expect(model).toContainText('测试失败')
  await expect(model).not.toContainText('测试通过')
  await settings.getByRole('button', { name: '连通测试' }).click()
  await expect(settings.getByRole('status').filter({ hasText: '薄荷聚合 API' })).toContainText(
    '测试通过'
  )
  const url = settings.getByPlaceholder('https://api.openai.com/v1')
  await url.fill('https://new.example.com/v1')
  await url.press('Enter')
  await expect(settings.getByText('测试通过', { exact: true })).toHaveCount(0)
  await expect(settings.getByRole('button', { name: '更新', exact: true })).toBeDisabled()
  await settings.getByRole('button', { name: '连通测试' }).click()
  await expect(settings.getByText('测试通过', { exact: true }).first()).toBeVisible()
  const key = settings.getByPlaceholder('粘贴新 API 密钥覆盖保存…')
  await key.fill('fixture-new-key')
  await key.press('Enter')
  await expect(settings.getByText('测试通过', { exact: true })).toHaveCount(0)
})

test('ignores a late test response after the provider configuration changes', async ({ page }) => {
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await installStudioFlagshipFixtures(page, () => gate)
  await page.goto('/#/decks')
  await expect(page.getByRole('heading', { name: '今天想和大家分享什么？' })).toBeVisible()
  await page.keyboard.press('Control+,')
  const settings = page.getByRole('dialog', { name: /设置与 AI 模型中心|Studio Settings/i })
  const testButton = settings.getByRole('button', { name: '连通测试' })
  const taskPath = '**/tasks/*802'
  const pending = page.waitForRequest(taskPath)
  await testButton.click()
  await pending
  const url = settings.getByPlaceholder('https://api.openai.com/v1')
  await url.fill('https://changed.example.com/v1')
  await url.press('Enter')
  await expect(testButton).toBeEnabled()
  const response = page.waitForResponse(taskPath)
  release()
  await (await response).finished()
  mkdirSync(screenDir, { recursive: true })
  for (const [width, height] of [
    [1440, 800],
    [1440, 1000],
    [1920, 1000],
    [2560, 1000],
  ] as const) {
    await page.setViewportSize({ width, height })
    await expect(url).toHaveValue('https://changed.example.com/v1')
    await expect(settings.getByText('测试通过', { exact: true })).toHaveCount(0)
    await expect(testButton).toBeInViewport()
    await page.screenshot({ path: resolve(screenDir, `provider-${width}x${height}.png`) })
  }
})
