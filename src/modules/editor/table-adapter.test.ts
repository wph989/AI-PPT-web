// 保存转换必须经过真实公开模型校验和操作内核，避免只验证视图字段。
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { cloneJson } from '@aippt/protocol/json'
import { diffDocumentModels } from '@aippt/protocol/diff'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import type { PPTTableElement } from '../../types/slides'
import { draftFixture } from '../../../tests/page-draft-fixture'
import { createPptistIdentityMap, fromPptistDocument, toPptistDocument } from './pptist-adapter'
import { applyTableTheme } from './table-adapter'
import tinycolor from 'tinycolor2'

function fixture() {
  const model = cloneJson(draftFixture().workspace.documentModel)
  const view = toPptistDocument(model)
  view.slides.push({ id: 'new-slide', elements: [], remark: '' })
  const table: PPTTableElement = {
    type: 'table',
    id: 'new-table',
    left: 100,
    top: 100,
    width: 300,
    height: 108,
    rotate: 0,
    cellMinHeight: 36,
    colWidths: [1 / 3, 1 / 3, 1 / 3],
    outline: { width: 2, style: 'solid', color: '#eeece1' },
    theme: {
      color: '#2563c6',
      rowHeader: true,
      rowFooter: false,
      colHeader: false,
      colFooter: false,
    },
    data: Array.from({ length: 3 }, (_, row) =>
      Array.from({ length: 3 }, (_, col) => ({
        id: `cell-${row}-${col}`,
        colspan: 1,
        rowspan: 1,
        text: row === 0 ? `标题${col}\n说明` : '',
        style: { color: '#202a36', fontname: 'Arial' },
      }))
    ),
  }
  view.slides[0].elements.push(table)
  const identities = createPptistIdentityMap()
  const saved = fromPptistDocument(model, view, identities)
  const element = saved.pages[0].elements.at(-1)!
  if (element.kind !== 'table') throw new Error('表格未保存')
  return { model, view, table, identities, saved, element }
}

