import type { Schedule, ScheduleInput, ScheduleOccurrence } from '@aippt/protocol/types'
import { formatDateTime } from '../shared/format'
import { translate } from './messages'

/** 周期规则的三种常用写法；其余一律按自定义 Cron 处理。 */
export type RepeatPreset = 'weekdays' | 'daily' | 'weekly'
export const repeatLabels: Record<RepeatPreset, string> = {
  get weekdays() {
    return translate('task.scheduleForm.weekdays')
  },
  get daily() {
    return translate('task.scheduleForm.daily')
  },
  get weekly() {
    return translate('task.scheduleForm.weekly')
  },
}
const presetDays: Record<RepeatPreset, string> = { weekdays: '1-5', daily: '*', weekly: '1' }
const presetPattern = /^(\d{1,2}) (\d{1,2}) \* \* (1-5|1|\*)$/

/** Cron 是否就是某个常用写法；是则给出它的重复方式和执行时刻（HH:mm）。 */
export function parsePreset(cron: string): { preset: RepeatPreset; time: string } | null {
  const match = presetPattern.exec(cron.trim())
  if (!match) return null
  const [, minute, hour, days] = match
  const preset = (Object.keys(presetDays) as RepeatPreset[]).find((key) => presetDays[key] === days)
  return preset ? { preset, time: `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}` } : null
}
export function presetCron(preset: RepeatPreset, time: string) {
  const [hour, minute] = time.split(':').map(Number)
  return `${minute || 0} ${hour || 0} * * ${presetDays[preset]}`
}
/** 列表和详情里对规则的一句话说明。 */
export function describeRule(rule: Pick<Schedule, 'kind' | 'cron' | 'runAt'>) {
  if (rule.kind !== 'cron') return formatDateTime(rule.runAt)
  const preset = parsePreset(rule.cron ?? '')
  return preset
    ? `${repeatLabels[preset.preset]} ${preset.time}`
    : translate('task.scheduleForm.customRule', { cron: rule.cron ?? '' })
}

/** 可以定时执行的任务类型；显示名称取自任务类型名称表。 */
export const scheduleCapabilities: ScheduleInput['payload']['capability'][] = [
  'quality.check',
  'ppt.author',
]

/** 表单里的时间按本机时区填写，请求里是带时区的 ISO 时间。 */
export const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
/**
 * ISO 时间换成 datetime-local 控件的值（本机时区，精确到秒）；无法解析时为空。
 * 写法与控件自己报告的值一致（整分时不带秒）：否则每敲一个键，框架都会把值重新写回控件，打断正在输入的那一段。
 */
export function toLocalInput(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 19)
  return local.endsWith(':00') ? local.slice(0, 16) : local
}
/** datetime-local 控件的值换成 ISO 时间；控件为空或值超出可表示的范围时为空。 */
export function fromLocalInput(value: string) {
  const date = new Date(value)
  return value && !Number.isNaN(date.getTime()) ? date.toISOString() : ''
}

export const occurrenceDecisionLabels: Record<ScheduleOccurrence['decision'], string> = {
  get execute() {
    return translate('task.scheduleForm.decisionExecute')
  },
  get overlap_skip() {
    return translate('task.scheduleForm.decisionOverlapSkip')
  },
  get queued_one() {
    return translate('task.scheduleForm.decisionQueued')
  },
  get merged() {
    return translate('task.scheduleForm.decisionMerged')
  },
  get misfire_skip() {
    return translate('task.scheduleForm.decisionMisfireSkip')
  },
  get misfire_run_once() {
    return translate('task.scheduleForm.decisionCatchUp')
  },
  get dst_missing() {
    return translate('task.scheduleForm.decisionDstMissing')
  },
  get boundary_skip() {
    return translate('task.scheduleForm.decisionBoundary')
  },
  get permission_failed() {
    return translate('task.scheduleForm.decisionPermission')
  },
}

/**
 * 表单上的定时规则。与请求正文的差别只在便于填写：页面和对象标识是可以直接输入的文本，
 * 可选的时间留空表示不设。
 */
