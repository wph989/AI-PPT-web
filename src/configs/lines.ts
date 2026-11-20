import type { LinePoint, LineStyleType } from '@/types/slides'


export interface LinePoolItem {
  title?: string
  path: string
  style: LineStyleType
  points: [LinePoint, LinePoint]
  isBroken?: boolean
  isBroken2?: boolean
  isCurve?: boolean
  isCubic?: boolean
}

interface PresetLine {
  type: string
  children: LinePoolItem[]
}

export const LINE_LIST: PresetLine[] = [
  {
    type: '直线',
    children: [
      { title: '直线', path: 'M 0 0 L 20 20', style: 'solid', points: ['', ''] },
      { title: '虚线', path: 'M 0 0 L 20 20', style: 'dashed', points: ['', ''] },
      { title: '箭头直线', path: 'M 0 0 L 20 20', style: 'solid', points: ['', 'arrow'] },
      { title: '虚线箭头', path: 'M 0 0 L 20 20', style: 'dashed', points: ['', 'arrow'] },
      { title: '圆点直线', path: 'M 0 0 L 20 20', style: 'solid', points: ['', 'dot'] },
    ],
  },
  {
    type: '折线、曲线',
    children: [
      { title: '折线箭头', path: 'M 0 0 L 0 20 L 20 20', style: 'solid', points: ['', 'arrow'], isBroken: true },
      { title: '双折线箭头', path: 'M 0 0 L 10 0 L 10 20 L 20 20', style: 'solid', points: ['', 'arrow'], isBroken2: true },
      { title: '二次曲线箭头', path: 'M 0 0 Q 0 20 20 20', style: 'solid', points: ['', 'arrow'], isCurve: true },
      { title: '三次曲线箭头', path: 'M 0 0 C 20 0 0 20 20 20', style: 'solid', points: ['', 'arrow'], isCubic: true },
    ],
  },
]
