import type { PptistDocument } from '../editor/pptist-adapter'

/** 创建一份可在免登录本地画布中直接编辑和导出的空白 16:9 文稿。 */
export function blankLocalPptistDocument(title = '未命名演示文稿'): PptistDocument {
  return {
    width: 1000,
    height: 562.5,
    theme: {
      backgroundColor: '#ffffff',
      themeColors: ['#2563eb', '#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444'],
      fontColor: '#0f172a',
      fontName: 'Noto Sans SC',
      outline: { width: 2, style: 'solid', color: '#cbd5e1' },
      shadow: { h: 0, v: 4, blur: 12, color: 'rgba(15, 23, 42, 0.08)' },
    },
    slides: [
      {
        id: crypto.randomUUID(),
        elements: [
          {
            type: 'text',
            id: crypto.randomUUID(),
            left: 96,
            top: 176,
            width: 808,
            height: 86,
            rotate: 0,
            defaultFontName: 'Noto Sans SC',
            defaultColor: '#0f172a',
            content: `<p style="text-align: left; font-size: 40px; font-weight: 700;">${title}</p>`,
          },
          {
            type: 'text',
            id: crypto.randomUUID(),
            left: 96,
            top: 274,
            width: 808,
            height: 52,
            rotate: 0,
            defaultFontName: 'Noto Sans SC',
            defaultColor: '#475569',
            content:
              '<p style="text-align: left; font-size: 18px;">双击此处编辑副标题，或使用顶部工具栏添加形状、图表与新页面。</p>',
          },
        ],
        background: { type: 'solid', color: '#ffffff' },
      },
    ],
  }
}
