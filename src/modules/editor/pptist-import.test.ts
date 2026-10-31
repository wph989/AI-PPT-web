// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { publicValidator } from '@aippt/protocol/validate'
import { documentIssues } from '@aippt/protocol/model'
import {
  documentFromPptistImport,
  PPTIST_IMPORT_PARSER,
  type PptistDocument,
} from './pptist-adapter'

function shape(id: string, text: string, top: number) {
  return {
    id,
    type: 'shape',
    left: 80,
    top,
    width: 800,
    height: 90,
    rotate: 0,
    lock: false,
    viewBox: [200, 200],
    path: 'M 0 0 L 200 0 L 200 200 L 0 200 Z',
    fixedRatio: false,
    fill: '#3157D5',
    outline: { color: '#3157D5', width: 1, style: 'solid' },
    text: {
      content: `<p><span style="color: #FFFFFF;font-size: 24px;font-family: Microsoft YaHei;">${text}</span></p>`,
      defaultFontName: 'Microsoft YaHei',
      defaultColor: '#FFFFFF',
      align: 'middle',
      inset: [4, 8, 4, 8],
      lineHeight: 1,
    },
  }
}

function textElement(id: string, value: string, top: number) {
  return {
    id,
    type: 'text',
    left: 80,
    top,
    width: 800,
    height: 90,
    rotate: 0,
    lock: false,
    content: '<p>' + value + '</p>',
    defaultFontName: 'Microsoft YaHei',
    defaultColor: '#172949',
    fill: '#EEF2FF',
    outline: { width: 2, color: '#3157D5', style: 'dashed' },
    opacity: 0.7,
    shadow: { h: 2, v: 3, blur: 4, color: '#334155' },
  }
}

function fixture(): PptistDocument {
  return {
    width: 1280,
    height: 720,
    theme: {
      themeColors: ['#4472C4', '#ED7D31', '#A5A5A5', '#FFC000', '#5B9BD5', '#70AD47'],
      fontColor: '#333333',
      fontName: 'Microsoft YaHei',
      backgroundColor: '#FFFFFF',
      shadow: { h: 3, v: 3, blur: 2, color: '#808080' },
      outline: { width: 2, color: '#525252', style: 'solid' },
    },
    slides: [
      {
        id: 'slide-one',
        elements: [shape('element-one', '第一页真实标题', 70)],
        background: { type: 'solid', color: '#F7F9FD' },
        remark: '<p>第一页备注</p>',
      },
      {
        id: 'slide-two',
        elements: [shape('element-two', '第二页真实正文', 180)],
        background: { type: 'solid', color: '#FFFFFF' },
        remark: '<p>第二页备注</p>',
      },
    ],
  }
}

