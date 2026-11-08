<template>
  <section class="ai-policies" aria-labelledby="ai-policy-title">
    <header class="policy-page-heading">
      <div>
        <p class="policy-eyebrow">AI 管理 / 运行控制</p>
        <h2 id="ai-policy-title">模型运行策略</h2>
        <p>调整新调用的默认期限和新测试证明的有效期，已有记录保留原策略。</p>
      </div>
      <span class="policy-scope-badge">平台级策略</span>
    </header>
    <p v-if="!canRead" role="status">当前账号没有读取模型策略的权限。</p>
    <article
      v-for="panel in canRead ? panels : []"
      :key="panel.kind"
      :aria-labelledby="`ai-${panel.kind}`"
    >
      <div class="policy-panel-heading">
        <div>
          <p class="policy-eyebrow">{{ panel.kind === 'test' ? '验证凭证' : '请求生命周期' }}</p>
          <h2 :id="`ai-${panel.kind}`">{{ panel.title }}</h2>
        </div>
        <span v-if="panel.revision !== null" class="policy-version-badge"
          >版本 {{ panel.revision }}</span
        >
      </div>
      <p class="policy-panel-intro">
        {{
          panel.kind === 'test'
            ? '控制能力测试证明多久需要重新验证，避免长期使用过期能力。'
            : '控制单次请求、重试退避和未知结果核对的时间边界。'
        }}
      </p>
      <p v-if="panel.message" role="status">{{ panel.message }}</p>
      <p v-if="panel.error" class="error" role="alert">{{ panel.error }}</p>
      <form @submit.prevent="save(panel)">
        <fieldset :disabled="!canManage || panel.busy || !panel.etag || panel.unknown">
          <legend>{{ panel.title }}数值</legend>
          <component
            v-for="(group, index) in fieldGroups(panel)"
            :key="index"
            :is="group.advanced ? 'details' : 'div'"
            :open="group.advanced && panel.conflict ? true : undefined"
          >
            <summary v-if="group.advanced">高级设置：退避与未知请求核对</summary>
            <div class="policy-fields">
              <label v-for="field in group.fields" :key="field.key">
                {{ field.label }}（{{ displayUnit(field) }}）
                <input
                  :value="displayValue(panel.draft[field.key], field)"
                  @input="
                    panel.draft[field.key] =
                      Number(($event.target as HTMLInputElement).value) * unitScale(field)
                  "
                  type="number"
                  step="any"
                  :min="field.min / unitScale(field)"
                  :max="field.max / unitScale(field)"
                  required
                />
                <small v-if="panel.conflict && panel.current[field.key] !== panel.draft[field.key]"
                  >当前保存值：{{ displayValue(panel.current[field.key], field) }}
                  {{ displayUnit(field) }}</small
                >
              </label>
            </div>
          </component>
        </fieldset>
        <div class="policy-actions">
          <button
            v-if="canManage"
            class="primary"
            type="submit"
            :disabled="panel.busy || !panel.etag || panel.unknown"
          >
            保存策略
          </button>
          <button type="button" :disabled="panel.busy" @click="load(panel)">
            {{ panel.unknown ? '核对保存结果' : '读取当前策略' }}
          </button>
          <span v-if="!canManage">当前账号仅可查看。</span>
          <span v-else-if="panel.etag && isDirty(panel)" role="status">有未保存修改</span>
        </div>
      </form>
    </article>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, reactive } from 'vue'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
type Field = { key: string; label: string; unit: string; min: number; max: number }
type Panel = {
  kind: 'test' | 'execution'
  title: string
  fields: Field[]
  draft: Record<string, number>
  current: Record<string, number>
  sent: Record<string, number> | null
  etag: string | null
  revision: number | null
  busy: boolean
  unknown: boolean
  conflict: boolean
  error: string
  message: string
}
const session = useSession()
const unitScale = (field: Field) =>
  field.key === 'validForSeconds' ? 86400 : field.unit === '毫秒' ? 1000 : 1
const displayUnit = (field: Field) =>
  field.key === 'validForSeconds' ? '天' : field.unit === '毫秒' ? '秒' : field.unit
const displayValue = (value: number, field: Field) => Number((value / unitScale(field)).toFixed(8))
const isDirty = (panel: Panel) =>
  panel.fields.some((field) => panel.draft[field.key] !== panel.current[field.key])
const fieldGroups = (panel: Panel) =>
  panel.kind === 'test'
    ? [{ advanced: false, fields: panel.fields }]
    : [
        { advanced: false, fields: panel.fields.slice(0, 2) },
        { advanced: true, fields: panel.fields.slice(2) },
      ]
