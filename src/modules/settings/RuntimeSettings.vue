<template>
  <section class="runtime-settings" aria-labelledby="runtime-heading">
    <header class="settings-heading">
      <div>
        <p class="eyebrow">平台设置</p>
        <h1 id="runtime-heading">任务运行设置</h1>
        <p>配置任务执行与人工等待期限。暂停的等待任务保留剩余时间。</p>
      </div>
    </header>
    <p v-if="!canRead" role="status">当前账号没有读取运行设置的权限。</p>
    <template v-else>
      <ConcurrencySettings />
      <article
        v-for="panel in panels"
        :key="panel.kind"
        class="policy-panel"
        :aria-labelledby="`${panel.kind}-heading`"
      >
        <div class="panel-heading">
          <div>
            <h2 :id="`${panel.kind}-heading`">{{ panel.title }}</h2>
            <p>{{ panel.description }}</p>
          </div>
          <span v-if="panel.revision !== null" class="revision">版本 {{ panel.revision }}</span>
        </div>
        <p v-if="panel.message" role="status" class="notice">{{ panel.message }}</p>
        <p v-if="panel.error" role="alert" class="failure">{{ panel.error }}</p>
        <form @submit.prevent="save(panel)">
          <fieldset :disabled="panel.busy || !panel.etag || !canManage || panel.unknown">
            <legend class="sr-only">{{ panel.title }}数值</legend>
            <div class="policy-fields">
              <label
                v-for="field in visibleFields(panel)"
                :key="field.key"
                :for="`${panel.kind}-${field.key}`"
              >
                <span
                  >{{ field.label }} <small>{{ field.unit }}</small></span
                >
                <input
                  :id="`${panel.kind}-${field.key}`"
                  v-model.number="panel.draft[field.key]"
                  type="number"
                  required
                  step="1"
                  :min="field.min"
                  :max="field.max"
                />
                <small v-if="panel.conflict && panel.current[field.key] !== panel.draft[field.key]"
                  >当前保存值：{{ panel.current[field.key] }}</small
                >
              </label>
            </div>
          </fieldset>
          <div class="panel-actions">
            <button
              v-if="canManage"
              type="submit"
              class="primary"
              :disabled="panel.busy || !panel.etag || panel.unknown"
            >
              {{ panel.busy ? '正在处理…' : '保存设置' }}
            </button>
            <button type="button" :disabled="panel.busy" @click="load(panel)">
              {{ panel.unknown ? '核对保存结果' : '读取当前设置' }}
            </button>
            <span v-if="!canManage">当前账号可查看设置，修改需管理权限。</span>
          </div>
        </form>
      </article>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, reactive } from 'vue'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import ConcurrencySettings from './ConcurrencySettings.vue'
