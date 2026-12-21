// 富文本归一化需真实DOM解析，才能覆盖原生编辑器省略默认CSS后的往返。
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { cloneJson } from '@aippt/protocol/json'
import { draftFixture } from '../../../tests/page-draft-fixture'
import {
  fromPptistDocument,
  toPptistDocument,
  notesToHtml,
  createPptistIdentityMap,
} from './pptist-adapter'
import { diffDocumentModels } from '@aippt/protocol/diff'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import { browserExportFixture } from '../../../tests/browser-export-fixture'

function fixture() {
  const { workspace, envelope } = draftFixture(),
    model = workspace.documentModel
  model.pages = [cloneJson(envelope.draft.semanticPage)]
  model.slideOrder = [envelope.draft.slideId]
  return model
}
describe('PPTist权威模型适配', () => {
  it('跨页同时修改形状和表格保持基准、对象与单元格身份，重复转换结果一致', () => {
    const model = browserExportFixture().version.snapshot.model
    const baseline = cloneJson(model)
    const view = toPptistDocument(model)
    const identities = createPptistIdentityMap()
    const shape = view.slides[0].elements.find((element) => element.type === 'shape')!
    const table = view.slides[1].elements[0]
    const originalTable = model.pages[1].elements[0]
    if (table.type !== 'table' || originalTable.kind !== 'table') throw new Error('缺少表格夹具')
    shape.left += 10
    table.data[0][0].style = { ...table.data[0][0].style, bold: true }
    const result = fromPptistDocument(model, view, identities)
    const savedTable = result.pages[1].elements[0]
    if (savedTable.kind !== 'table') throw new Error('表格类型发生变化')
    expect(model).toEqual(baseline)
    expect(
      result.pages[0].elements.find((element) => element.elementId === shape.id)!.geometry.x
    ).toBe((shape.left * model.pageSize.width) / view.width)
    expect(savedTable.elementId).toBe(originalTable.elementId)
    expect(savedTable.content.cells.map((cell) => cell.cellId)).toEqual(
      originalTable.content.cells.map((cell) => cell.cellId)
    )
    expect(savedTable.sourceBindings).toEqual(originalTable.sourceBindings)
    expect(fromPptistDocument(model, view, identities)).toEqual(result)
  })
  it('五类普通对象锁定与解锁往返，保留未操作的部分保护和品牌规则', () => {
    const model = browserExportFixture().version.snapshot.model
    const shape = cloneJson(fixture().pages[0].elements[0])
    const assetId = crypto.randomUUID()
    model.resourceManifest.push({
      assetId,
      sha256: 'a'.repeat(64),
      byteLength: 42,
      mediaType: 'image/png',
      role: 'image',
      licenseStatus: 'confirmed',
    })
    const image = {
      ...cloneJson(shape),
      elementId: crypto.randomUUID(),
      kind: 'image' as const,
      style: {},
      geometry: { ...shape.geometry, width: 100, height: 100 },
      content: {
        assetId,
        sourceWidth: 1,
        sourceHeight: 1,
        crop: { left: 0, right: 0, top: 0, bottom: 0 },
        fit: 'cover' as const,
        altText: '已登记图片',
        attribution: {
          sourceVersionId: null,
          sourceUrl: null,
          credit: '',
          license: '',
          licenseConfirmed: true,
        },
      },
    }
    model.pages[0].elements.push(image)
    model.pages[0].elementOrder.push(image.elementId)
    const images = new Map(
      model.pages.flatMap((page) =>
        page.elements
          .filter((element) => element.kind === 'image')
          .map((element) => [element.content.assetId, 'https://example.test/asset.png'] as const)
      )
    )
    const view = toPptistDocument(model, images)
    const projected = cloneJson(view)
    for (const slide of view.slides) for (const element of slide.elements) element.lock = true
    const lockedView = fromPptistDocument(model, view, undefined, projected)
    const delta = diffDocumentModels(model, lockedView, { completeSlideIds: model.slideOrder })
    const locked = applyDocumentChanges(model, delta.basis, delta.changes).model
    expect(
      new Set(locked.pages.flatMap((page) => page.elements.map((element) => element.kind)))
    ).toEqual(new Set(['text', 'shape', 'image', 'table', 'chart']))
    for (const page of locked.pages)
      for (const element of page.elements)
        expect(element.protection).toMatchObject({
          content: true,
          style: true,
          geometry: true,
          structure: true,
        })
    const unlockView = toPptistDocument(locked, images),
      unlockProjection = cloneJson(unlockView)
    for (const slide of unlockView.slides)
      for (const element of slide.elements) element.lock = false
    const unlockDelta = diffDocumentModels(
      locked,
      fromPptistDocument(locked, unlockView, undefined, unlockProjection),
      { completeSlideIds: locked.slideOrder }
    )
    const unlocked = applyDocumentChanges(locked, unlockDelta.basis, unlockDelta.changes).model
    for (const page of unlocked.pages)
      for (const element of page.elements)
        expect(element.protection).toMatchObject({
          content: false,
          style: false,
          geometry: false,
          structure: false,
        })
    model.pages[0].elements[0].protection.geometry = true
    const partialView = toPptistDocument(model, images)
    expect(fromPptistDocument(model, partialView, undefined, partialView)).toEqual(model)
    model.pages[0].elements[0].protection.brandPolicyRef = '00000000-0000-4000-8000-000000000099'
    const brandView = toPptistDocument(model, images)
    const brandProjection = cloneJson(brandView)
    brandView.slides[0].elements[0].lock = false
    expect(() => fromPptistDocument(model, brandView, undefined, brandProjection)).toThrow(
      '品牌保护'
    )
  })
  it('新建对象立即锁定仍保持稳定身份和四类保护', () => {
    const model = fixture(),
      view = toPptistDocument(model)
    const element = { ...cloneJson(view.slides[0].elements[0]), id: 'local-locked', lock: true }
    view.slides[0].elements.push(element)
    const normalized = fromPptistDocument(model, view, createPptistIdentityMap())
    const delta = diffDocumentModels(model, normalized, { completeSlideIds: model.slideOrder })
    const saved = applyDocumentChanges(model, delta.basis, delta.changes).model
    expect(saved.pages[0].elements.at(-1)?.protection).toMatchObject({
      content: true,
      style: true,
      geometry: true,
      structure: true,
    })
  })
  it('只改文本内边距时保留原浮点位置及被原生省略的默认左对齐', () => {
    const model = browserExportFixture().version.snapshot.model
    model.pageSize = { width: 960, height: 540 }
    const element = model.pages[0].elements.find((entry) => entry.kind === 'text')!
    if (element.kind !== 'text') throw new Error('缺少文字')
    element.geometry = { ...element.geometry, x: 56, y: 252, width: 848, height: 56 }
    element.content.textFrame.margins = { top: 3.6, right: 7.2, bottom: 3.6, left: 7.2 }
    element.content.paragraphs[0].paragraphStyle.alignment = 'left'
    const view = toPptistDocument(model)
    const text = view.slides[0].elements.find((entry) => entry.id === element.elementId)!
    if (text.type !== 'text') throw new Error('未投影文字')
    text.inset = [0, 0, 0, 0]
    text.content = text.content.replace(' style="text-align:left"', '')
    const saved = fromPptistDocument(model, view).pages[0].elements.find(
      (entry) => entry.elementId === element.elementId
    )!
    if (saved.kind !== 'text') throw new Error('文字类型变化')
    expect(saved.geometry).toEqual(element.geometry)
    expect(saved.content.paragraphs).toEqual(element.content.paragraphs)
    expect(saved.content.textFrame.margins).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
    text.content = '<p style="text-align-all:left;text-align-last:right">末行对齐</p>'
    expect(() => fromPptistDocument(model, view)).toThrow('独立末行对齐')
  })
  it('模板布局及母版绑定在PPTist预览和保存往返中完整保留', () => {
    const model = fixture()
    const templateVersionId = crypto.randomUUID(),
      layoutId = crypto.randomUUID(),
      masterId = crypto.randomUUID()
    model.templateRef = {
      templateVersionId,
      layoutId: null,
      masterId: null,
      themeId: model.theme.themeId,
    }
    model.masterBindings = [
      {
        templateVersionId,
        masterId,
        themeId: model.theme.themeId,
        sourcePartGraphRef: null,
        sourceMasterRef: null,
      },
    ]
    model.layoutBindings = [
      { templateVersionId, layoutId, masterId, sourcePartGraphRef: null, sourceLayoutRef: null },
    ]
    model.pages[0].layoutRef = {
      templateVersionId,
      layoutId,
      masterId,
      themeId: model.theme.themeId,
    }
    const projected = toPptistDocument(model)
    expect(projected.slides[0].elements).toHaveLength(model.pages[0].elements.length)
    expect(fromPptistDocument(model, projected)).toEqual(model)
    projected.slides[0].elements[0].left += 10
    const edited = fromPptistDocument(model, projected)
    expect(edited.masterBindings).toEqual(model.masterBindings)
    expect(edited.layoutBindings).toEqual(model.layoutBindings)
    expect(edited.pages[0].layoutRef).toEqual(model.pages[0].layoutRef)
    const delta = diffDocumentModels(model, edited, { completeSlideIds: model.slideOrder })
    const saved = applyDocumentChanges(model, delta.basis, delta.changes).model
    expect(fromPptistDocument(saved, toPptistDocument(saved))).toEqual(saved)
  })
  it('表格样式经editTable往返，不改变数值和事实状态，未改主题引用不具体化', () => {
    const model = browserExportFixture().version.snapshot.model
    const element = model.pages[1].elements[0]
    if (element.kind !== 'table') throw new Error('缺少表格')
    element.sourceBindings = [
      {
        bindingId: crypto.randomUUID(),
        sourceVersionId: null,
        sourceChunkId: null,
        kind: 'fact',
        status: 'verified',
        locator: null,
      },
    ]
    const cell = element.content.cells[0]
    cell.style.fill = { kind: 'solid', color: { kind: 'theme', token: 'accent1', transforms: [] } }
    const run = cell.text.paragraphs[0].runs[0]
    if (run.kind !== 'text') throw new Error('缺少文字')
    run.runStyle.font = { kind: 'theme', token: 'minorEastAsian' }
    const view = toPptistDocument(model)
    expect(fromPptistDocument(model, view)).toEqual(model)
    const table = view.slides[1].elements[0]
    if (table.type !== 'table') throw new Error('未投影表格')
    table.data[0][0].style = {
      ...table.data[0][0].style,
      bold: true,
      fontsize: '23.75px',
      align: 'center',
    }
    const next = fromPptistDocument(model, view)
    const changes = diffDocumentModels(model, next, { completeSlideIds: model.slideOrder })
    expect(changes.changes.map((change) => change.kind)).toEqual(['editTable'])
    const saved = applyDocumentChanges(model, changes.basis, changes.changes).model
    const updated = saved.pages[1].elements[0]
    expect(updated.sourceBindings[0].status).toBe('verified')
    if (updated.kind !== 'table') throw new Error('表格身份丢失')
    expect(updated.content.cells[0].value).toEqual(cell.value)
    expect(updated.content.cells[0].style.fill).toEqual(cell.style.fill)
    const updatedRun = updated.content.cells[0].text.paragraphs[0].runs[0]
    expect(updatedRun.kind === 'text' && updatedRun.runStyle.font).toEqual(run.runStyle.font)
    expect(updatedRun.kind === 'text' && updatedRun.runStyle.fontSize).toBe(
      (23.75 * model.pageSize.width) / 1000
    )
    expect(fromPptistDocument(saved, toPptistDocument(saved))).toEqual(saved)
  })
  it('形状内中文保留身份和排版，未改不造差异，排版修改及删除经setShape保存', () => {
    const model = fixture(),
      element = model.pages[0].elements[0]
    if (element.kind !== 'shape') throw new Error('缺少形状夹具')
    element.content.text = {
      paragraphs: [
        {
          paragraphId: crypto.randomUUID(),
          paragraphStyle: { alignment: 'center', lineSpacing: { kind: 'multiple', value: 1.8 } },
          runs: [
            {
              kind: 'text',
              runId: crypto.randomUUID(),
              text: '形状内中文',
              runStyle: { fontSize: 18, bold: true, characterSpacing: 1.2 },
            },
          ],
        },
      ],
      textFrame: {
        margins: { top: 3, right: 7, bottom: 9, left: 11 },
        verticalAlign: 'middle',
        direction: 'horizontal',
        overflow: 'error',
      },
    }
    const view = toPptistDocument(model),
      shape = view.slides[0].elements[0]
    if (shape.type !== 'shape' || !shape.text) throw new Error('未投影形状文字')
    expect(shape.text.content).toContain('形状内中文')
    expect(fromPptistDocument(model, view)).toEqual(model)
    shape.text.lineHeight = 2
    const next = fromPptistDocument(model, view),
      content = next.pages[0].elements[0]
    if (content.kind !== 'shape') throw new Error('形状身份丢失')
    expect(content.content.text?.paragraphs[0].paragraphId).toBe(
      element.content.text.paragraphs[0].paragraphId
    )
    expect(content.content.text?.paragraphs[0].runs[0].runId).toBe(
      element.content.text.paragraphs[0].runs[0].runId
    )
    expect(content.content.text?.textFrame).toEqual(element.content.text.textFrame)
    const delta = diffDocumentModels(model, next, { completeSlideIds: model.slideOrder })
    expect(delta.changes.map((change) => change.kind)).toEqual(['setShape'])
    const saved = applyDocumentChanges(model, delta.basis, delta.changes).model
    expect(fromPptistDocument(saved, toPptistDocument(saved))).toEqual(saved)
    delete shape.text
    const removed = fromPptistDocument(model, view).pages[0].elements[0]
    expect(removed.kind === 'shape' && removed.content.text).toBeNull()
  })

  it('形状内文字拒绝不支持的方向、翻转和可执行HTML', () => {
    const model = fixture(),
      view = toPptistDocument(model),
      shape = view.slides[0].elements[0]
    if (shape.type !== 'shape') throw new Error('缺少形状夹具')
    shape.text = {
      content: '<p><img src=x onerror=alert(1)></p>',
      defaultFontName: '微软雅黑',
      defaultColor: '#000000',
      align: 'middle',
    }
    expect(() => fromPptistDocument(model, view)).toThrow('外部或可执行')
    shape.text.content = '<p>新增中文</p>'
    shape.flipH = true
    expect(() => fromPptistDocument(model, view)).toThrow('翻转')
    const element = model.pages[0].elements[0]
    if (element.kind !== 'shape') throw new Error('形状夹具错误')
    element.content.text = {
      paragraphs: [
        {
          paragraphId: crypto.randomUUID(),
          paragraphStyle: {},
          runs: [{ kind: 'text', runId: crypto.randomUUID(), text: '竖排', runStyle: {} }],
        },
      ],
      textFrame: {
        margins: { top: 0, right: 0, bottom: 0, left: 0 },
        direction: 'vertical',
        verticalAlign: 'middle',
        overflow: 'error',
      },
    }
    expect(() => toPptistDocument(model)).toThrow('方向')
  })

  it('已登记图片cover裁剪、移动和翻转保持不可变资产与署名，拒绝外部地址和拉伸', () => {
    const model = fixture(),
      base = model.pages[0].elements[0],
      assetId = crypto.randomUUID()
    model.resourceManifest.push({
      assetId,
      sha256: 'a'.repeat(64),
      byteLength: 42,
      mediaType: 'image/png',
      role: 'image',
      licenseStatus: 'confirmed',
    })
    model.pages[0].elements[0] = {
      ...base,
      kind: 'image',
      geometry: { ...base.geometry, width: 100, height: 100 },
      style: {},
      content: {
        assetId,
        sourceWidth: 200,
        sourceHeight: 100,
        crop: { left: 0, right: 0, top: 0, bottom: 0 },
        fit: 'cover',
        altText: '中文说明',
        attribution: {
          sourceVersionId: null,
          sourceUrl: 'https://example.test',
          credit: '署名',
          license: 'CC BY',
          licenseConfirmed: true,
        },
      },
    }
    const view = toPptistDocument(model, new Map([[assetId, 'blob:authorized-image']]))
    const image = view.slides[0].elements[0]
    expect(image.type).toBe('image')
    if (image.type !== 'image') throw new Error('图片夹具错误')
    expect(image.clip?.range).toEqual([
      [25, 0],
      [75, 100],
    ])
    expect(fromPptistDocument(model, view, undefined, view)).toEqual(model)
    const edited = cloneJson(view),
      target = edited.slides[0].elements[0]
    if (target.type !== 'image') throw new Error('图片夹具错误')
    target.left += 10
    target.flipH = true
    const next = fromPptistDocument(model, edited, undefined, view)
    expect(next.pages[0].elements[0].content).toEqual(model.pages[0].elements[0].content)
    expect(next.pages[0].elements[0].geometry.flipX).toBe(true)
    expect(
      diffDocumentModels(model, next, { completeSlideIds: model.slideOrder }).changes.map(
        (change) => change.kind
      )
    ).toEqual(['transformElements'])
    target.src = 'https://untrusted.test/image.png'
    expect(() => fromPptistDocument(model, edited, undefined, view)).toThrow('图片身份')
    target.src = image.src
    target.width *= 2
    expect(() => fromPptistDocument(model, edited, undefined, view)).toThrow('比例不一致')
    expect(() => toPptistDocument(model)).toThrow('当前授权')
    const accessible = cloneJson(view)
    const captioned = accessible.slides[0].elements[0]
    if (captioned.type !== 'image') throw new Error('图片视图丢失')
    captioned.name = '新的中文替代文本'
    const annotated = fromPptistDocument(model, accessible, undefined, view)
    const captionDelta = diffDocumentModels(model, annotated, {
      completeSlideIds: model.slideOrder,
    })
    expect(captionDelta.changes.map((change) => change.kind)).toEqual(['setImage'])
    expect(annotated.pages[0].elements[0].geometry).toEqual(model.pages[0].elements[0].geometry)
    if (annotated.pages[0].elements[0].kind !== 'image') throw new Error('图片身份丢失')
    expect(annotated.pages[0].elements[0].content).toEqual({
      ...model.pages[0].elements[0].content,
      altText: captioned.name,
    })
    captioned.filters = { opacity: '75%' }
    captioned.outline = { width: 3, color: '#0f766e', style: 'dashed' }
    captioned.shadow = { h: 3, v: -2, blur: 6, color: '#00000066' }
    const styled = fromPptistDocument(model, accessible, undefined, view)
    const styleDelta = diffDocumentModels(model, styled, { completeSlideIds: model.slideOrder })
    const locked = cloneJson(model)
    locked.pages[0].elements[0].protection.geometry = true
    const confirmed = applyDocumentChanges(locked, styleDelta.basis, styleDelta.changes).model
    const reopened = toPptistDocument(confirmed, new Map([[assetId, image.src]]))
    expect(reopened.slides[0].elements[0]).toMatchObject({
      name: captioned.name,
      filters: { opacity: '75%' },
      outline: { style: 'dashed' },
    })
    expect(fromPptistDocument(confirmed, reopened, undefined, reopened)).toEqual(confirmed)
  })
  it('PPTist短ID新页与形状连续保存、删除和重做保持同一永久身份', () => {
    const model = fixture(),
      view = toPptistDocument(model),
      identities = createPptistIdentityMap()
    const shape = cloneJson(view.slides[0].elements[0])
    shape.id = 'new-shape'
    view.slides.push({
      id: 'new-page',
      elements: [shape],
      remark: notesToHtml(''),
      background: { type: 'solid', color: '#fff' },
    })
    const normalized = fromPptistDocument(model, view, identities)
    const delta = diffDocumentModels(model, normalized, { completeSlideIds: model.slideOrder })
    const saved = applyDocumentChanges(model, delta.basis, delta.changes).model
    const newPage = saved.pages.find((page) => page.slideId === identities.slides.get('new-page'))!
    expect(newPage.elements[0].elementId).toBe(identities.elements.get('new-shape'))
    expect(fromPptistDocument(saved, view, identities, view)).toEqual(saved)
    const removed = cloneJson(view)
    removed.slides.pop()
    const deletion = diffDocumentModels(
      saved,
      fromPptistDocument(saved, removed, identities, view),
      { completeSlideIds: saved.slideOrder }
    )
    const deleted = applyDocumentChanges(saved, deletion.basis, deletion.changes).model
    const redone = fromPptistDocument(deleted, view, identities, removed)
    expect(redone.pages[1].slideId).toBe(newPage.slideId)
    expect(redone.pages[1].elements[0].elementId).toBe(newPage.elements[0].elementId)
  })
  it('1000视口与point物理尺寸往返保持身份、语义和原模型', () => {
    const model = fixture(),
      original = cloneJson(model),
      view = toPptistDocument(model)
    expect(view.width).toBe(1000)
    expect(view.slides[0].elements[0].left).toBe(
      (model.pages[0].elements[0].geometry.x * 1000) / model.pageSize.width
    )
    expect(fromPptistDocument(model, view)).toEqual(model)
    expect(model).toEqual(original)
    expect(
      diffDocumentModels(model, fromPptistDocument(model, view), {
        completeSlideIds: model.slideOrder,
      }).changes
    ).toEqual([])
  })
  it('编辑器移动对象和改填色只形成对应受限修改，模板及来源字段沿基线保留', () => {
    const model = fixture(),
      view = toPptistDocument(model),
      original = cloneJson(model)
    view.slides[0].elements[0].left += 100
    const shape = view.slides[0].elements[0]
    if (shape.type === 'shape') shape.fill = '#ff0000'
    const next = fromPptistDocument(model, view)
    expect(next.pages[0].elements[0].geometry.x).toBeCloseTo(
      model.pages[0].elements[0].geometry.x + model.pageSize.width / 10
    )
    expect(next.pages[0].elements[0].sourceBindings).toEqual(
      model.pages[0].elements[0].sourceBindings
    )
    expect(next.theme).toEqual(model.theme)
    expect(model).toEqual(original)
    const delta = diffDocumentModels(model, next, { completeSlideIds: model.slideOrder })
    expect(delta.changes.map((change) => change.kind)).toEqual(['transformElements', 'patchStyle'])
  })
  it('完整slides明确删除可进入差异，未知对象或未接通字段不能伪保存', () => {
    const model = fixture(),
      view = toPptistDocument(model)
    const selected = cloneJson(view)
    selected.slides = []
    expect(fromPptistDocument(model, selected).pages).toEqual([])
    const changed = cloneJson(view)
    changed.slides[0].elements[0].id = crypto.randomUUID()
    expect(() => fromPptistDocument(model, changed)).toThrow('新建对象')
    const expanded = cloneJson(view)
    const shape = expanded.slides[0].elements[0]
    if (shape.type === 'shape') shape.pattern = 'https://example.test/image.png'
    expect(() => fromPptistDocument(model, expanded)).toThrow('重新上传素材')
  })
  it('文字、备注及HTML特殊字符正确转义，文稿不是PPTist私有持久格式', () => {
    expect(notesToHtml('<script>"&\n中文')).toBe('<p>&lt;script&gt;&quot;&amp;<br>中文</p>')
    const model = fixture(),
      base = model.pages[0].elements[0]
    model.pages[0].elements[0] = {
      ...base,
      kind: 'text',
      content: {
        paragraphs: [
          {
            paragraphId: crypto.randomUUID(),
            paragraphStyle: {},
            runs: [
              {
                kind: 'text',
                runId: crypto.randomUUID(),
                text: '<你好>',
                runStyle: { bold: true, fontSize: 24 },
              },
            ],
          },
        ],
        textFrame: {
          margins: { top: 0, left: 0, right: 0, bottom: 0 },
          verticalAlign: 'top',
          direction: 'horizontal',
          overflow: 'error',
        },
      },
    }
    const view = toPptistDocument(model),
      text = view.slides[0].elements[0]
    expect(text.type).toBe('text')
    if (text.type === 'text') expect(text.content).toContain('&lt;你好&gt;')
    expect(fromPptistDocument(model, view)).toEqual(model)
  })
})
