import { expect, it } from 'vitest'
import { csvRows, editedCsv, exportTable, workCopyName } from './work-files'

it('编辑副本保留单元格的原始分行，保护公式前缀，重名时保留后缀并编号', () => {
  const file = { name: '预算.csv', format: 'csv' as const, content: '' }
  const rows = [
    ['物资', '预算'],
    ['收纳"箱",\n袋子', '-25.50'],
    ['\t @A1', '=2+2'],
  ]
  const csv = editedCsv(rows)
  expect(csvRows(csv)).toEqual([rows[0], rows[1], ["'\t @A1", "'=2+2"]])
  expect(editedCsv(csvRows(csv))).toBe(csv)
  expect(workCopyName(file, ['预算 - 副本.CSV', '预算 - 副本 2.csv'], false)).toBe(
    '预算 - 副本 3.csv'
  )
  expect(workCopyName(file, [], true)).toBe('预算 - Copy.csv')
})

it('表格预览保留单元格中的引号、换行、逗号和空值', () => {
  expect(csvRows('"标题","摘要"\r\n"一,二","长\n正文"\r\n"示例""引号",""\r\n')).toEqual([
    ['标题', '摘要'],
    ['一,二', '长\n正文'],
    ['示例"引号', ''],
  ])
  expect(csvRows('"A","B"\r\n"无效"\r\n')).toEqual([])
  expect(csvRows('"未完成的字段')).toEqual([])
})

it('表格的 CSV 与复制文本可以交给电子表格，不直接执行公式文本', () => {
  const rows = [
    ['预算,一', '-30'],
    ['=2+1', ' +24'],
    ['换\n行', '\t@1'],
  ]
  expect(csvRows(exportTable(['项目', '数量'], rows, ','))).toEqual([
    ['项目', '数量'],
    ['预算,一', '-30'],
    ["'=2+1", "' +24"],
    ['换 行', "' @1"],
  ])
  expect(exportTable(['金额'], [['33%'], ['-1.5']], '\t')).toBe('金额\r\n33%\r\n-1.5')
})