type Field = { key: string; label: string; unit: string; min: number; max: number }
type Panel = {
  kind: 'runtime' | 'waiting'
  title: string
  description: string
  fields: Field[]
  draft: Record<string, number>
  current: Record<string, number>
  conflict: boolean
  etag: string | null
  revision: number | null
  busy: boolean
  unknown: boolean
  sent: Record<string, number> | null
  message: string
  error: string
}
const session = useSession()
const canRead = computed(() => session.me?.platformActions.includes('runtime.read'))
const canManage = computed(() => session.me?.platformActions.includes('runtime.manage'))
const field = (key: string, label: string, unit: string, min: number, max: number): Field => ({
  key,
  label,
  unit,
  min,
  max,
})
const runtimeFields = [
  field('stepLeaseSeconds', '执行资格期限', '秒', 10, 3600),
  field('heartbeatSeconds', '执行心跳间隔', '秒', 1, 600),
  field('scanIntervalMs', '任务扫描间隔', '毫秒', 100, 60000),
  field('scanBatchSize', '每批扫描数量', '项', 1, 1000),
  field('scanTimeBudgetMs', '每轮投递时间预算', '毫秒', 50, 10000),
  field('dispatchLeaseSeconds', '投递认领期限', '秒', 5, 3600),
  field('dispatchRetryBaseMs', '投递重试起始间隔', '毫秒', 100, 60000),
  field('dispatchRetryMaxMs', '投递重试最长间隔', '毫秒', 100, 3600000),
  field('dispatchRecheckSeconds', '投递结果核对间隔', '秒', 1, 3600),
  field('admissionWakeMs', '并发不足时核对间隔', '毫秒', 100, 60000),
  field('configurationVerifySeconds', '队列设置核对间隔', '秒', 1, 600),
  field('scheduleScanSeconds', '定时任务扫描间隔', '秒', 1, 60),
  field('misfireGraceSeconds', '漏跑判定宽限', '秒', 1, 3600),
  field('occurrenceExpandLimit', '每轮触发诊断数量', '项', 1, 1000),
  field('scheduleCandidatesPerBatch', '每轮日历计算数量', '项', 1, 10000),
]
// 管理页只开放已接入运行时的参数，其余契约值随读取保存，避免让用户调整尚未生效的能力。
const runtimeVisibleKeys = new Set([
  'stepLeaseSeconds',
  'heartbeatSeconds',
  'scanIntervalMs',
  'scanBatchSize',
  'scanTimeBudgetMs',
  'dispatchLeaseSeconds',
  'dispatchRetryMaxMs',
  'dispatchRecheckSeconds',
  'admissionWakeMs',
  'dispatchRetryBaseMs',
  'scheduleScanSeconds',
  'misfireGraceSeconds',
  'occurrenceExpandLimit',
  'scheduleCandidatesPerBatch',
])
const visibleFields = (panel: Panel) =>
  panel.kind === 'waiting'
    ? panel.fields
    : panel.fields.filter((field) => runtimeVisibleKeys.has(field.key))
const makePanel = (
  kind: Panel['kind'],
  title: string,
  description: string,
  fields: Field[]
): Panel => ({
  kind,
  title,
  description,
  fields,
  draft: {},
  current: {},
  conflict: false,
  etag: null,
  revision: null,
  busy: false,
  unknown: false,
  sent: null,
  message: '',
  error: '',
})
const panels = reactive([
  makePanel('waiting', '人工等待期限', '仅影响新建任务。已有任务继续使用创建时的等待期限。', [
    field('warnAfterSeconds', '等待告警时间', '秒', 1, 2592000),
    field('expiresAfterSeconds', '等待截止时间', '秒', 1, 2592000),
  ]),
  makePanel(
    'runtime',
    '执行与扫描',
    '新执行资格和新轮扫描读取当前设置；在途执行资格保留原期限。',
    runtimeFields
  ),
])
const schema = (panel: Panel) => (panel.kind === 'runtime' ? 'TaskRuntimePolicy' : 'TaskWaitPolicy')
const values = (panel: Panel, data: Record<string, number>) =>
  Object.fromEntries(panel.fields.map(({ key }) => [key, data[key]!]))
