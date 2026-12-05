import { translate } from './messages'
import type {
  AgentPolicy,
  AiExecutionPolicy,
  AiTestPolicy,
  RetentionSetting,
  TaskRuntimePolicy,
  TaskWaitPolicy,
} from '@aippt/protocol/types'
import type { usePlatformAccess } from './access'

export interface NumericField {
  key: string
  label: string
  /** 协议里的单位，也是保存值的最小精度。 */
  unit: string
  min: number
  max: number
  /** 界面上换一个更顺手的单位：显示值 = 保存值 ÷ scale。 */
  shown?: { unit: string; scale: number }
}
export interface NumericGroup {
  title?: string
  description?: string
  /** 默认折叠的高级设置：这里是折叠标题。 */
  advanced?: string
  fields: NumericField[]
}
export interface NumericSettingDefinition<Data extends { revision: number }> {
  headingId: string
  title: string
  description: string
  /** 标题下方的补充说明，每条一段。 */
  notes?: string[]
  /** 提示里对这项设置的称呼。 */
  noun: string
  path: string
  schema: string
  canRead(): boolean
  canManage(): boolean
  groups: NumericGroup[]
  /** 数值在服务器数据里的位置：有的放在 values 里，有的平铺在顶层。 */
  source(data: Data): Record<string, number>
  /** 字段之间的约束，按协议单位检查；不满足时返回要显示的说明。 */
  rule?(values: Record<string, number>): string
  savedText: string
  saveLabel?: string
  revisionText?(data: Data): string
}

type Access = ReturnType<typeof usePlatformAccess>

const field = (
  key: string,
  label: Parameters<typeof translate>[0],
  unit: Parameters<typeof translate>[0] | 'token',
  min: number,
  max: number
): NumericField => ({
  key,
  get label() {
    return translate(label)
  },
  get unit() {
    return unit === 'token' ? unit : translate(unit)
  },
  min,
  max,
})
// 毫秒按秒显示、秒按天显示：保存值仍是协议单位的整数。
const inSeconds = (value: NumericField): NumericField => ({
  ...value,
  get label() {
    return value.label
  },
  get unit() {
    return value.unit
  },
  shown: {
    get unit() {
      return translate('秒')
    },
    scale: 1000,
  },
})
const inDays = (value: NumericField): NumericField => ({
  ...value,
  get label() {
    return value.label
  },
  get unit() {
    return value.unit
  },
  shown: {
    get unit() {
      return translate('天')
    },
    scale: 86400,
  },
})
// 平铺在顶层的策略：除数值外只有版本和更新时间。
const flat = (data: object) => data as unknown as Record<string, number>

export const retentionSetting = (access: Access): NumericSettingDefinition<RetentionSetting> => ({
  headingId: 'retention-heading',
  get title() {
    return translate('数据保留期限')
  },
  get description() {
    return translate('修改仅影响新记录，已有文稿的预计清理时间和历史记录到期时间不变。')
  },
  notes: [
    translate('文稿未彻底删除前，历史版本和正式导出长期保留；有效资源引用优先保护。'),
    translate('到期后仍检查有效引用和在途任务，满足清理条件才会删除。'),
  ],
  get noun() {
    return translate('保留期限')
  },
  path: '/retention-setting',
  schema: 'RetentionSetting',
  canRead: () => access.platformManage.value,
  canManage: () => access.platformManage.value,
  groups: [
    {
      fields: [
        field('trashDays', '回收站保留', '天', 1, 3650),
        field('temporaryHours', '临时资产保留', '小时', 1, 87600),
        field('failedArtifactDays', '失败中间产物保留', '天', 1, 3650),
        field('taskDays', '终结任务保留', '天', 1, 3650),
        field('callDays', '终结模型调用保留', '天', 1, 3650),
      ],
    },
  ],
  source: (data) => data.values,
  get savedText() {
    return translate('保留期限已保存，仅影响新记录。')
  },
})