describe('PPTist外部PPTX云端导入模型', () => {
  it('保留两页顺序、页面背景、文字与备注并通过权威模型校验', () => {
    const model = documentFromPptistImport(fixture(), crypto.randomUUID())
    expect(publicValidator.check('DocumentModel', model)).toEqual([])
    expect(documentIssues(model)).toEqual([])
    expect(model.pages).toHaveLength(2)
    expect(model.pages.map((page) => page.notes)).toEqual(['第一页备注', '第二页备注'])
    const first = model.pages[0]!.elements[0]!
    expect(first.kind).toBe('shape')
    if (first.kind !== 'shape') throw new Error('形状文字丢失')
    expect(first.content.text?.paragraphs[0]?.runs[0]).toMatchObject({
      kind: 'text',
      text: '第一页真实标题',
    })
    expect(model.pages[1]!.elements[0]!.kind).toBe('shape')
    const second = model.pages[1]!.elements[0]!
    if (second.kind !== 'shape') throw new Error('形状文字丢失')
    expect(second.content.text?.paragraphs[0]?.runs[0]).toMatchObject({
      kind: 'text',
      text: '第二页真实正文',
    })
    expect(model.pages[0]!.background).toEqual({
      kind: 'solid',
      color: { kind: 'srgb', value: '#f7f9fd', alpha: 1 },
    })
    expect(PPTIST_IMPORT_PARSER.id).toBe('pptist-browser-pptx')
  })

  it('遇到尚未映射的对象时整体拒绝，不保存残缺文稿', () => {
    const view = fixture()
    ;(view.slides[0]!.elements as unknown[]).push({ id: 'image-one', type: 'image' })
    expect(() => documentFromPptistImport(view, crypto.randomUUID())).toThrow(
      'PPTist云端导入暂不支持image对象'
    )
  })

  it('新增文字和形状保留填充、描边、透明度与阴影', () => {
    const view = fixture()
    view.width = 960
    view.height = 540
    view.slides = [
      {
        id: 'styled-slide',
        elements: [
          {
            ...shape('styled-shape', '样式形状', 70),
            opacity: 0.6,
            shadow: { h: 1, v: 2, blur: 3, color: '#0F172A' },
          },
          textElement('styled-text', '样式文字', 190),
        ],
        background: { type: 'solid', color: '#FFFFFF' },
        remark: '',
      },
    ]

    const model = documentFromPptistImport(view, crypto.randomUUID()),
      elements = model.pages[0]!.elements
    expect(elements[0]!.style).toEqual({
      fill: { kind: 'solid', color: { kind: 'srgb', value: '#3157d5', alpha: 1 } },
      line: {
        width: 1,
        color: { kind: 'srgb', value: '#3157d5', alpha: 1 },
        dash: 'solid',
        join: 'miter',
        cap: 'butt',
      },
      opacity: 0.6,
      shadow: {
        color: { kind: 'srgb', value: '#0f172a', alpha: 1 },
        offset: { x: 1, y: 2 },
        blur: 3,
      },
    })
    expect(elements[1]!.style).toEqual({
      fill: { kind: 'solid', color: { kind: 'srgb', value: '#eef2ff', alpha: 1 } },
      line: {
        width: 2,
        color: { kind: 'srgb', value: '#3157d5', alpha: 1 },
        dash: 'dash',
        join: 'miter',
        cap: 'butt',
      },
      opacity: 0.7,
      shadow: {
        color: { kind: 'srgb', value: '#334155', alpha: 1 },
        offset: { x: 2, y: 3 },
        blur: 4,
      },
    })
  })

  it('未设置可选样式时新增对象保持空样式', () => {
    const view = fixture(),
      plainShape = { ...shape('plain-shape', '普通形状', 70), fill: '' },
      plainText = textElement('plain-text', '普通文字', 190)
    delete (plainShape as { outline?: unknown }).outline
    delete (plainText as { fill?: unknown }).fill
    delete (plainText as { outline?: unknown }).outline
    delete (plainText as { opacity?: unknown }).opacity
    delete (plainText as { shadow?: unknown }).shadow
    view.width = 960
    view.height = 540
    view.slides = [
      {
        id: 'plain-slide',
        elements: [plainShape, plainText],
        background: { type: 'solid', color: '#FFFFFF' },
        remark: '',
      },
    ]

    const model = documentFromPptistImport(view, crypto.randomUUID())
    expect(model.pages[0]!.elements.map((element) => element.style)).toEqual([{}, {}])
  })

  it('已计算路径的公式形状可导入，不把PPTist缩放元数据写入权威模型', () => {
    const view = fixture(),
      rounded = {
        ...shape('rounded-shape', '圆角矩形文字', 70),
        pathFormula: 'roundRect' as const,
        keypoints: [0.2],
      }
    view.width = 960
    view.height = 540
    view.slides = [
      {
        id: 'rounded-slide',
        elements: [rounded],
        background: { type: 'solid', color: '#FFFFFF' },
        remark: '',
      },
    ]

    const model = documentFromPptistImport(view, crypto.randomUUID()),
      element = model.pages[0]!.elements[0]!
    expect(publicValidator.check('DocumentModel', model)).toEqual([])
    expect(element.kind).toBe('shape')
    if (element.kind !== 'shape') throw new Error('公式形状未导入')
    expect(element.content.geometrySource.kind).toBe('path')
    expect(element.content.text?.paragraphs[0]?.runs[0]).toMatchObject({
      kind: 'text',
      text: '圆角矩形文字',
    })
  })
})
