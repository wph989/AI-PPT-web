import { expect, it } from 'vitest'
import { isVNode } from 'vue'
import { markdownBlocks, inlineContent } from './markdown'
import { codeRuns } from './code'
it('代码未闭合时可增量显示，结束时保留语言和换行', () => {
  const code = '```ts\nconst a = "**";\nconsole.log(a)'
  const block = [{ kind: 'code', language: 'ts', text: 'const a = "**";\nconsole.log(a)' }]
  expect(markdownBlocks(code)).toEqual(block)
  expect(markdownBlocks(code + '\n```')).toEqual(block)
})
it('保留表格内转义竖线、有序列表起点、标题和引用', () => {
  expect(
    markdownBlocks(
      '# 计划\r\n3. 合作\n4. 排期\n\n> 提示\n> 数据待复核\n|名称|比例|\n|---|:---:|\n|研发\\|设计|60%|'
    )
  ).toEqual([
    { kind: 'heading', text: '计划', level: 2 },
    {
      kind: 'list',
      start: 3,
      items: [[{ kind: 'text', text: '合作' }], [{ kind: 'text', text: '排期' }]],
    },
    { kind: 'quote', text: '提示\n数据待复核' },
    {
      kind: 'table',
      columns: ['名称', '比例'],
      align: ['left', 'center'],
      rows: [['研发|设计', '60%']],
    },
  ])
})
it('数字列表内可嵌套步骤、空行、代码与子项说明，尾部正文保持独立', () => {
  const source = [
    '9. 导入',
    '   - 日期',
    '     1. 校验',
    '     2. 排序',
    '   - 金额',
    '',
    '10. 合计',
    '    ```ts',
    '    const sum = 1',
    '    ```',
    '    确认非空',
    '',
    '完成',
  ]
  const text = (text: string) => ({ kind: 'text', text })
  expect(markdownBlocks(source.join('\n'))).toEqual([
    {
      kind: 'list',
      start: 9,
      items: [
        [
          text('导入'),
          {
            kind: 'list',
            items: [
              [text('日期'), { kind: 'list', start: 1, items: [[text('校验')], [text('排序')]] }],
              [text('金额')],
            ],
          },
        ],
        [text('合计'), { kind: 'code', language: 'ts', text: 'const sum = 1' }, text('确认非空')],
      ],
    },
    text('完成'),
  ])
  expect(markdownBlocks('- 说明\n  ```js\n  const a = 1')[0]).toMatchObject({
    items: [[text('说明'), { kind: 'code', language: 'js', text: 'const a = 1' }]],
  })
  const many = markdownBlocks('- 条目\n'.repeat(3000) + '结尾')
  expect(many.at(-1)).toMatchObject({ kind: 'text', text: expect.stringContaining('结尾') })
})
it('代码单元格保留联合类型，代码高亮还原后与原文逐字相同', () => {
  expect(markdownBlocks('类型 | 数量\n--- | ---:\n`A | B` | 3')).toEqual([
    {
      kind: 'table',
      columns: ['类型', '数量'],
      align: ['left', 'right'],
      rows: [['`A | B`', '3']],
    },
  ])
  for (const [language, source] of [
    ['ts', 'const price = "¥42 // 原价" // 税前\nlet next = 1.1'],
    ['python', 'if score > 3.2:\n  print("好") # 输出'],
    ['json', '{"enabled":true,"count":1}'],
  ] as const) {
    const words = codeRuns(source, language)
    expect(words.map((run) => run.text).join('')).toBe(source)
    expect(words.map((run) => run.style)).toEqual(
      expect.arrayContaining(['keyword', 'string', 'number'])
    )
  }
  expect(codeRuns('<script>', 'unknown')).toEqual([{ text: '<script>' }])
})
it('回复正文始终作为文本，链接不带凭据，图片不自动加载', () => {
  const nodes = inlineContent(
    '<b>内容</b> [查看](javascript:alert) [链接](https://abc:xyz@example.org/path) ![图片](https://example.org/icon.png) **标题**'
  )
  const elements = nodes.filter(isVNode)
  expect(elements.map((n) => n.type)).toEqual(['a', 'strong'])
  expect(elements[0]?.props).toMatchObject({
    href: 'https://example.org/icon.png',
    rel: 'noopener noreferrer nofollow',
    target: '_blank',
  })
  expect(nodes.join('')).toContain('<b>内容</b>')
  expect(inlineContent('x'.repeat(60000))).toHaveLength(1)
})

it('日常算式显示数学符号，代码和货币保持原样', () => {
  const parts = inlineContent(
    '总额 48 人 \\times 116.5 元 \\times 1.15。`2\\div 3`，价格 $10 和 $20，另付 $2.50。'
  )
  expect(parts[0]).toBe('总额 48 人 × 116.5 元 × 1.15。')
  expect(parts.filter(isVNode).map((node) => [node.type, node.children])).toEqual([
    ['code', '2\\div 3'],
  ])
  expect(parts.at(-1)).toContain('$10 和 $20')
  expect(inlineContent('C:\\times 3\\times 4')).toEqual(['C:\\times 3× 4'])
})
it('用原生 MathML 显示上下标、分数、根号，拒绝未知命令或过深嵌套', () => {
  const nodes = inlineContent(
    '$x_i^2$，\\(\\frac{a}{\\sqrt{b}}\\) 和 $$\\sum_{i=1}^n i$$，\\[32\\times 45\\]'
  ).filter(isVNode)
  expect(nodes.map((n) => [n.type, n.props?.display])).toEqual([
    ['math', 'inline'],
    ['math', 'inline'],
    ['math', 'block'],
    ['math', 'block'],
  ])
  expect(JSON.stringify(nodes.map((n) => n.children))).toMatch(/msubsup.*mfrac.*msqrt/)
  for (const raw of [
    '$\\href{x}{y}$',
    '$\\frac{a}$',
    '$' + '{'.repeat(30) + 'x' + '}'.repeat(30) + '$',
  ]) {
    expect(inlineContent(raw)).toEqual([raw])
  }
})
