import type { PPTTextElement } from '@/types/slides'
import { escapeHtml } from '@/modules/editor/text-adapter'
import { blankLocalPptistDocument } from '@/modules/exports/local-document'

export interface ShowcaseSample {
  id: string
  category: string
  title: string
  description: string
  points: string[]
  color: string
  accent: string
  background: string
}

/** 卡片预览和打开后的画布使用同一套原生文本对象。 */
export function showcaseDocument(sample: ShowcaseSample, sampleLabel: string) {
  const document = blankLocalPptistDocument()
  document.theme.themeColors = [sample.accent, sample.color, '#64748b', '#94a3b8']
  const text = (
    id: string,
    value: string,
    top: number,
    height: number,
    fontSize: number,
    color = sample.color,
    weight = 400
  ): PPTTextElement => ({
    type: 'text',
    id: `${sample.id}-${id}`,
    left: 76,
    top,
    width: 848,
    height,
    rotate: 0,
    defaultFontName: 'Noto Sans SC',
    defaultColor: color,
    content: `<p style="text-align: left; font-size: ${fontSize}px; font-weight: ${weight};">${escapeHtml(value)}</p>`,
  })

  document.slides = [
    {
      id: `${sample.id}-title`,
      background: { type: 'solid', color: sample.background },
      elements: [
        text('category', `${sampleLabel} · ${sample.category}`, 66, 42, 19, sample.accent, 700),
        text('title', sample.title, 172, 155, 47, sample.color, 700),
        text('description', sample.description, 396, 86, 24),
      ],
    },
    {
      id: `${sample.id}-outline`,
      background: { type: 'solid', color: sample.background },
      elements: [
        text(
          'outline-category',
          `${sampleLabel} · ${sample.category}`,
          66,
          42,
          19,
          sample.accent,
          700
        ),
        ...sample.points.map((point, index) =>
          text(`point-${index}`, `${index + 1}. ${point}`, 152 + index * 111, 84, 31)
        ),
      ],
    },
  ]
  return document
}