export const waitingSetting = (access: Access): NumericSettingDefinition<TaskWaitPolicy> => ({
  headingId: 'waiting-heading',
  get title() {
    return translate('人工等待期限')
  },
  get description() {
    return translate('仅影响新建任务。已有任务继续使用创建时的等待期限。')
  },
  get noun() {
    return translate('等待期限')
  },
  path: '/task-policies/waiting',
  schema: 'TaskWaitPolicy',
  canRead: () => access.runtimeRead.value,
  canManage: () => access.runtimeManage.value,
  groups: [
    {
      fields: [
        field('warnAfterSeconds', '等待告警时间', '秒', 1, 2592000),
        field('expiresAfterSeconds', '等待截止时间', '秒', 1, 2592000),
      ],
    },
  ],
  source: flat,
  rule: (values) =>
    values.expiresAfterSeconds! < values.warnAfterSeconds!
      ? translate('等待截止不能早于告警时间。')
      : '',
  get savedText() {
    return translate('等待期限已保存，仅影响新建任务。')
  },
})

// 管理页只开放已接入运行时的参数：没有列进分组的契约值不提供输入，也不随保存提交，
// 避免让用户调整尚未生效的能力。分组按实际运行职责划分，执行心跳、投递重试与日历计算的生效时机各不相同。
export const runtimeSetting = (access: Access): NumericSettingDefinition<TaskRuntimePolicy> => ({
  headingId: 'runtime-heading-policy',
  get title() {
    return translate('执行与扫描')
  },
  get description() {
    return translate('新执行资格和新轮扫描读取当前设置；在途执行资格保留原期限。')
  },
  get noun() {
    return translate('运行参数')
  },
  path: '/task-policies/runtime',
  schema: 'TaskRuntimePolicy',
  canRead: () => access.runtimeRead.value,
  canManage: () => access.runtimeManage.value,
  groups: [
    {
      get title() {
        return translate('执行与心跳')
      },
      fields: [
        field('stepLeaseSeconds', '执行资格期限', '秒', 10, 3600),
        field('heartbeatSeconds', '执行心跳间隔', '秒', 1, 600),
      ],
    },
    {
      get title() {
        return translate('任务扫描')
      },
      fields: [
        field('scanIntervalMs', '任务扫描间隔', '毫秒', 100, 60000),
        field('scanBatchSize', '每批扫描数量', '项', 1, 1000),
        field('scanTimeBudgetMs', '每轮投递时间预算', '毫秒', 50, 10000),
      ],
    },
    {
      get title() {
        return translate('投递与准入')
      },
      fields: [
        field('dispatchLeaseSeconds', '投递认领期限', '秒', 5, 3600),
        field('dispatchRetryBaseMs', '投递重试起始间隔', '毫秒', 100, 60000),
        field('dispatchRetryMaxMs', '投递重试最长间隔', '毫秒', 100, 3600000),
        field('dispatchRecheckSeconds', '投递结果核对间隔', '秒', 1, 3600),
        field('admissionWakeMs', '并发不足时核对间隔', '毫秒', 100, 60000),
      ],
    },
    {
      get title() {
        return translate('定时触发')
      },
      fields: [
        field('scheduleScanSeconds', '定时任务扫描间隔', '秒', 1, 60),
        field('misfireGraceSeconds', '漏跑判定宽限', '秒', 1, 3600),
        field('occurrenceExpandLimit', '每轮触发诊断数量', '项', 1, 1000),
        field('scheduleCandidatesPerBatch', '每轮日历计算数量', '项', 1, 10000),
      ],
    },
  ],
  source: flat,
  rule: (values) =>
    3 * values.heartbeatSeconds! > values.stepLeaseSeconds!
      ? translate('执行资格期限须至少容纳三次心跳。')
      : values.dispatchRetryMaxMs! < values.dispatchRetryBaseMs!
        ? translate('投递重试最长间隔不得小于起始间隔。')
        : '',
  get savedText() {
    return translate('运行参数已保存。')
  },
})

export const aiTestSetting = (access: Access): NumericSettingDefinition<AiTestPolicy> => ({
  headingId: 'ai-test',
  get title() {
    return translate('能力测试有效期')
  },
  get description() {
    return translate('控制能力测试证明多久需要重新验证，避免长期使用过期能力。')
  },
  get noun() {
    return translate('测试有效期')
  },
  path: '/ai/test-policy',
  schema: 'AiTestPolicy',
  canRead: () => access.aiPolicyRead.value,
  canManage: () => access.aiPolicyManage.value,
  groups: [
    {
      fields: [inDays(field('validForSeconds', '测试证明有效期限', '秒', 1, 31536000))],
    },
  ],
  source: flat,
  get savedText() {
    return translate('测试有效期已保存，适用于新的测试证明。')
  },
})

