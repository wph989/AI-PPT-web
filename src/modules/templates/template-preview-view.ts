import { translate } from './messages'
import type { DocumentModel, DocWriteElement } from '@aippt/protocol/types'
import { cloneJson } from '@aippt/protocol/json'
import { documentIssues } from '@aippt/protocol/model'
import { toPptistDocument } from '../editor/pptist-adapter'

/** 原型已经含真实继承实例；只读视图展开来源关联，绝不把展开结果用于保存或模板发布正文。 */
export function templatePreviewView(model: DocumentModel) {
  if (documentIssues(model).length) throw new Error(translate('templates.detail.invalidPreview'))
  const view = cloneJson(model)
  view.masterBindings = []
  view.layoutBindings = []
  for (const page of view.pages) {
    page.layoutRef = null
    const visit = (element: DocWriteElement) => {
      if (element.kind === 'group')
        throw new Error(translate('templates.detail.complexPreviewUnavailable'))
      element.originRef = null
      const text =
        element.kind === 'text'
          ? element.content
          : element.kind === 'shape'
            ? element.content.text
            : null
      for (const paragraph of text?.paragraphs ?? [])
        for (const run of paragraph.runs)
          if (run.kind === 'text' && run.runStyle.fontAxes?.length) {
            const weight = run.runStyle.bold || run.runStyle.fontWeight === 700 ? 700 : 400
            if (run.runStyle.fontAxes.some((a) => a.tag !== 'wght' || a.value !== weight))
              throw new Error(translate('templates.detail.fontAxesUnavailable'))
            // 浏览器FontFace已加载同一wght实例；视图粗体属性表达该轴，永久原型仍保留完整轴信息。
            delete run.runStyle.fontAxes
          }
    }
    page.elements.forEach(visit)
  }
  return toPptistDocument(view)
}
