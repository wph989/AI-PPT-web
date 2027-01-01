import { expect, it } from 'vitest'
import { chatTitle, historyGroups, historyTimes } from './history-groups'
it('只以新提问选标题，跳过引用，保留短问题、用户命名主题和附件名', () => {
  expect(chatTitle('> 这是很长的参考原文\n\n给出修改建议')).toBe('给出修改建议')
  expect(chatTitle('如何安排 12 万元的项目预算？')).toBe('如何安排 12 万元的项目预算？')
  expect(chatTitle('请帮我写个开场白，主题为“和春天合影”，要适合小学生。')).toBe('和春天合影')
  expect(chatTitle('请帮我整理春季工坊的预算清单。请用表格输出，最下边再列出总额。')).toBe(
    '整理春季工坊的预算清单'
  )
  expect(chatTitle('请概括附件内容，并提炼重点。', '工坊日程.txt')).toBe('工坊日程.txt')
  const title = chatTitle('🍊'.repeat(80))
  expect([...title]).toHaveLength(48)
  expect(title).toBe('🍊'.repeat(47) + '…')
})
it('建对话时优先取明确主题，其次取用户指定的单个文件名', () => {
  expect(chatTitle('生成一份可下载的 CSV 表格，文件名为“领用清单.csv”，按物品统计。')).toBe(
    '领用清单.csv'
  )
  expect(chatTitle('请生成一份 Markdown 文档，文件名为“讲座安排.md”。标题为“自然观察讲座”。')).toBe(
    '自然观察讲座'
  )
  expect(chatTitle('请把通知保存为「周五🍊.txt」')).toBe('周五🍊.txt')
  expect(chatTitle('请生成表格，命名为物料.csv。')).toBe('物料.csv')
  expect(chatTitle('Create a CSV file named "Summer Budget.csv" with two columns.')).toBe(
    'Summer Budget.csv'
  )
  expect(chatTitle('总结附件 abc.csv 的重点')).toBe('总结附件 abc.csv 的重点')
  expect(chatTitle('保存为 a.txt 和 b.txt')).toBe('保存为 a.txt 和 b.txt')
  expect(chatTitle('如何保存为 .csv 文件？')).toBe('如何保存为 .csv 文件？')
})
it('历史栏仅给相似首行标注当地时间', () => {
  const now = new Date(2027, 0, 1, 9, 5)
  const items = ['春游活动现场拍照的技巧', '春游活动现场拍照的技巧清单', '值班表'].map(
    (title, index) => ({
      id: String(index),
      updatedAt: now.toISOString(),
      title,
    })
  )
  expect([...historyTimes(items, now)]).toEqual([
    ['0', '09:05'],
    ['1', '09:05'],
  ])
})
it('按本地日历归类，按置顶和更新时间排列，翻页后每组只有一个标题', () => {
  const now = new Date(2026, 11, 31, 0, 1)
  const dates = [0, 1, 1, 2, 7, 8, 30, 31, 60].map((day, id) => ({
    id,
    updatedAt: new Date(2026, 11, 31 - day, 23, 59).toISOString(),
    pinned: day === 60,
  }))
  const grouped = historyGroups(dates, false, now)
  expect(grouped.map((group) => group.title)).toEqual([
    '置顶',
    '今天',
    '昨天',
    '过去 7 天',
    '过去 30 天',
    '更早',
  ])
  expect(grouped.map((group) => group.items.map((item) => item.id))).toEqual([
    [8],
    [0],
    [1, 2],
    [3, 4],
    [5, 6],
    [7],
  ])
  expect(historyGroups(dates, true, now)[0]?.title).toBe('Pinned')
  expect(historyGroups([], false)).toEqual([])
})