describe('原生表格创建及结构保存', () => {
  it('刷新/历史重放的高度测量不产生正文差异，真实行高调整仍保存尺寸', () => {
    const { saved, identities, element } = fixture()
    const view = toPptistDocument(saved)
    const table = view.slides[0].elements.at(-1)! as PPTTableElement
    table.height += 12
    const measured = fromPptistDocument(saved, view, identities)
    expect(measured).toEqual(saved)
    expect(
      diffDocumentModels(saved, measured, { completeSlideIds: saved.slideOrder }).changes
    ).toEqual([])
    table.cellMinHeight += 10
    table.height += 30
    const changed = fromPptistDocument(saved, view, identities).pages[0].elements.at(-1)!
    if (changed.kind !== 'table') throw new Error('表格丢失')
    expect(changed.geometry.height).toBeGreaterThan(element.geometry.height)
    expect(changed.content.rows[0].height).toBeGreaterThan(element.content.rows[0].height)
  })
  it('重新应用整表主题覆盖旧底色，保留身份与文本格式，并在刷新后保持可读颜色', () => {
    const { saved, identities, element } = fixture()
    const view = toPptistDocument(saved)
    const table = view.slides[0].elements.at(-1)! as PPTTableElement
    table.data[0][0].style!.bold = true
    const theme = {
      color: '#bb2255',
      rowHeader: true,
      rowFooter: false,
      colHeader: false,
      colFooter: false,
    }
    table.data = applyTableTheme(table, theme)
    expect(table.data[0][0].style).toMatchObject({ backcolor: 'rgb(187, 34, 85)', bold: true })
    const changed = fromPptistDocument(saved, view, identities)
    const reopened = toPptistDocument(changed).slides[0].elements.at(-1)! as PPTTableElement
    expect(reopened.data.map((row) => row.map((cell) => cell.id))).toEqual(
      table.data.map((row) => row.map((cell) => cell.id))
    )
    expect(reopened.data[0][0].text).toBe(table.data[0][0].text)
    for (const row of reopened.data)
      for (const cell of row)
        expect(
          tinycolor.readability(cell.style!.color!, cell.style!.backcolor!)
        ).toBeGreaterThanOrEqual(4.5)
    const result = changed.pages[0].elements.at(-1)!
    if (result.kind !== 'table') throw new Error('表格丢失')
    expect(result.content.cells[0].text.paragraphs[0].paragraphId).toBe(
      element.content.cells[0].text.paragraphs[0].paragraphId
    )
    const delta = diffDocumentModels(saved, changed, { completeSlideIds: saved.slideOrder })
    expect(
      applyDocumentChanges(saved, delta.basis, delta.changes).model.pages[0].elements.at(-1)?.kind
    ).toBe('table')
    expect(fromPptistDocument(changed, toPptistDocument(changed), identities)).toEqual(changed)
  })
  it('保存表头/交替底色、边框和稳定身份，重复排队转换无身份漂移', () => {
    const { model, view, identities, saved, element } = fixture()
    expect(element.content.cells).toHaveLength(9)
    expect(element.content.cells[0].style.fill).toMatchObject({
      kind: 'solid',
      color: { value: '#2563c6', alpha: 1 },
    })
    expect(element.content.cells[3].style.fill).toMatchObject({
      color: { value: '#bed0ee', alpha: 1 },
    })
    expect(fromPptistDocument(model, view, identities)).toEqual(saved)
    expect(fromPptistDocument(saved, toPptistDocument(saved), identities)).toEqual(saved)
    const delta = diffDocumentModels(model, saved, { completeSlideIds: model.slideOrder })
    expect(
      applyDocumentChanges(model, delta.basis, delta.changes).model.pages[0].elements.at(-1)?.kind
    ).toBe('table')
  })

  it('中间插入/删除行列保留旧单元格及文字身份，重复保存保留新身份', () => {
    const { saved, identities, element } = fixture()
    const view = toPptistDocument(saved)
    const table = view.slides[0].elements.at(-1)! as PPTTableElement
    table.data.splice(
      1,
      0,
      Array.from({ length: 3 }, (_, col) => ({
        id: `row-new-${col}`,
        colspan: 1,
        rowspan: 1,
        text: '新增',
      }))
    )
    for (const [row, cells] of table.data.entries())
      cells.splice(1, 0, { id: `col-new-${row}`, colspan: 1, rowspan: 1, text: '' })
    table.colWidths = [0.25, 0.25, 0.25, 0.25]
    const changed = fromPptistDocument(saved, view, identities)
    expect(fromPptistDocument(saved, view, identities)).toEqual(changed)
    const delta = diffDocumentModels(saved, changed, { completeSlideIds: saved.slideOrder })
    expect(
      applyDocumentChanges(saved, delta.basis, delta.changes).model.pages[0].elements.at(-1)?.kind
    ).toBe('table')
    const result = changed.pages[0].elements.at(-1)!
    if (result.kind !== 'table') throw new Error('表格丢失')
    expect(
      result.content.rows
        .map((row) => row.rowId)
        .filter((id) => element.content.rows.some((row) => row.rowId === id))
    ).toEqual(element.content.rows.map((row) => row.rowId))
    expect(
      result.content.cells.find((cell) => cell.cellId === element.content.cells[0].cellId)
    ).toEqual(element.content.cells[0])
    const reopened = toPptistDocument(changed)
    const next = reopened.slides[0].elements.at(-1)! as PPTTableElement
    next.data.splice(1, 1)
    for (const row of next.data) row.splice(1, 1)
    next.colWidths = [1 / 3, 1 / 3, 1 / 3]
    const removed = fromPptistDocument(changed, reopened, identities).pages[0].elements.at(-1)!
    if (removed.kind !== 'table') throw new Error('表格丢失')
    expect(removed.content.cells).toEqual(element.content.cells)
  })

  it('合并及拆分保存保留被覆盖单元格，越界合并被模型拒绝', () => {
    const { saved, identities, element } = fixture()
    const view = toPptistDocument(saved)
    const table = view.slides[0].elements.at(-1)! as PPTTableElement
    table.data[0][0].colspan = 2
    const merged = fromPptistDocument(saved, view, identities)
    const result = merged.pages[0].elements.at(-1)!
    if (result.kind !== 'table') throw new Error('表格丢失')
    expect(result.content.merges).toEqual([
      { anchorCellId: element.content.cells[0].cellId, columnSpan: 2, rowSpan: 1 },
    ])
    expect(result.content.cells).toEqual(element.content.cells)
    const reopened = toPptistDocument(merged)
    ;(reopened.slides[0].elements.at(-1)! as PPTTableElement).data[0][0].colspan = 1
    expect(fromPptistDocument(merged, reopened, identities).pages[0].elements.at(-1)).toEqual(
      element
    )
    table.data[0][0].colspan = 4
    expect(() => fromPptistDocument(saved, view, identities)).toThrow('验证')
  })

  it('文本与边框修改同步，拒绝单元格重复、无效列宽与身份移位', () => {
    const { saved, identities } = fixture()
    const view = toPptistDocument(saved)
    const table = view.slides[0].elements.at(-1)! as PPTTableElement
    table.data[1][1].text = '12万元\n同比增长'
    table.outline = { width: 3, color: '#aabbcc', style: 'dashed' }
    const changed = fromPptistDocument(saved, view, identities)
    const reopened = toPptistDocument(changed).slides[0].elements.at(-1)! as PPTTableElement
    expect(reopened.data[1][1].text).toBe('12万元\n同比增长')
    expect(reopened.outline).toMatchObject({ width: 3, style: 'dashed' })
    table.data[0][1].id = table.data[0][0].id
    expect(() => fromPptistDocument(saved, view, identities)).toThrow('重复')
  })
})