export interface ScheduleDraft {
  name: string
  capability: ScheduleInput['payload']['capability']
  deckId: string
  kind: ScheduleInput['kind']
  cron: string
  /** 直接填写 Cron，不用常用写法。 */
  customCron: boolean
  /** 执行一次的时刻，带时区的 ISO 时间。 */
  runAt: string
  timezone: string
  startsAt: string
  endsAt: string
  misfirePolicy: ScheduleInput['misfirePolicy']
  overlapPolicy: ScheduleInput['overlapPolicy']
  dstPolicy: ScheduleInput['dstPolicy']
  scope: ScheduleInput['payload']['target']['scope']
  /** 页面、对象标识，用逗号或空白分隔。 */
  pageIds: string
  objectIds: string
  prompt: string
  enabled: boolean
}

const defaultCron = '0 9 * * 1-5'
export const splitIds = (value: string) => value.split(/[,，\s]+/).filter(Boolean)

export function emptyDraft(): ScheduleDraft {
  return {
    name: '',
    capability: 'quality.check',
    deckId: '',
    kind: 'cron',
    cron: defaultCron,
    customCron: false,
    runAt: '',
    timezone: 'Asia/Shanghai',
    startsAt: '',
    endsAt: '',
    misfirePolicy: 'skip',
    overlapPolicy: 'skip',
    dstPolicy: 'once_skip_missing',
    scope: 'deck',
    pageIds: '',
    objectIds: '',
    prompt: '',
    enabled: true,
  }
}
export function toDraft(rule: ScheduleInput): ScheduleDraft {
  const cron = rule.cron ?? defaultCron
  return {
    name: rule.name,
    capability: rule.payload.capability,
    deckId: rule.payload.deckId,
    kind: rule.kind,
    cron,
    customCron: !parsePreset(cron),
    runAt: rule.runAt ?? '',
    timezone: rule.timezone,
    startsAt: rule.startsAt ?? '',
    endsAt: rule.endsAt ?? '',
    misfirePolicy: rule.misfirePolicy,
    overlapPolicy: rule.overlapPolicy,
    dstPolicy: rule.dstPolicy,
    scope: rule.payload.target.scope,
    pageIds: rule.payload.target.pageIds?.join(', ') ?? '',
    objectIds: rule.payload.target.objectIds?.join(', ') ?? '',
    prompt: rule.payload.prompt ?? '',
    enabled: rule.enabled,
  }
}
export function toInput(draft: ScheduleDraft): ScheduleInput {
  return {
    name: draft.name.trim(),
    kind: draft.kind,
    ...(draft.kind === 'cron' ? { cron: draft.cron.trim() } : { runAt: draft.runAt.trim() }),
    ...(draft.startsAt.trim() ? { startsAt: draft.startsAt.trim() } : {}),
    ...(draft.endsAt.trim() ? { endsAt: draft.endsAt.trim() } : {}),
    timezone: draft.timezone.trim(),
    enabled: draft.enabled,
    overlapPolicy: draft.overlapPolicy,
    misfirePolicy: draft.misfirePolicy,
    dstPolicy: draft.dstPolicy,
    payload: {
      capability: draft.capability,
      deckId: draft.deckId,
      sourcePolicyMode: 'current_at_trigger',
      ...(draft.prompt ? { prompt: draft.prompt } : {}),
      target: {
        scope: draft.scope,
        ...(draft.scope !== 'deck' ? { pageIds: splitIds(draft.pageIds) } : {}),
        ...(draft.scope === 'object' ? { objectIds: splitIds(draft.objectIds) } : {}),
      },
    },
  }
}
/** 同一份表单内容得到同一个指纹：用来判断草稿有没有改动、服务器上的规则是不是发出的那一份。 */
export const draftFingerprint = (draft: ScheduleDraft) => JSON.stringify(toInput(draft))
export const ruleFingerprint = (rule: Partial<ScheduleInput> & { name: string }) =>
  draftFingerprint(
    toDraft({
      ...(rule as ScheduleInput),
      startsAt: rule.startsAt ?? undefined,
      endsAt: rule.endsAt ?? undefined,
    })
  )
