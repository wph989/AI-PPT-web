import type {
  Template,
  TemplateSlot,
  TemplateValidation,
  TemplateVersion,
} from '@aippt/protocol/types'
import type { BadgeTone } from '@/components/ui/Badge.vue'

/** 模板、版本与验证各状态在界面上的名称；目录、版本表和版本详情共用这一份。 */
export const templateStatusLabels: Record<Template['status'], string> = {
  draft: '草稿',
  published: '已发布',
  inactive: '已停用',
}
export const templateStatusTones: Record<Template['status'], BadgeTone> = {
  draft: 'warning',
  published: 'success',
  inactive: 'neutral',
}
export const versionStatusLabels: Record<TemplateVersion['status'], string> = {
  parsing: '正在解析',
  draft: '待确认',
  validating: '正在验证',
  validated: '验证通过',
  published: '已发布',
  failed: '验证失败',
}
export const versionStatusTones: Record<TemplateVersion['status'], BadgeTone> = {
  parsing: 'brand',
  draft: 'warning',
  validating: 'brand',
  validated: 'success',
  published: 'success',
  failed: 'danger',
}
export const readinessLabels: Record<TemplateVersion['generationReadiness']['state'], string> = {
  preparing: '准备中',
  ready: '可用于生成',
  blocked: '需要处理问题',
}
export const readinessTones: Record<TemplateVersion['generationReadiness']['state'], BadgeTone> = {
  preparing: 'brand',
  ready: 'success',
  blocked: 'warning',
}
export const validationLabels: Record<TemplateValidation['status'], string> = {
  queued: '验证排队中',
  running: '正在验证',
  passed: '验证通过',
  blocked: '验证未通过',
  failed: '验证失败',
}
export const slotSemanticLabels: Record<TemplateSlot['semantic'], string> = {
  title: '标题',
  body: '正文',
  image: '图片',
  table: '表格',
  chart: '图表',
  decoration: '装饰',
}
export type OverflowAction = NonNullable<TemplateSlot['overflowActions']>[number]
export const overflowActionLabels: Record<OverflowAction, string> = {
  split_page: '拆页',
  rewrite: '改写',
  change_layout: '更换布局',
  warn: '提示溢出',
}
