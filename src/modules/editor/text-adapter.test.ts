// 原生富文本回读依赖浏览器DOM，使用既有jsdom验证加粗后的轴值与可见文字一致。
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { DocWriteRunStyle, DocWriteTextContent } from '@aippt/protocol/types'
import { cloneJson } from '@aippt/protocol/json'
import { preserveTextReferences, textFromHtml, textLayout, textToHtml } from './text-adapter'

function fixture(): DocWriteTextContent {
  return {
    textFrame: {
      margins: { top: 0, right: 0, bottom: 0, left: 0 },
      direction: 'horizontal',
      verticalAlign: 'top',
      overflow: 'error',
    },
    paragraphs: [0, 1].map((index) => ({
      paragraphId: crypto.randomUUID(),
      paragraphStyle: {
        lineSpacing: { kind: 'multiple', value: 1.8 },
        spaceBefore: index === 0 ? 0 : 7,
      },
      runs: [
        {
          kind: 'text',
          runId: crypto.randomUUID(),
          text: '中文段落',
          runStyle: { characterSpacing: 1.2 },
        },
      ],
    })),
  }
}

describe('PPTist文字排版边界', () => {
  it('PPTX保留空白的样式回读保持空格和换行，拒绝不能表示的规则', () => {
    const original = fixture()
    original.paragraphs = original.paragraphs.slice(0, 1)
    const result = textFromHtml(
      '<p style="white-space:pre-wrap;tab-size:4">中文  空格<br>次行</p>',
      original,
      1
    )
    expect(result.paragraphs[0].runs).toMatchObject([
      { kind: 'text', text: '中文  空格' },
      { kind: 'hard_break' },
      { kind: 'text', text: '次行' },
    ])
    expect(() => textFromHtml('<p style="white-space:nowrap">中文</p>', original, 1)).toThrow(
      '空白或换行'
    )
    expect(() => textFromHtml('<p style="tab-size:4">中文\t间距</p>', original, 1)).toThrow(
      '样式tab-size'
    )
  })
  it('原生编辑器省略默认左对齐时保留原格式，居中改左对齐仍记录实际变化', () => {
    const text = fixture()
    text.paragraphs[0].paragraphStyle.alignment = 'left'
    text.paragraphs[1].paragraphStyle.alignment = 'center'
    const parsed = textFromHtml('<p>中文段落</p><p>中文段落</p>', text, 1)
    expect(parsed.paragraphs[0].paragraphStyle.alignment).toBe('left')
    expect(parsed.paragraphs[1].paragraphStyle.alignment).toBe('left')
    expect(text.paragraphs[1].paragraphStyle.alignment).toBe('center')
  })
  it('按物理尺寸映射统一原生排版，不向会被ProseMirror丢弃的CSS重复写入', () => {
    const text = fixture()
    expect(textLayout(text, 2)).toEqual({ lineHeight: 1.8, paragraphSpace: 14, wordSpace: 2.4 })
    expect(textToHtml(text, { scale: 2, font: () => '微软雅黑', color: () => '#000000' })).toBe(
      '<p><span>中文段落</span></p><p><span>中文段落</span></p>'
    )
  })
  it('非统一或不可逆排版明确拒绝，原始文字不变', () => {
    const text = fixture()
    const original = cloneJson(text)
    text.paragraphs[1].paragraphStyle.lineSpacing = { kind: 'exact', value: 20 }
    expect(() => textLayout(text, 2)).toThrow('固定行距')
    text.paragraphs[1].paragraphStyle.lineSpacing = { kind: 'multiple', value: 2 }
    expect(() => textLayout(text, 2)).toThrow('行距不一致')
    text.paragraphs[1].paragraphStyle = cloneJson(original.paragraphs[1].paragraphStyle)
    text.paragraphs[0].paragraphStyle.spaceAfter = 4
    expect(() => textLayout(text, 2)).toThrow('段后距')
  })
  it('双下划线和原生粗体不能表达的字重不能静默降级', () => {
    const text = fixture()
    const run = text.paragraphs[0].runs[0]
    if (run.kind !== 'text') throw new Error('夹具必须为文字')
    const environment = { scale: 2, font: () => '微软雅黑', color: () => '#000000' }
    run.runStyle.fontWeight = 500
    expect(() => textToHtml(text, environment)).toThrow('字重')
    run.runStyle.fontWeight = 700
    run.runStyle.underline = 'double'
    expect(() => textToHtml(text, environment)).toThrow('双下划线')
  })
  it('显式LTR与未声明方向等价，RTL仍拒绝静默降级', () => {
    const text = fixture()
    text.paragraphs.forEach((paragraph) => {
      paragraph.paragraphStyle.direction = 'ltr'
    })
    expect(textLayout(text, 2)).toEqual({ lineHeight: 1.8, paragraphSpace: 14, wordSpace: 2.4 })
    text.paragraphs[0].paragraphStyle.direction = 'rtl'
    expect(() => textLayout(text, 2)).toThrow('方向、缩进和段后距')
  })
  it('固定模板的400/700字重轴可预览，编辑粗体后轴值随原生标记同步', () => {
    const text = fixture()
    text.paragraphs = text.paragraphs.slice(0, 1)
    const environment = { scale: 1, font: () => 'Noto Sans SC', color: () => '#183D37' }
    for (const weight of [400, 700]) {
      const run = text.paragraphs[0].runs[0]
      if (run.kind !== 'text') throw new Error('夹具必须为文字')
      run.runStyle = {
        fontWeight: weight,
        bold: weight === 700,
        fontAxes: [{ tag: 'wght', value: weight }],
      }
      expect(textToHtml(text, environment)).toContain(`font-weight:${weight}`)
      const restored = textFromHtml('<p><span>编辑文字</span></p>', text, 1)
      expect(restored.paragraphs[0].runs[0]).toMatchObject({
        runStyle: { fontAxes: [{ tag: 'wght', value: 400 }] },
      })
      expect(textToHtml(restored, environment)).toContain('编辑文字')
      const bold = textFromHtml(
        '<p><span style="font-weight:400"><strong>加粗文字</strong></span></p>',
        text,
        1
      )
      expect(bold.paragraphs[0].runs[0]).toMatchObject({
        runStyle: { bold: true, fontWeight: 700, fontAxes: [{ tag: 'wght', value: 700 }] },
      })
    }
  })
  it('非固定或冲突的字重轴、其他轴及基线偏移仍拒绝', () => {
    const text = fixture()
    text.paragraphs = text.paragraphs.slice(0, 1)
    const run = text.paragraphs[0].runs[0]
    if (run.kind !== 'text') throw new Error('夹具必须为文字')
    const environment = { scale: 1, font: () => 'Noto Sans SC', color: () => '#183D37' }
    for (const style of [
      { fontWeight: 700, fontAxes: [{ tag: 'wght', value: 400 }] },
      { fontAxes: [{ tag: 'wght', value: 500 }] },
      { fontAxes: [{ tag: 'wdth', value: 100 }] },
      {
        fontAxes: [
          { tag: 'wght', value: 400 },
          { tag: 'wght', value: 400 },
        ],
      },
      { baselineOffset: 5 },
    ]) {
      run.runStyle = style
      expect(() => textToHtml(text, environment)).toThrow('专用适配')
    }
  })
})

