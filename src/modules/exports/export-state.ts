import { translate } from './messages'
import type { ExportRun } from '@aippt/protocol/types'

/** 导出状态名称：准备面板与历史列表描述的是同一条导出，用同一套说法。 */
export const exportStateNames: Record<ExportRun['state'], string> = {
  get waiting_browser() {
    return translate('exports.waitingBrowser')
  },
  get verifying() {
    return translate('exports.verifying')
  },
  get completed() {
    return translate('exports.completed')
  },
  get failed() {
    return translate('exports.failed')
  },
  get canceled() {
    return translate('exports.canceled')
  },
}

/** 生成并发布导出文件要用到的全部权限：历史窗口据此决定是否提供导出面板，面板据此判断资格是否还在。 */
export const exportCreateActions = [
  'deck.read',
  'export.read',
  'export.create',
  'asset.create',
  'asset.owner',
]
