import { translate } from './messages'
/** 前后端共同认作当前浏览器规范化实现；版本变化时必须同步服务端固定常量。 */
export const PPTIST_IMPORT_PARSER = {
  id: 'pptist-browser-pptx',
  version: 'pptxtojson-3.0.2/pptist-import-v1',
} as const

/** 这些提示随冻结模型一起持久化，刷新或响应丢失后不能重新生成另一组说明。 */
export const PPTIST_IMPORT_WARNINGS = [
  translate(
    '仅保存PPTist当前可编辑的文字、形状、纯色页面背景和备注；图片、表格、图表、组合等对象会阻止云端导入。'
  ),
  translate(
    '浏览器规范化后的字体、位置和颜色可能与Office/WPS原始渲染不同，未证明OOXML逐对象无损。'
  ),
] as const
