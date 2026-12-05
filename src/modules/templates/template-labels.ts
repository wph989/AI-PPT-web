import { translate } from './messages'
import type {
  Template,
  TemplateSlot,
  TemplateValidation,
  TemplateVersion,
} from '@aippt/protocol/types'
import type { BadgeTone } from '@/components/ui/Badge.vue'

/** 模板、版本与验证各状态在界面上的名称；目录、版本表和版本详情共用这一份。 */
export const templateStatusLabels: Record<Template['status'], string> = {
  get draft() {
    return translate('templates.detail.draft')
  },
  get published() {
    return translate('templates.detail.published')
  },
  get inactive() {
    return translate('templates.detail.inactive')
  },
}
export const templateStatusTones: Record<Template['status'], BadgeTone> = {
  draft: 'warning',
  published: 'success',
  inactive: 'neutral',
}
export const versionStatusLabels: Record<TemplateVersion['status'], string> = {
  get parsing() {
    return translate('templates.detail.parsing')
  },
  get draft() {
    return translate('templates.detail.notReady')
  },
  get validating() {
    return translate('templates.detail.parsing')
  },
  get validated() {
    return translate('templates.detail.ready')
  },
  get published() {
    return translate('templates.detail.published')
  },
  get failed() {
    return translate('templates.detail.parseFailed')
  },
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
  get preparing() {
    return translate('templates.detail.preparing')
  },
  get ready() {
    return translate('templates.detail.generationReady')
  },
  get blocked() {
    return translate('templates.detail.needsAttention')
  },
}
export const readinessTones: Record<TemplateVersion['generationReadiness']['state'], BadgeTone> = {
  preparing: 'brand',
  ready: 'success',
  blocked: 'warning',
}
export const validationLabels: Record<TemplateValidation['status'], string> = {
  get queued() {
    return translate('templates.detail.validationQueued')
  },
  get running() {
    return translate('templates.detail.validating')
  },
  get passed() {
    return translate('templates.detail.validationPassed')
  },
  get blocked() {
    return translate('templates.detail.validationRejected')
  },
  get failed() {
    return translate('templates.detail.validationFailed')
  },
}
export const slotSemanticLabels: Record<TemplateSlot['semantic'], string> = {
  get title() {
    return translate('templates.detail.slotTitle')
  },
  get body() {
    return translate('templates.detail.slotBody')
  },
  get image() {
    return translate('templates.detail.slotImage')
  },
  get table() {
    return translate('templates.detail.slotTable')
  },
  get chart() {
    return translate('templates.detail.slotChart')
  },
  get decoration() {
    return translate('templates.detail.slotDecoration')
  },
}
export type OverflowAction = NonNullable<TemplateSlot['overflowActions']>[number]
export const overflowActionLabels: Record<OverflowAction, string> = {
  get split_page() {
    return translate('templates.detail.splitSlides')
  },
  get rewrite() {
    return translate('templates.detail.rewrite')
  },
  get change_layout() {
    return translate('templates.detail.changeLayout')
  },
  get warn() {
    return translate('templates.detail.showOverflow')
  },
}