async function load(panel: Panel) {
  panel.busy = true
  panel.error = ''
  try {
    const result = await api.request<Record<string, number>>(`/task-policies/${panel.kind}`, {
      schema: schema(panel),
    })
    const current = values(panel, result.data)
    const confirmed =
      panel.unknown &&
      panel.sent &&
      panel.fields.every(({ key }) => current[key] === panel.sent![key])
    panel.etag = result.etag
    panel.current = current
    panel.revision = result.data.revision!
    if ((panel.unknown && !confirmed) || panel.conflict) {
      panel.conflict = true
      panel.message = '已读取当前设置，草稿已保留。请比较当前保存值后再保存。'
    } else {
      panel.draft = current
      panel.message = confirmed ? '已核对：当前设置与发送内容一致。' : ''
    }
    panel.unknown = false
    panel.sent = null
  } catch (failure) {
    panel.error = failure instanceof Error ? failure.message : '设置读取失败'
  } finally {
    panel.busy = false
  }
}
async function save(panel: Panel) {
  if (!canManage.value || panel.busy || !panel.etag || panel.unknown) return
  panel.error = ''
  panel.message = ''
  const draft = values(panel, panel.draft)
  if (
    panel.kind === 'waiting'
      ? draft.expiresAfterSeconds! < draft.warnAfterSeconds!
      : 3 * draft.heartbeatSeconds! > draft.stepLeaseSeconds! ||
        draft.dispatchRetryMaxMs! < draft.dispatchRetryBaseMs!
  ) {
    panel.error =
      panel.kind === 'waiting'
        ? '等待截止不能早于告警时间。'
        : '执行期限须至少容纳三次心跳，重试最长间隔不得小于起始间隔。'
    return
  }
  panel.busy = true
  panel.sent = draft
  try {
    const result = await api.request<Record<string, number>>(`/task-policies/${panel.kind}`, {
      method: 'PATCH',
      body: draft,
      etag: panel.etag,
      schema: schema(panel),
    })
    panel.etag = result.etag
    panel.revision = result.data.revision!
    panel.draft = values(panel, result.data)
    panel.sent = null
    panel.conflict = false
    panel.message = '设置已保存。'
  } catch (failure) {
    if (failure instanceof ApiError && failure.status < 500) {
      panel.error =
        failure.status === 412
          ? '设置已被更新。草稿已保留，请读取当前设置后比较。'
          : failure.message
      if (failure.status === 412 || failure.status === 403) panel.etag = null
      if (failure.status === 412) panel.conflict = true
    } else {
      // 写入可能已提交但响应丢失，先查持久值，不使用旧ETag盲目重发。
      panel.unknown = true
      panel.error = '尚未确认保存结果。请核对当前设置，草稿已保留。'
    }
  } finally {
    panel.busy = false
  }
}
onMounted(async () => {
  if (canRead.value) await Promise.all(panels.map(load))
})
</script>
<style scoped>
.runtime-settings {
  max-width: 1320px;
  margin: auto;
  padding: 0 32px 40px;
}
.settings-heading {
  margin-bottom: 24px;
}
.settings-heading h1 {
  margin: 8px 0;
  font-size: 26px;
}
.settings-heading p,
.panel-heading p {
  color: #586881;
  font-size: 13px;
  line-height: 1.8;
}
.policy-panel {
  background: white;
  border: 1px solid #e2e7f0;
  border-radius: 8px;
  padding: 24px;
  margin-bottom: 20px;
}
.panel-heading {
  display: flex;
  justify-content: space-between;
  gap: 16px;
}
.panel-heading h2 {
  font-size: 18px;
  margin: 0;
}
.revision {
  white-space: nowrap;
  font-size: 12px;
  color: #586881;
}
fieldset {
  border: 0;
  margin: 16px 0 0;
  padding: 0;
  min-width: 0;
}
.policy-fields {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
}
label {
  display: grid;
  gap: 8px;
  font-size: 13px;
}
label small {
  color: #586881;
  margin-left: 4px;
}
input {
  width: 100%;
  min-width: 0;
  border: 1px solid #b5c2d7;
  border-radius: 5px;
  padding: 10px;
  color: #172949;
}
.panel-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  margin-top: 24px;
}
.panel-actions span {
  color: #586881;
  font-size: 13px;
}
button {
  border: 1px solid #b5c2d7;
  border-radius: 5px;
  padding: 10px 16px;
  background: white;
  color: #172949;
  cursor: pointer;
}
button.primary {
  background: #3157d5;
  color: white;
  border-color: #3157d5;
}
button:disabled {
  opacity: 0.6;
  cursor: default;
}
button:focus-visible,
input:focus-visible {
  outline: 3px solid #8da4f0;
  outline-offset: 3px;
}
.notice,
.failure {
  padding: 12px;
  border-radius: 5px;
  font-size: 13px;
  line-height: 1.8;
}
.notice {
  background: #edf5ff;
  color: #244e8c;
}
.failure {
  background: #fff1ef;
  color: #9b2c26;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
@media (max-width: 700px) {
  .runtime-settings {
    padding: 0 18px 24px;
  }
  .policy-panel {
    padding: 18px;
  }
  .policy-fields {
    grid-template-columns: 1fr;
    gap: 16px;
  }
}
</style>