export const aiExecutionSetting = (
  access: Access
): NumericSettingDefinition<AiExecutionPolicy> => ({
  headingId: 'ai-execution',
  get title() {
    return translate('调用超时、退避与核对')
  },
  get description() {
    return translate(
      '控制单次请求、普通逻辑调用、重试和结果核对的时间。整稿创作期限在“Agent 预算”设置。'
    )
  },
  get noun() {
    return translate('调用策略')
  },
  path: '/ai/execution-policy',
  schema: 'AiExecutionPolicy',
  canRead: () => access.aiPolicyRead.value,
  canManage: () => access.aiPolicyManage.value,
  groups: [
    {
      fields: [
        field('defaultRequestTimeoutSeconds', '新模型默认请求超时', '秒', 1, 600),
        field('invocationDeadlineSeconds', '逻辑调用总期限', '秒', 1, 86400),
      ],
    },
    {
      get advanced() {
        return translate('高级设置：退避与未知请求核对')
      },
      fields: [
        inSeconds(field('retryBaseMs', '临时故障退避基准', '毫秒', 100, 60000)),
        inSeconds(field('retryMaxMs', '临时故障退避上限', '毫秒', 100, 3600000)),
        field('reconcileIntervalSeconds', '未知请求核对间隔', '秒', 1, 3600),
        field('maxReconcileQueries', '未知请求最多核对次数', '次', 0, 1000),
        field('reconcileQueryTimeoutSeconds', '单次核对超时', '秒', 1, 600),
      ],
    },
  ],
  source: flat,
  rule: (values) =>
    values.retryMaxMs! < values.retryBaseMs! ? translate('退避上限不得小于基准。') : '',
  get savedText() {
    return translate('调用策略已保存，适用于新的调用。')
  },
})

export const agentBudgetSetting = (access: Access): NumericSettingDefinition<AgentPolicy> => ({
  headingId: 'agent-budget-title',
  get title() {
    return translate('Agent 预算')
  },
  get description() {
    return translate('设置新任务的调用、上下文和执行上限。已有任务继续使用固定预算。')
  },
  get noun() {
    return translate('预算')
  },
  path: '/agent/policy',
  schema: 'AgentPolicy',
  canRead: () => access.platformManage.value,
  canManage: () => access.platformManage.value,
  groups: [
    {
      get title() {
        return translate('上下文')
      },
      get description() {
        return translate('超出输入预算时明确提示调整范围，保留输出空间。')
      },
      fields: [
        field('contextMaxInputTokens', '输入上下文上限', 'token', 1024, 1048576),
        field('reservedOutputTokens', '保留输出预算', 'token', 128, 131072),
      ],
    },
    {
      get title() {
        return translate('任务调用与时间')
      },
      get description() {
        return translate(
          '调用次数持续累计；执行时长只累计实际执行，人工或浏览器等待、暂停和排队不计时。'
        )
      },
      fields: [
        field('taskMaxModelRequests', '任务模型请求上限', '次', 1, 10000),
        field('taskMaxToolCalls', '任务工具调用上限', '次', 1, 20000),
        field('taskMaxSearchItems', '任务检索条目上限', '项', 1, 10000),
        field('taskExecutionSeconds', '累计执行时长上限', '秒', 60, 604800),
      ],
    },
    {
      get title() {
        return translate('质量修复')
      },
      get description() {
        return translate('限制质量检查失败后的自动修复次数。')
      },
      fields: [field('qualityRepairLimit', '质量修复上限', '次', 0, 10)],
    },
  ],
  source: (data) => data.values,
  rule: (values) =>
    values.reservedOutputTokens! >= values.contextMaxInputTokens!
      ? translate('保留输出须小于输入上下文预算。')
      : '',
  get savedText() {
    return translate('Agent 预算已保存，适用于新任务。保存配置不会发起模型请求。')
  },
  get saveLabel() {
    return translate('保存 Agent 预算')
  },
  revisionText: (data) =>
    translate('配置 v{value1} · 生效 v{value2}', {
      value1: data.revision,
      value2: data.effectiveVersion,
    }),
})