describe('富文本逻辑样式引用恢复', () => {
  const content = (
    ...runs: { text: string; runStyle: DocWriteRunStyle }[]
  ): DocWriteTextContent => ({
    ...fixture(),
    paragraphs: [
      {
        paragraphId: crypto.randomUUID(),
        paragraphStyle: {},
        runs: runs.map((run) => ({ kind: 'text', runId: crypto.randomUUID(), ...run })),
      },
    ],
  })
  const theme: DocWriteRunStyle = {
    font: { kind: 'theme', token: 'minorEastAsian' },
    color: { kind: 'theme', token: 'accent1', transforms: [] },
  }
  const rendered: DocWriteRunStyle = {
    font: { kind: 'explicit', fontFamily: 'sans-serif', fontAssetRef: null },
    color: { kind: 'srgb', value: '#3157d5', alpha: 1 },
  }

  it('只改文字或粗体时保留主题绑定，实际修改字体和颜色仍保存新值', () => {
    const original = content({ text: '标题', runStyle: theme })
    const projected = content({ text: '标题', runStyle: rendered })
    const current = content({ text: '标题追加', runStyle: { ...rendered, bold: true } })
    expect(
      preserveTextReferences(current, projected, original).paragraphs[0].runs[0]
    ).toMatchObject({
      text: '标题追加',
      runStyle: { ...theme, bold: true },
    })
    const changed = content({
      text: '标题追加',
      runStyle: {
        font: { kind: 'explicit', fontFamily: 'Arial', fontAssetRef: null },
        color: { kind: 'srgb', value: '#ff0000', alpha: 1 },
      },
    })
    expect(preserveTextReferences(changed, projected, original)).toEqual(changed)
    const recolored = content({
      text: '标题追加',
      runStyle: { ...rendered, color: { kind: 'srgb', value: '#ff0000', alpha: 1 } },
    })
    expect(
      preserveTextReferences(recolored, projected, original).paragraphs[0].runs[0]
    ).toMatchObject({
      runStyle: { font: theme.font, color: { kind: 'srgb', value: '#ff0000', alpha: 1 } },
    })
    expect(original.paragraphs[0].runs[0]).toMatchObject({ text: '标题', runStyle: theme })
    expect(current.paragraphs[0].runs[0]).toMatchObject({ runStyle: { ...rendered, bold: true } })
  })

  it('局部加粗拆分run后，各段保留同一字体资源引用', () => {
    const font: DocWriteRunStyle['font'] = {
      kind: 'explicit',
      fontFamily: 'sans-serif',
      fontAssetRef: 'registered-font',
    }
    const original = content({ text: '标题内容', runStyle: { ...theme, font } })
    const projected = content({ text: '标题内容', runStyle: rendered })
    const current = content(
      { text: '标题', runStyle: rendered },
      { text: '内容追加', runStyle: { ...rendered, bold: true } }
    )
    const restored = preserveTextReferences(current, projected, original)
    expect(restored.paragraphs[0].runs.map((run) => run.kind === 'text' && run.runStyle)).toEqual([
      { ...theme, font },
      { ...theme, font, bold: true },
    ])
  })

  it('删除跨run文字且原生合并同色span后，主题色和固定色仍各自保留', () => {
    const original = content(
      { text: '主题标题', runStyle: theme },
      { text: '固定颜色', runStyle: rendered }
    )
    const projected = content(
      { text: '主题标题', runStyle: rendered },
      { text: '固定颜色', runStyle: rendered }
    )
    const current = content({ text: '主题颜色', runStyle: rendered })
    const runs = preserveTextReferences(current, projected, original).paragraphs[0].runs
    expect(runs).toHaveLength(2)
    expect(runs[0]).toMatchObject({ text: '主题', runStyle: theme })
    expect(runs[1]).toMatchObject({ text: '颜色', runStyle: rendered })
    expect(new Set(runs.map((run) => run.runId)).size).toBe(runs.length)
  })

  it('新增段落后，后方未修改的文字仍对应原始主题引用', () => {
    const original = content({ text: '首段', runStyle: theme })
    original.paragraphs.push(content({ text: '次段', runStyle: theme }).paragraphs[0])
    const projected = content({ text: '首段', runStyle: rendered })
    projected.paragraphs.push(content({ text: '次段', runStyle: rendered }).paragraphs[0])
    const current = cloneJson(projected)
    current.paragraphs.splice(1, 0, content({ text: '插入', runStyle: rendered }).paragraphs[0])
    const restored = preserveTextReferences(current, projected, original)
    expect(restored.paragraphs[2].runs[0]).toMatchObject({ text: '次段', runStyle: theme })
  })
})
