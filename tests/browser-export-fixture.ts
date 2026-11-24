import type {
  DeckVersion,
  ExportAccepted,
  ExportInputSnapshot,
  ExportRun,
  UploadSession,
} from '@aippt/protocol/types'
import { cloneJson } from '@aippt/protocol/json'
import { draftFixture, draftIds, draftNow, hash } from './page-draft-fixture'

export function browserExportFixture() {
  const { workspace, envelope } = draftFixture()
  const model = workspace.documentModel
  model.pages = [cloneJson(envelope.draft.semanticPage)]
  model.slideOrder = [envelope.draft.slideId]
  model.theme.colors.find((entry) => entry.token === 'lt1')!.color = {
    kind: 'srgb',
    value: '#ffffff',
    alpha: 1,
  }
  const base = model.pages[0].elements[0],
    textId = '00000000-0000-4000-8000-000000000080'
  model.pages[0].elements.push({
    ...cloneJson(base),
    elementId: textId,
    kind: 'text',
    geometry: { ...base.geometry, x: 250, y: 100, width: 300, height: 70 },
    style: {},
    content: {
      textFrame: {
        margins: { top: 0, right: 0, bottom: 0, left: 0 },
        verticalAlign: 'top',
        direction: 'horizontal',
        overflow: 'error',
      },
      paragraphs: [
        {
          paragraphId: '00000000-0000-4000-8000-000000000081',
          paragraphStyle: {},
          runs: [
            {
              kind: 'text',
              runId: '00000000-0000-4000-8000-000000000082',
              text: '固定版本中文标题',
              runStyle: { fontSize: 24 },
            },
          ],
        },
      ],
    },
  })
  model.pages[0].elementOrder.push(textId)
  if (base.kind !== 'shape') throw new Error('导出夹具缺少形状')
  base.geometry = { ...base.geometry, x: 40, y: 210, width: 260, height: 100 }
  base.content.text = {
    textFrame: {
      margins: { top: 3, right: 7, bottom: 9, left: 11 },
      verticalAlign: 'middle',
      direction: 'horizontal',
      overflow: 'error',
    },
    paragraphs: [
      {
        paragraphId: '00000000-0000-4000-8000-000000000084',
        paragraphStyle: { alignment: 'center', lineSpacing: { kind: 'multiple', value: 1.8 } },
        runs: [
          {
            kind: 'text',
            runId: '00000000-0000-4000-8000-000000000085',
            text: '形状内中文导出',
            runStyle: { fontSize: 18, characterSpacing: 1.2 },
          },
        ],
      },
    ],
  }
  model.pages[0].notes = '用户自写演讲备注'
  const dataPage = cloneJson(model.pages[0])
  const stable = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
  dataPage.slideId = stable(90)
  dataPage.notes = '原生数据备注'
  dataPage.elements = [
    {
      ...cloneJson(base),
      elementId: stable(91),
      kind: 'table',
      style: {},
      geometry: { ...base.geometry, x: 40, y: 80, width: 200, height: 40 },
      content: {
        rows: [{ rowId: stable(92), height: 40 }],
        columns: [{ columnId: stable(93), width: 200 }],
        merges: [],
        cells: [
          {
            cellId: stable(94),
            rowId: stable(92),
            columnId: stable(93),
            value: { kind: 'number', value: 12 },
            style: {},
            text: {
              textFrame: {
                margins: { top: 0, right: 0, bottom: 0, left: 0 },
                direction: 'horizontal',
                verticalAlign: 'top',
                overflow: 'error',
              },
              paragraphs: [
                {
                  paragraphId: stable(95),
                  paragraphStyle: {},
                  runs: [
                    {
                      kind: 'text',
                      runId: stable(96),
                      text: '12',
                      runStyle: {},
                    },
                  ],
                },
              ],
            },
          },
        ],
      },
    },
    {
      ...cloneJson(base),
      elementId: stable(97),
      kind: 'chart',
      style: {},
      geometry: { ...base.geometry, x: 280, y: 60, width: 360, height: 260 },
      content: {
        chartType: 'column',
        categories: [{ categoryId: stable(98), label: '销量' }],
        series: [
          {
            seriesId: stable(99),
            name: '华东',
            points: [{ pointId: stable(100), categoryId: stable(98), value: 24 }],
            color: null,
          },
        ],
        axes: [],
        legend: { visible: false, position: 'bottom' },
        labels: {
          visible: true,
          showValue: true,
          showSeries: false,
          showCategory: false,
          showPercent: false,
        },
        numberFormat: 'General',
        unit: null,
      },
    },
  ]
  dataPage.elementOrder = dataPage.elements.map((element) => element.elementId)
  const table = dataPage.elements[0]
  if (table.kind !== 'table') throw new Error('缺少原生表格夹具')
  table.content.columns[0].width = 100
  table.content.columns.push({ columnId: stable(110), width: 100 })
  const covered = cloneJson(table.content.cells[0])
  covered.cellId = stable(111)
  covered.columnId = stable(110)
  covered.value = { kind: 'blank' }
  covered.text.paragraphs[0].paragraphId = stable(112)
  covered.text.paragraphs[0].runs = [{ kind: 'text', runId: stable(113), text: '', runStyle: {} }]
  covered.style = {}
  table.content.cells.push(covered)
  table.content.merges = [{ anchorCellId: stable(94), rowSpan: 1, columnSpan: 2 }]
  model.pages.push(dataPage)
  model.slideOrder.push(dataPage.slideId)
  const version: DeckVersion = {
    id: '00000000-0000-4000-8000-000000000070',
    deckId: draftIds.deck,
    sha256: '',
    createdAt: draftNow,
    contentRevision: model.contentRevision,
    schemaVersion: 1,
    snapshotEncodingVersion: 'jcs-utf8-v1',
    reason: 'manual',
    snapshot: {
      model,
      brief: {
        topic: '导出验证',
        audience: '团队',
        goal: '验证',
        language: 'zh-CN',
        pageCount: 1,
        tone: '专业',
        constraints: [],
      },
      outline: {
        pages: [
          {
            clientItemId: '00000000-0000-4000-8000-000000000083',
            title: '固定版本中文标题',
            purpose: '验证导出',
            points: [],
          },
        ],
      },
      sourcePolicy: workspace.sourcePolicy.policy,
    },
  }
  version.sha256 = hash(version.snapshot)
  workspace.deck.currentVersionId = version.id
  const exportId = '00000000-0000-4000-8000-000000000071'
  const accepted: ExportAccepted = {
    requestId: exportId,
    resourceId: exportId,
    taskId: exportId,
    exportId,
    statusUrl: `/api/v1/tasks/${exportId}`,
    resourceUrl: `/api/v1/exports/${exportId}`,
  }
  const input: ExportInputSnapshot = {
    deckVersionId: version.id,
    templateVersionId: null,
    sourceSha256: version.sha256,
    pageIds: model.slideOrder,
    fontAssetIds: [],
    embeddedAssetIds: [],
    editorBuild: 'pptist@82ecf100',
    sourcePolicyVersion: workspace.sourcePolicy.revision,
    citationIds: [],
    exporterVersion: 'pptist@82ecf100/export-v3',
    contentRevision: version.contentRevision,
    schemaVersion: 1,
    snapshotEncodingVersion: 'jcs-utf8-v1',
    mapperVersion: 'document-model-v1',
    fontMetricsVersion: 'not-recorded',
    exportOptionsVersion: 1,
    resourceManifest: [],
  }
  const run: ExportRun = {
    id: exportId,
    taskId: exportId,
    revision: 1,
    state: 'waiting_browser',
    phase: 'await_browser_file',
    inputSnapshot: input,
    manifest: null,
    downloadEligible: false,
    error: null,
    isHistorical: false,
    source: { deckVersionId: version.id },
  }
  const upload: UploadSession = {
    id: '00000000-0000-4000-8000-000000000072',
    status: 'uploading',
    expiresAt: '2099-01-01T00:00:00Z',
    parts: [],
    assetId: null,
    purpose: 'deck_export',
    revision: 1,
    taskId: null,
    failure: null,
    configVersion: 1,
    actualSha256: null,
    pagePreview: null,
  }
  return { workspace, version, accepted, run, upload }
}
