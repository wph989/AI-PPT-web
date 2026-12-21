import type { DocWriteImageElement } from '@aippt/protocol/types'
import type { PPTElement } from '../../types/slides'
import { translate } from './messages'

// 图片与矢量对象共用同一坐标系和初始保护状态。
export function elementBase(view: PPTElement, scale: number) {
  return {
    elementId: view.id,
    elementRevision: 1,
    parentId: null,
    geometry: {
      x: view.left / scale,
      y: view.top / scale,
      width: view.width / scale,
      height: 'height' in view ? view.height / scale : 1,
      rotation: 'rotate' in view ? view.rotate : 0,
      flipX: false,
      flipY: false,
    },
    style: {},
    protection: {
      content: false,
      style: false,
      geometry: false,
      structure: false,
      brandPolicyRef: null,
      revision: 1,
    },
    overrides: { content: false, style: false, geometry: false, layout: false },
    originRef: null,
    sourceBindings: [],
  }
}

// 先应用原始裁剪，再按图框比例居中裁掉多余区域，防止图片拉伸。
export function imageCrop(
  element: DocWriteImageElement,
  fail: (message: string, id: string) => never
) {
  const { geometry } = element
  const { sourceWidth, sourceHeight, crop, fit } = element.content
  const visibleWidth = sourceWidth * (1 - crop.left - crop.right)
  const visibleHeight = sourceHeight * (1 - crop.top - crop.bottom)
  const sourceRatio = visibleWidth / visibleHeight
  const frameRatio = geometry.width / geometry.height
  let left = crop.left,
    right = crop.right,
    top = crop.top,
    bottom = crop.bottom
  if (Math.abs(sourceRatio - frameRatio) > 1e-8) {
    if (fit === 'contain')
      return fail(translate('留白式图片适配尚未接通，不能拉伸原图。'), element.elementId)
    if (sourceRatio > frameRatio) {
      const trim = (visibleWidth - visibleHeight * frameRatio) / sourceWidth / 2
      left += trim
      right += trim
    } else {
      const trim = (visibleHeight - visibleWidth / frameRatio) / sourceHeight / 2
      top += trim
      bottom += trim
    }
  }
  return { left, right, top, bottom }
}
