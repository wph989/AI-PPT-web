// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { DocWriteTextElement, GeneratedPageDraft } from '@aippt/protocol/types'
import { draftFixture } from '../../../tests/page-draft-fixture'
import { convertPageDraft, PageConversionError } from './page-conversion'

const defaultSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 810"><text id="title-text" x="400" y="200" font-family="sans-serif" font-size="40" font-weight="bold" text-anchor="middle" fill="#3157d5">季度复盘</text></svg>`

function textDraft(
  options: {
    svg?: string
    mutate?: (element: DocWriteTextElement) => void
  } = {}
) {
  const draft: GeneratedPageDraft = draftFixture().envelope.draft
  const shape = draft.semanticPage.elements[0]
  if (shape.kind !== 'shape') throw new Error('夹具缺少形状')
  const element: DocWriteTextElement = {
    elementId: shape.elementId,
    elementRevision: shape.elementRevision,
    parentId: null,
    geometry: { ...shape.geometry },
    style: { fill: null, line: null, shadow: null, opacity: 1 },
    protection: { ...shape.protection },
    overrides: { ...shape.overrides },
    originRef: null,
    sourceBindings: [],
    kind: 'text',
    content: {
      textFrame: {
        margins: { top: 0, right: 0, bottom: 0, left: 0 },
        verticalAlign: 'middle',
        direction: 'horizontal',
        overflow: 'error',
      },
      paragraphs: [
        {
          paragraphId: '00000000-0000-4000-8000-000000000006',
          paragraphStyle: {
            alignment: 'center',
            lineSpacing: { kind: 'multiple', value: 1.2 },
          },
          runs: [
            {
              kind: 'text',
              runId: '00000000-0000-4000-8000-000000000007',
              text: '季度复盘',
              runStyle: {
                fontSize: 20,
                bold: true,
                font: { kind: 'theme', token: 'majorEastAsian' },
                color: { kind: 'srgb', value: '#3157d5', alpha: 1 },
              },
            },
          ],
        },
      ],
    },
  }
  options.mutate?.(element)
  draft.semanticPage.elements = [element]
  draft.semanticPage.elementOrder = [element.elementId]
  draft.identityMap = [
    {
      localKey: 'title',
      role: 'element',
      svgNodeId: 'title-text',
      businessId: element.elementId,
    },
  ]
  draft.svgMarkup = options.svg ?? defaultSvg
  return draft
}

