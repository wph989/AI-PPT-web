import { expect, it, vi } from 'vitest'
import type { DocWriteTextContent } from '@aippt/protocol/types'
import { documentTextFrame } from './document-export'

it('贴边单行标题保持整行，正文、窄框和形状内文字保留自动换行', () => {
  const content: DocWriteTextContent = {
    textFrame: {
      margins: { left: 0, right: 0, top: 0, bottom: 0 },
      direction: 'horizontal',
      verticalAlign: 'top',
      overflow: 'error',
    },
    paragraphs: [],
  }
  const runs = [
    {
      text: '明确目标',
      options: { fontFace: 'sans-serif', fontSize: 20, bold: true, lineSpacingMultiple: 1.3 },
    },
  ]
  // 固定四个汉字的实际宽度，使测试不受本机字体影响。
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 80 }) }) }),
  })
  try {
    const wrap = (width: number, height: number) =>
      documentTextFrame(content, { runs, geometry: { width, height } }).wrap
    expect(wrap(80, 26)).toBe(false)
    expect(wrap(80, 52)).toBe(true)
    expect(wrap(60, 26)).toBe(true)
    expect(documentTextFrame(content).wrap).toBe(true)
    content.textFrame.margins.left = 5
    expect(wrap(80, 26)).toBe(true)
  } finally {
    vi.unstubAllGlobals()
  }
})
