import { translate } from './messages'
import type { DocWriteElement, DocumentModel, DocumentPage } from '@aippt/protocol/types'
import {
  exportColor,
  exportImageCrop,
  exportObjectName,
} from '@aippt/protocol/export-normalization'

const presentation = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/main'

/** 补齐固定PptxGenJS未表达的层级、图表旋转和图片边框，复用已生成对象与资源。 */
export function completeDocumentSlide(
  value: string,
  page: DocumentPage,
  model: DocumentModel
): string {
  const doc = new DOMParser().parseFromString(value, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error(translate('导出页面XML无效'))
  const find = (node: Element, name: string) =>
    Array.from(node.children).find((child) => child.localName === name)
  const make = (
    name: string,
    attributes: Record<string, string | number> = {},
    children: Element[] = []
  ) => {
    const element = doc.createElementNS(name.startsWith('p:') ? presentation : drawing, name)
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value))
    element.append(...children)
    return element
  }
  const tree = doc.getElementsByTagNameNS(presentation, 'spTree')[0]
  if (!tree) throw new Error(translate('导出页面缺少对象树'))
  const all = Array.from(tree.children).filter((node) =>
    ['sp', 'pic', 'graphicFrame', 'cxnSp'].includes(node.localName)
  )
  const nodes = new Map(
    all.map((node) => [
      node.getElementsByTagNameNS(presentation, 'cNvPr')[0]?.getAttribute('name'),
      node,
    ])
  )
  if (nodes.size !== all.length) throw new Error(translate('导出对象身份重复'))
  let nextId =
    Math.max(
      ...Array.from(doc.getElementsByTagNameNS(presentation, 'cNvPr')).map((node) =>
        Number(node.getAttribute('id'))
      )
    ) + 1
  const points = (x: number, y: number) => ({ x: Math.round(x * 12700), y: Math.round(y * 12700) })
  const colors = (rgb: string, alpha: number) =>
    make('a:solidFill', {}, [
      make('a:srgbClr', { val: rgb }, [make('a:alpha', { val: Math.round(alpha * 100000) })]),
    ])
  const used = new Set<Element>()
  const take = (id: string, role = 'object') => {
    const node = nodes.get(exportObjectName(id, role))
    if (!node || used.has(node)) throw new Error(translate('固定导出器缺少对象或重复消费对象'))
    used.add(node)
    return node
  }
  const visit = (order: string[], elements: DocWriteElement[]): Element[] => {
    const byId = new Map(elements.map((element) => [element.elementId, element]))
    return order.flatMap((id) => {
      const source = byId.get(id)!
      if (source.kind === 'group') {
        const g = source.geometry,
          space = source.content.coordinateSpace
        return [
          make('p:grpSp', {}, [
            make('p:nvGrpSpPr', {}, [
              make('p:cNvPr', { id: nextId++, name: exportObjectName(id) }),
              make('p:cNvGrpSpPr'),
              make('p:nvPr'),
            ]),
            make('p:grpSpPr', {}, [
              make(
                'a:xfrm',
                {
                  rot: Math.round(g.rotation * 60000),
                  flipH: Number(g.flipX),
                  flipV: Number(g.flipY),
                },
                [
                  make('a:off', points(g.x, g.y)),
                  make('a:ext', {
                    cx: Math.round(g.width * 12700),
                    cy: Math.round(g.height * 12700),
                  }),
                  make('a:chOff', points(space.x, space.y)),
                  make('a:chExt', {
                    cx: Math.round(space.width * 12700),
                    cy: Math.round(space.height * 12700),
                  }),
                ]
              ),
            ]),
            ...visit(source.content.childOrder, source.content.children),
          ]),
        ]
      }
      let node = take(id)
      if (source.kind === 'chart') {
        // 固定PptxGenJS未写图表旋转；在原生graphicFrame上补齐，保留图表数据和可编辑性。
        find(node, 'xfrm')!.setAttribute(
          'rot',
          String(Math.round((((source.geometry.rotation % 360) + 360) % 360) * 60000))
        )
      }
      if (source.kind === 'connector') {
        const connector = make('p:cxnSp'),
          previous = find(node, 'nvSpPr')!
        const links = make('p:cNvCxnSpPr')
        for (const [end, tag] of [
          ['start', 'a:stCxn'],
          ['end', 'a:endCxn'],
        ] as const) {
          const endpoint = source.content[end]
          if (endpoint.kind !== 'elementAnchor') continue
          const target = nodes.get(exportObjectName(endpoint.elementId)),
            identity = target?.getElementsByTagNameNS(presentation, 'cNvPr')[0]
          if (!identity) throw new Error(translate('连接线目标未导出'))
          links.append(make(tag, { id: identity.getAttribute('id')!, idx: 0 }))
        }
        connector.append(
          make('p:nvCxnSpPr', {}, [find(previous, 'cNvPr')!, links, find(previous, 'nvPr')!]),
          ...Array.from(node.children).filter(
            (child) => child !== previous && child.localName !== 'txBody'
          )
        )
        node = connector
      }
      if (source.kind === 'image') {
        const fill = find(node, 'blipFill')!,
          crop = exportImageCrop(source.content, source.geometry),
          rect = make('a:srcRect', {
            l: Math.round(crop.left * 100000),
            r: Math.round(crop.right * 100000),
            t: Math.round(crop.top * 100000),
            b: Math.round(crop.bottom * 100000),
          })
        find(fill, 'srcRect')?.remove()
        fill.insertBefore(rect, find(fill, 'stretch') ?? null)
        const props = find(node, 'spPr')!,
          line = source.style.line
        if (line?.width) {
          const color = exportColor(line.color, model)
          find(props, 'ln')?.remove()
          props.append(
            make('a:ln', { w: Math.round(line.width * 12700) }, [
              colors(color.rgb, color.alpha),
              make('a:prstDash', {
                val: { solid: 'solid', dash: 'dash', dot: 'sysDot', dashDot: 'dashDot' }[line.dash],
              }),
            ])
          )
        }
      }
      return source.kind === 'shape' && source.content.text ? [node, take(id, 'text')] : [node]
    })
  }
  // 先脱离平铺树，后续组装会把成员移动到grpSp；不能在组装后再次移除成员。
  for (const node of all) node.remove()
  const result = visit(page.elementOrder, page.elements)
  if (used.size !== all.length) throw new Error(translate('固定导出器产生了冻结版本以外的对象'))
  tree.append(...result)
  return new XMLSerializer().serializeToString(doc)
}
