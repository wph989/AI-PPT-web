<template>
  <section class="ai-policies" aria-labelledby="ai-policy-title">
    <p class="eyebrow">平台设置 · 模型运行</p>
    <h1 id="ai-policy-title">模型运行策略</h1>
    <p>调整新调用的默认期限和新测试证明的有效期，已有记录保留原策略。</p>
    <p v-if="!canRead" role="status">当前账号没有读取模型策略的权限。</p>
    <article
      v-for="panel in canRead ? panels : []"
      :key="panel.kind"
      :aria-labelledby="`ai-${panel.kind}`"
    >
      <h2 :id="`ai-${panel.kind}`">{{ panel.title }}</h2>
      <p v-if="panel.revision !== null">版本 {{ panel.revision }}</p>
      <p v-if="panel.message" role="status">{{ panel.message }}</p>
      <p v-if="panel.error" class="error" role="alert">{{ panel.error }}</p>
      <form @submit.prevent="save(panel)">
        <fieldset :disabled="!canManage || panel.busy || !panel.etag || panel.unknown">
          <legend>{{ panel.title }}数值</legend>
          <div class="policy-fields">
            <label v-for="field in panel.fields" :key="field.key">
              {{ field.label }}（{{ field.unit }}）
              <input
                v-model.number="panel.draft[field.key]"
                type="number"
                step="1"
                :min="field.min"
                :max="field.max"
                required
              />
              <small v-if="panel.conflict && panel.current[field.key] !== panel.draft[field.key]"
                >当前保存值：{{ panel.current[field.key] }}</small
              >
            </label>
          </div>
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
.ai-policies {
  max-width: 1280px;
  margin: auto;
  padding: 28px 32px 48px;
}
.eyebrow {
  color: #5b6f91;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 2px;
  margin: 0 0 10px;
}
h1 {
  font-size: 28px;
  font-weight: 700;
  margin: 0 0 12px;
}
h2 {
  font-size: 18px;
  font-weight: 700;
  margin: 0 0 12px;
}
p {
  line-height: 1.6;
  margin: 0 0 12px;
}
article {
  background: white;
  border: 1px solid #dce4f2;
  border-radius: 10px;
  padding: 24px;
  margin-top: 24px;
}
fieldset {
  border: 0;
  padding: 0;
  margin: 0;
}
legend {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.policy-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}
label {
  display: grid;
  gap: 8px;
  line-height: 1.6;
}
input {
  width: 100%;
  min-width: 0;
  padding: 10px 12px;
  color: #172949;
  border: 1px solid #c5d2e8;
  border-radius: 5px;
}
small {
  color: #5b6f91;
}
.policy-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  margin-top: 24px;
}
button {
  padding: 10px 16px;
  border: 1px solid #c5d2e8;
  border-radius: 5px;
  background: white;
  color: #172949;
  cursor: pointer;
}
button.primary {
  background: #3157d5;
  border-color: #3157d5;
  color: white;
}
button:disabled {
  cursor: default;
  opacity: 0.65;
}
input:focus-visible,
button:focus-visible {
  outline: 3px solid #8da4f0;
  outline-offset: 3px;
}
.error {
  color: #a22736;
}
@media (max-width: 700px) {
  .ai-policies {
    padding: 20px 18px 36px;
  }
  article {
    padding: 18px;
  }
  .policy-fields {
    grid-template-columns: 1fr;
  }
}
</style>