const canRead = computed(
  () =>
    session.me?.personalActions.includes('ai.read') ||
    session.me?.platformActions.includes('platform.ai.read')
)
const canManage = computed(() => session.me?.platformActions.includes('platform.ai.manage'))
const field = (key: string, label: string, unit: string, min: number, max: number): Field => ({
  key,
  label,
  unit,
  min,
  max,
})
const panel = (kind: Panel['kind'], title: string, fields: Field[]): Panel => ({
  kind,
  title,
  fields,
  draft: {},
  current: {},
  sent: null,
  etag: null,
  revision: null,
  busy: false,
  unknown: false,
  conflict: false,
  error: '',
  message: '',
})
const panels = reactive([
  panel('test', '能力测试有效期', [
    field('validForSeconds', '测试证明有效期限', '秒', 1, 31536000),
  ]),
  panel('execution', '调用超时、退避与核对', [
    field('defaultRequestTimeoutSeconds', '新模型默认请求超时', '秒', 1, 600),
    field('invocationDeadlineSeconds', '逻辑调用总期限', '秒', 1, 86400),
    field('retryBaseMs', '临时故障退避基准', '毫秒', 100, 60000),
    field('retryMaxMs', '临时故障退避上限', '毫秒', 100, 3600000),
    field('reconcileIntervalSeconds', '未知请求核对间隔', '秒', 1, 3600),
    field('maxReconcileQueries', '未知请求最多核对次数', '次', 0, 1000),
    field('reconcileQueryTimeoutSeconds', '单次核对超时', '秒', 1, 600),
  ]),
])
const schema = (value: Panel) => (value.kind === 'test' ? 'AiTestPolicy' : 'AiExecutionPolicy')
const values = (value: Panel, data: Record<string, number>) =>
  Object.fromEntries(value.fields.map(({ key }) => [key, data[key]!]))
async function load(value: Panel) {
  value.busy = true
  value.error = ''
  try {
    const response = await api.request<Record<string, number>>(`/ai/${value.kind}-policy`, {
      schema: schema(value),
    })
    const current = values(value, response.data)
    const confirmed =
      value.unknown &&
      value.sent &&
      value.fields.every(({ key }) => current[key] === value.sent![key])
    value.current = current
    value.etag = response.etag
    value.revision = response.data.revision!
    if ((value.unknown && !confirmed) || value.conflict) {
      value.conflict = true
      value.message = '已读取当前策略，草稿已保留。请比较当前保存值后再保存。'
    } else {
      value.draft = { ...current }
      value.message = confirmed ? '已核对：策略与发送内容一致。' : ''
    }
    value.unknown = false
  } catch (error) {
    value.error = error instanceof Error ? error.message : '策略读取失败'
  } finally {
    value.busy = false
  }
}
async function save(value: Panel) {
  if (!canManage.value || value.unknown || !value.etag || value.busy) return
  // 单位只影响显示；保存仍须满足原协议的整数秒/毫秒精度，避免浮点误差写入策略。
  for (const field of value.fields) {
    const number = value.draft[field.key]
    const rounded = Math.round(number)
    if (
      !Number.isFinite(number) ||
      Math.abs(number - rounded) > 0.000001 ||
      rounded < field.min ||
      rounded > field.max
    ) {
      value.error = `${field.label}超出范围或精度，最小精度为${field.unit === '毫秒' ? '1毫秒' : '1秒'}。`
      return
    }
    value.draft[field.key] = rounded
  }
  if (value.kind === 'execution' && value.draft.retryMaxMs! < value.draft.retryBaseMs!) {
    value.error = '退避上限不得小于基准。'
    return
  }
  value.busy = true
  value.error = ''
  value.message = ''
  value.sent = values(value, value.draft)
  try {
    const response = await api.request<Record<string, number>>(`/ai/${value.kind}-policy`, {
      method: 'PATCH',
      etag: value.etag,
      body: value.sent,
      schema: schema(value),
    })
    value.current = values(value, response.data)
    value.draft = { ...value.current }
    value.etag = response.etag
    value.revision = response.data.revision!
    value.conflict = false
    value.message = '策略已保存，适用于新记录。'
  } catch (error) {
    if (!(error instanceof ApiError) || error.status >= 500) {
      // 响应丢失不能证明写入失败；先读当前聚合，避免换ETag盲目重写覆盖别人配置。
      value.unknown = true
      value.error = '保存结果尚未确认，请先核对保存结果。'
    } else {
      value.conflict = error.status === 412
      value.error = value.conflict ? '策略已被修改，请读取当前策略，草稿会保留。' : error.message
    }
  } finally {
    value.busy = false
  }
}
onMounted(() => {
  if (canRead.value) void Promise.all(panels.map(load))
})
</script>
<style scoped>
.ai-policies > p {
  color: #52647d;
  font-size: 15px;
}
.policy-page-heading {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 20px;
  margin-bottom: 24px;
}
.policy-page-heading h2 {
  margin: 0;
}
.policy-page-heading > div > p:last-child {
  margin: 8px 0 0;
  color: #52647d;
}
.policy-eyebrow {
  margin: 0 0 6px;
  color: #6c7d99;
  font-size: 12px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.policy-scope-badge,
.policy-version-badge {
  display: inline-flex;
  align-items: center;
  padding: 5px 9px;
  border-radius: 5px;
  background: #eef3ff;
  color: #3157d5;
  font-size: 13px;
  white-space: nowrap;
}
.ai-policies article {
  background: white;
  border: 1px solid #e1e7ef;
  border-radius: 12px;
  padding: 20px;
  margin: 16px 0;
}
.ai-policies article > p {
  color: #52647d;
  font-size: 15px;
}
.policy-panel-heading {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
}
.policy-panel-heading h2 {
  margin: 0;
  font-size: 20px;
}
.policy-panel-intro {
  margin-top: 10px;
}
.policy-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.policy-fields label {
  display: grid;
  gap: 7px;
}
.policy-fields small {
  font-size: 15px;
}
.policy-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 20px;
}
.policy-actions span {
  color: #52647d;
  font-size: 15px;
}
legend {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
