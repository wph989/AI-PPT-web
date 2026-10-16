import { createHash } from 'node:crypto'
import type {
  GeneratedPageDraft,
  PageDraftEnvelope,
  Task,
  WorkspaceSnapshot,
} from '@aippt/protocol/types'

export const draftIds = {
  deck: '00000000-0000-4000-8000-000000000001',
  slide: '00000000-0000-4000-8000-000000000002',
  task: '00000000-0000-4000-8000-000000000003',
  step: '00000000-0000-4000-8000-000000000004',
  shape: '00000000-0000-4000-8000-000000000005',
}
export const draftNow = '2026-10-13T00:00:00Z'
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value !== null && typeof value === 'object')
    return (
      '{' +
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => JSON.stringify(k) + ':' + canonical(v))
        .join(',') +
      '}'
    )
  return JSON.stringify(value)
}
export const hash = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex')
export function draftFixture(): {
  envelope: PageDraftEnvelope
  workspace: WorkspaceSnapshot
  task: Task
} {
  const theme: GeneratedPageDraft['environment']['theme'] = {
    themeId: draftIds.deck,
    templateVersionId: null,
    colors: [
      'dk1',
      'lt1',
      'dk2',
      'lt2',
      'accent1',
      'accent2',
      'accent3',
      'accent4',
      'accent5',
      'accent6',
      'hlink',
      'folHlink',
    ].map((token) => ({
      token,
      color: { kind: 'srgb', value: '#3157d5', alpha: 1 },
    })) as GeneratedPageDraft['environment']['theme']['colors'],
    fonts: [
      'majorLatin',
      'minorLatin',
      'majorEastAsian',
      'minorEastAsian',
      'majorComplex',
      'minorComplex',
    ].map((token) => ({
      token,
      font: { kind: 'explicit', fontFamily: 'sans-serif', fontAssetRef: null },
    })) as GeneratedPageDraft['environment']['theme']['fonts'],
  }
  const environment = {
    pageSize: { width: 720, height: 405 },
    theme,
    templateRef: null,
    resourceManifest: [],
    fontManifest: [],
    masterBindings: [],
    layoutBindings: [],
  }
  const semanticPage: GeneratedPageDraft['semanticPage'] = {
    slideId: draftIds.slide,
    slideRevision: 1,
    layoutRef: null,
    background: null,
    elementOrder: [draftIds.shape],
    elements: [
      {
        kind: 'shape',
        elementId: draftIds.shape,
        elementRevision: 1,
        parentId: null,
        geometry: { x: 10, y: 20, width: 180, height: 80, rotation: 0, flipX: false, flipY: false },
        style: {
          fill: { kind: 'solid', color: { kind: 'srgb', value: '#3157d5', alpha: 1 } },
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
        content: { geometrySource: { kind: 'preset', name: 'rect', adjustments: [] }, text: null },
      },
    ],
    notes: '来源记录保留在备注。',
    sourceBindings: [],
  }
  const svgMarkup =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 810"><rect id="card" x="20" y="40" width="360" height="160" fill="#3157d5" /></svg>'
  const body = {
    schemaVersion: 1 as const,
    deckId: draftIds.deck,
    taskId: draftIds.task,
    stepId: draftIds.step,
    slideId: draftIds.slide,
    stepGeneration: 1,
    planVersion: 1,
    mode: 'generate' as const,
    inputHash: hash('input'),
    svgMarkup,
    svgSha256: createHash('sha256').update(svgMarkup).digest('hex'),
    semanticPage,
    identityMap: [
      { localKey: 'card', businessId: draftIds.shape, role: 'element' as const, svgNodeId: 'card' },
    ],
    deletedLocalKeys: [],
    environment: {
      ...environment,
      environmentHash: hash(environment),
      fontManifestHash: hash([]),
      resourceManifestHash: hash([]),
    },
    capabilityVersion: 'aippt-svg-v1',
  }
  const draft = { ...body, draftHash: hash(body) }
  const receipt: PageDraftEnvelope['receipt'] = {
    taskId: draftIds.task,
    stepId: draftIds.step,
    stepGeneration: 1,
    draftHash: draft.draftHash,
    candidateId: null,
    candidateSha256: null,
    state: 'awaiting_conversion',
    operationId: null,
    contentRevision: null,
    proposalMessageId: null,
    issues: [],
    updatedAt: draftNow,
  }
  const deck: WorkspaceSnapshot['deck'] = {
    id: draftIds.deck,
    ownerId: draftIds.deck,
    workspaceId: null,
    title: '页面草稿验收',
    revision: 1,
    status: 'draft',
    currentVersionId: null,
    templateVersionId: null,
    favorite: false,
    updatedAt: draftNow,
    trashedAt: null,
  }
  const workspace: WorkspaceSnapshot = {
    deck,
    brief: null,
    outline: null,
    sourcePolicy: {
      deckId: draftIds.deck,
      version: 1,
      revision: 1,
      policy: {
        mode: 'selected_only',
        knowledgeBaseIds: [],
        sourceVersionIds: [],
        webSearch: false,
        imageSearch: false,
        priority: ['user_material'],
      },
      affectedCitationCount: 0,
    },
    activeTaskIds: [draftIds.task],
    activeTasksTruncated: false,
    pendingOperationIds: [],
    pendingOperationsTruncated: false,
    eventCursor: 'fixture',
    documentModel: {
      schemaVersion: 1,
      deckId: draftIds.deck,
      contentRevision: 1,
      structureRevision: 1,
      environmentRevision: 1,
      ...environment,
      slideOrder: [],
      pages: [],
    },
    writeControl: {
      mode: 'generating',
      controlEpoch: 1,
      generationTaskId: draftIds.task,
      revision: 1,
    },
  }
  const task: Task = {
    id: draftIds.task,
    ownerId: draftIds.deck,
    workspaceId: null,
    deckId: draftIds.deck,
    capability: 'agent.execute',
    state: 'waiting',
    revision: 1,
    planVersion: 1,
    attemptNumber: 1,
    progress: {
      phase: 'frontend_conversion',
      completedUnits: 0,
      totalUnits: 1,
      message: '等待转换',
      pageProgress: {
        plannedPages: 1,
        draftPages: 1,
        adoptedPages: 0,
        failedPages: 0,
        awaitingConversionPages: 1,
      },
    },
    waitReason: 'frontend_conversion',
    checkpoint: null,
    allowedActions: [],
    resultResourceUrl: null,
    eventCursor: 'fixture',
    error: null,
    createdAt: draftNow,
    updatedAt: draftNow,
    controlEpoch: 1,
    runtimeEpoch: 1,
    handlerVersion: 'agent-execute-v2',
    inputSchemaVersion: 1,
    waitEpisode: null,
    stepsUrl: `/api/v1/tasks/${draftIds.task}/steps`,
    scope: 'personal',
    result: null,
    controlReceipts: [],
  }
  return { envelope: { draft, receipt }, workspace, task }
}
export function updateDraftHashes(envelope: PageDraftEnvelope): void {
  const { draftHash: _previous, ...body } = envelope.draft
  body.svgSha256 = createHash('sha256').update(body.svgMarkup).digest('hex')
  envelope.draft = { ...body, draftHash: hash(body) }
  envelope.receipt.draftHash = envelope.draft.draftHash
}