describe('新页文字转换', () => {
  it('仅给出数值宽高的 SVG 与同尺寸零原点 viewBox 生成相同的可编辑对象', () => {
    const svg = defaultSvg.replace('viewBox="0 0 1440 810"', 'width="1440" height="810"')
    const expected = convertPageDraft(textDraft())
    const result = convertPageDraft(textDraft({ svg }))
    expect(result.page).toEqual(expected.page)
    expect(result.slide.elements[0].type).toBe('text')
  })

  it('缺尺寸、比例错误或显式视区无效时拒绝猜测页面尺寸', () => {
    for (const attributes of [
      'width="1440"',
      'height="810"',
      'width="100%" height="810"',
      'width="1440" height="800"',
      'width="NaN" height="810"',
      'width="1440" height="810" viewBox=""',
      'width="1440" height="810" viewBox="0 0 720 0"',
    ]) {
      const svg = defaultSvg.replace('viewBox="0 0 1440 810"', attributes)
      expect(() => convertPageDraft(textDraft({ svg })), attributes).toThrow(PageConversionError)
    }
  })

  it('按SVG锚点生成原生文本框，语义字号保持页面空间值', () => {
    const draft = textDraft()
    const element = draft.semanticPage.elements[0]
    if (element.kind !== 'text') throw new Error('夹具缺少文字')
    const run = element.content.paragraphs[0].runs[0]
    if (run.kind !== 'text') throw new Error('夹具缺少文字run')

    const converted = convertPageDraft(draft)
    const page = converted.page.elements[0]
    if (page.kind !== 'text') throw new Error('转换后缺少文字')
    const convertedRun = page.content.paragraphs[0].runs[0]
    if (convertedRun.kind !== 'text') throw new Error('转换后缺少文字run')

    expect(page.geometry.height).toBeCloseTo(24)
    expect(page.geometry.x).toBeLessThan(200)
    expect(page.geometry.y).toBeLessThan(100)
    expect(page.content.textFrame.verticalAlign).toBe('top')
    expect(convertedRun.runStyle.fontSize).toBe(run.runStyle.fontSize)
    expect(converted.slide.elements).toHaveLength(1)
    expect(converted.slide.elements[0].type).toBe('text')
    expect(converted.width).toBe(720)
  })

  it('tspan字号与语义不一致时返回局部诊断且不修改草稿', () => {
    const draft = textDraft({
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 810"><text id="title-text" x="400" y="200" font-family="sans-serif" font-size="40" font-weight="bold" text-anchor="middle" fill="#3157d5"><tspan x="400" y="200" font-size="44">季度复盘</tspan></text></svg>`,
    })
    const original = JSON.stringify(draft.semanticPage)
    let error: PageConversionError | null = null
    try {
      convertPageDraft(draft)
    } catch (value) {
      if (value instanceof PageConversionError) error = value
    }
    expect(error?.issues[0]).toMatchObject({
      code: 'SEMANTIC_MISMATCH',
      field: 'font-size',
      localKey: 'title',
    })
    expect(JSON.stringify(draft.semanticPage)).toBe(original)
  })

  it('混合run样式拒绝按首个run静默转换', () => {
    const draft = textDraft({
      mutate: (element) => {
        const run = element.content.paragraphs[0].runs[0]
        if (run.kind !== 'text') throw new Error('夹具缺少文字run')
        element.content.paragraphs[0].runs.push({
          ...run,
          runId: '00000000-0000-4000-8000-000000000008',
          text: '',
          runStyle: { ...run.runStyle, fontSize: 18 },
        })
      },
    })
    expect(() => convertPageDraft(draft)).toThrowError(
      expect.objectContaining({
        issues: [expect.objectContaining({ code: 'UNSUPPORTED_OBJECT', field: 'text' })],
      })
    )
  })

  it('形状内文字返回拆分为独立文字元素的诊断', () => {
    const draft = draftFixture().envelope.draft
    const shape = draft.semanticPage.elements[0]
    if (shape.kind !== 'shape') throw new Error('夹具缺少形状')
    const text = textDraft().semanticPage.elements[0]
    if (text.kind !== 'text') throw new Error('夹具缺少文字')
    shape.content.text = text.content
    expect(() => convertPageDraft(draft)).toThrowError(
      expect.objectContaining({
        issues: [
          expect.objectContaining({
            code: 'UNSUPPORTED_OBJECT',
            field: 'shape.text',
            message: expect.stringContaining('kind=text'),
          }),
        ],
      })
    )
  })

  it('忽略固定Skill的非绘制元数据，不把它写入原生对象', () => {
    const draft = textDraft({
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 810" data-pptx-page-role="content" data-pptx-role="header"><g data-pptx-bounds="0 0 1440 810"><text id="title-text" x="400" y="200" font-family="sans-serif" font-size="40" font-weight="bold" text-anchor="middle" fill="#3157d5">季度复盘</text></g></svg>`,
    })
    const converted = convertPageDraft(draft)
    expect(converted.slide.elements).toHaveLength(1)
    expect(converted.page.elements[0]).not.toHaveProperty('data-pptx-page-role')
  })

  it('全空originRef视为无模板继承', () => {
    const originRef = {
      templateRef: null,
      placeholderRef: null,
      sourceObjectRef: null,
      sourcePartGraphRef: null,
    }
    const text = textDraft({
      mutate: (element) => {
        element.originRef = originRef
      },
    })
    expect(convertPageDraft(text).slide.elements).toHaveLength(1)

    const shapeDraft = draftFixture().envelope.draft
    const shape = shapeDraft.semanticPage.elements[0]
    if (shape.kind !== 'shape') throw new Error('夹具缺少形状')
    shape.originRef = originRef
    expect(convertPageDraft(shapeDraft).slide.elements).toHaveLength(1)
  })

  it('文本框纯色背景沿固定PPTist投影保留，不改成文字颜色或静默丢弃', () => {
    const draft = textDraft({
      mutate: (element) => {
        element.style.fill = { kind: 'solid', color: { kind: 'srgb', value: '#FFFFFF', alpha: 1 } }
      },
    })
    const converted = convertPageDraft(draft)
    expect(converted.page.elements[0].style.fill).toEqual(draft.semanticPage.elements[0].style.fill)
    expect(converted.slide.elements[0]).toMatchObject({ type: 'text', fill: 'rgb(255, 255, 255)' })
  })

  it('多段语义不能匹配到单个SVG文字行', () => {
    const draft = textDraft({
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 810"><text id="title-text" x="400" y="200" font-family="sans-serif" font-size="40" font-weight="bold" text-anchor="middle" fill="#3157d5">季度复盘下一行</text></svg>`,
      mutate: (element) => {
        const first = element.content.paragraphs[0]
        const run = first.runs[0]
        if (run.kind !== 'text') throw new Error('夹具缺少文字run')
        element.content.paragraphs.push({
          ...first,
          paragraphId: '00000000-0000-4000-8000-000000000009',
          runs: [{ ...run, runId: '00000000-0000-4000-8000-000000000010', text: '下一行' }],
        })
      },
    })
    expect(() => convertPageDraft(draft)).toThrowError(
      expect.objectContaining({
        issues: [
          expect.objectContaining({
            code: 'SEMANTIC_MISMATCH',
            field: 'text',
            message: expect.stringContaining('SVG文字行数'),
          }),
        ],
      })
    )
  })
})
