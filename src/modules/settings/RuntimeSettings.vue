<template>
  <section class="runtime-settings" aria-labelledby="runtime-heading">
    <header class="settings-heading">
      <div>
        <h2 id="runtime-heading">任务运行设置</h2>
        <p>配置任务执行与人工等待期限。暂停的等待任务保留剩余时间。</p>
      </div>
    </header>
    <!-- 分区标题使用 tabindex=-1，让原生锚点同时交接焦点，又不增加日常 Tab 停靠。 -->
    <nav class="runtime-navigation" aria-label="运行设置分区" @click="focusSetting">
      <a v-if="canReadStatus" href="#basic-status-heading">基本状态</a>
      <a v-if="canReadQueues" href="#queue-overview-heading">队列状态</a>
      <a v-if="canManageRetention" href="#retention-heading">数据保留期限</a>
      <template v-if="canRead"
        ><a href="#concurrency-heading">并发配置</a
        ><a href="#search-credentials-heading">联网搜索</a
        ><a href="#waiting-heading">人工等待期限</a
        ><a href="#runtime-heading-policy">执行与扫描</a></template
      >
    </nav>
    <BasicStatus v-if="canReadStatus" />
    <QueueOverview v-if="canReadQueues" />
    <RetentionSettings v-if="canManageRetention" />
    <p v-if="!canRead" role="status">当前账号没有读取运行设置的权限。</p>
    <template v-else>
      <ConcurrencySettings />
      <SearchCredentials />
      <article
        v-for="panel in panels"
        :key="panel.kind"
        class="policy-panel"
        :aria-labelledby="
          panel.kind === 'runtime' ? 'runtime-heading-policy' : `${panel.kind}-heading`
        "
      >
        <div class="panel-heading">
          <div>
            <h2
              :id="panel.kind === 'runtime' ? 'runtime-heading-policy' : `${panel.kind}-heading`"
              tabindex="-1"
            >
              {{ panel.title }}
            </h2>
            <p>{{ panel.description }}</p>
          </div>
          <span v-if="panel.revision !== null" class="revision">版本 {{ panel.revision }}</span>
        </div>
        <p v-if="panel.message" role="status" class="notice">{{ panel.message }}</p>
        <p v-if="panel.error" role="alert" class="failure">{{ panel.error }}</p>
        <form @submit.prevent="save(panel)">
          <fieldset :disabled="panel.busy || !panel.etag || !canManage || panel.unknown">
            <legend class="sr-only">{{ panel.title }}数值</legend>
            <section v-for="group in fieldGroups(panel)" :key="group.title" class="policy-group">
              <h3 v-if="panel.kind === 'runtime'">{{ group.title }}</h3>
              <div class="policy-fields">
                <label
                  v-for="field in group.fields"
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
                  <small
                    v-if="panel.conflict && panel.current[field.key] !== panel.draft[field.key]"
                    >当前保存值：{{ panel.current[field.key] }}</small
                  >
                </label>
              </div>
            </section>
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
import { computed, onBeforeUnmount, onMounted, reactive, watch } from 'vue'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import ConcurrencySettings from './ConcurrencySettings.vue'
import QueueOverview from './QueueOverview.vue'
import SearchCredentials from './SearchCredentials.vue'
import RetentionSettings from './RetentionSettings.vue'
import BasicStatus from './BasicStatus.vue'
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
function focusSetting(event: MouseEvent) {
  const link = (event.target as Element).closest('a')
  if (!link?.hash) return
  const target = document.getElementById(link.hash.slice(1))
  if (!target) return
  // 应用使用 hash 保存路由；区内定位只移动视口与焦点，避免锚点覆盖当前页面地址。
  event.preventDefault()
  target.scrollIntoView({ block: 'start' })
  target.focus({ preventScroll: true })
}
const ownerId = session.me?.user.id
let active = true,
  epoch = 0
const canRead = computed(
  () => session.me?.user.id === ownerId && !!session.me?.platformActions.includes('runtime.read')
)
const canReadStatus = computed(() => session.me?.platformActions.includes('platform.status.read'))
const canReadQueues = computed(() => session.me?.platformActions.includes('queue.read'))
const canManage = computed(() => session.me?.platformActions.includes('runtime.manage'))
const canManageRetention = computed(() => session.me?.platformActions.includes('platform.manage'))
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
const runtimeGroups = [
  { title: '执行与心跳', keys: ['stepLeaseSeconds', 'heartbeatSeconds'] },
  { title: '任务扫描', keys: ['scanIntervalMs', 'scanBatchSize', 'scanTimeBudgetMs'] },
  {
    title: '投递与准入',
    keys: [
      'dispatchLeaseSeconds',
      'dispatchRetryBaseMs',
      'dispatchRetryMaxMs',
      'dispatchRecheckSeconds',
      'admissionWakeMs',
    ],
  },
  {
    title: '定时触发',
    keys: [
      'scheduleScanSeconds',
      'misfireGraceSeconds',
      'occurrenceExpandLimit',
      'scheduleCandidatesPerBatch',
    ],
  },
]
// 按实际运行职责分组，避免长表单混淆执行心跳、投递重试与日历计算的不同生效时机。
const fieldGroups = (panel: Panel) =>
  panel.kind === 'waiting'
    ? [{ title: panel.title, fields: visibleFields(panel) }]
    : runtimeGroups.map((group) => ({
        title: group.title,
        fields: visibleFields(panel).filter((field) => group.keys.includes(field.key)),
      }))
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
const valid = (generation = epoch) => active && canRead.value && generation === epoch
function clearPanels() {
  epoch++
  for (const panel of panels) {
    panel.draft = {}
    panel.current = {}
    panel.etag = null
    panel.revision = null
    panel.unknown = false
    panel.sent = null
    panel.conflict = false
    panel.error = ''
    panel.message = ''
  }
}
watch(
  canRead,
  (allowed) => {
    if (!allowed) clearPanels()
  },
  { flush: 'sync' }
)
const dirty = (panel: Panel) =>
  panel.fields.some(({ key }) => panel.draft[key] !== panel.current[key])
const schema = (panel: Panel) => (panel.kind === 'runtime' ? 'TaskRuntimePolicy' : 'TaskWaitPolicy')
const values = (panel: Panel, data: Record<string, number>) =>
  Object.fromEntries(panel.fields.map(({ key }) => [key, data[key]!]))
async function load(panel: Panel) {
  if (!valid() || panel.busy) return
  const generation = epoch,
    preserveDraft = !!panel.etag && dirty(panel)
  panel.busy = true
  panel.error = ''
  try {
    const result = await api.request<Record<string, number>>(`/task-policies/${panel.kind}`, {
      schema: schema(panel),
    })
    if (!valid(generation)) return
    const current = values(panel, result.data)
    const confirmed =
      panel.unknown &&
      panel.sent &&
      panel.fields.every(({ key }) => current[key] === panel.sent![key])
    panel.etag = result.etag
    panel.current = current
    panel.revision = result.data.revision!
    if ((panel.unknown && !confirmed) || panel.conflict || (preserveDraft && !confirmed)) {
      panel.conflict = true
      panel.message = '已读取当前设置，草稿已保留。请比较当前保存值后再保存。'
    } else {
      panel.draft = current
      panel.message = confirmed ? '已核对：当前设置与发送内容一致。' : ''
    }
    panel.unknown = false
    panel.sent = null
  } catch (failure) {
    if (!valid(generation)) return
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) clearPanels()
    panel.error = failure instanceof Error ? failure.message : '设置读取失败'
  } finally {
    panel.busy = false
  }
}
async function save(panel: Panel) {
  if (!valid() || !canManage.value || panel.busy || !panel.etag || panel.unknown) return
  panel.error = ''
  panel.message = ''
  const draft = values(panel, panel.draft)
  const generation = epoch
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
    if (!valid(generation) || !canManage.value) return
    panel.etag = result.etag
    panel.revision = result.data.revision!
    panel.draft = values(panel, result.data)
    panel.current = values(panel, result.data)
    panel.sent = null
    panel.conflict = false
    panel.message = '设置已保存。'
  } catch (failure) {
    if (!valid(generation)) return
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
      clearPanels()
      panel.error = failure.message
    } else if (
      failure instanceof ApiError &&
      failure.status < 500 &&
      ![408, 429].includes(failure.status)
    ) {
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
onBeforeUnmount(() => {
  active = false
  epoch++
})
</script>
<style scoped>
.settings-heading {
  margin-bottom: 20px;
}
.settings-heading p {
  color: #52647d;
  font-size: 15px;
}
.policy-panel {
  padding: 20px;
  border: 1px solid #e1e7ef;
  border-radius: 12px;
  background: white;
  margin-bottom: 16px;
}
.panel-heading {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 16px;
}
.panel-heading p {
  color: #52647d;
  font-size: 15px;
}
.revision {
  display: inline-block;
  background: #eef3ff;
  color: #3157d5;
  padding: 3px 8px;
  border-radius: 5px;
  font-size: 15px;
  white-space: nowrap;
}
.policy-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.policy-group + .policy-group {
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid #e1e7ef;
}
.policy-fields label {
  display: grid;
  gap: 7px;
}
.policy-fields small {
  font-size: 15px;
  color: #52647d;
}
.panel-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 20px;
}
.runtime-navigation {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 20px;
  margin-bottom: 24px;
}
.runtime-navigation a {
  padding: 8px 0;
  color: #3157d5;
  text-underline-offset: 5px;
}
.runtime-navigation a:hover {
  text-decoration: underline;
}
/* 设置页使用就地目录，长表单中仍可快速跳到另一配置区域。 */
@media (min-width: 1440px) {
  .runtime-settings {
    display: grid;
    grid-template-columns: 168px minmax(0, 1fr);
    gap: 0 24px;
    align-items: start;
  }
  .runtime-settings > * {
    grid-column: 2;
    min-width: 0;
  }
  .runtime-settings > .settings-heading {
    grid-column: 1 / -1;
  }
  .runtime-navigation {
    grid-column: 1;
    grid-row: 2 / span 10;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    position: sticky;
    top: 24px;
  }
}
.policy-panel h2 {
  scroll-margin-top: 24px;
}
.panel-actions span {
  color: #52647d;
  font-size: 15px;
}
.notice,
.failure {
  padding: 12px 16px;
  border-radius: 8px;
  font-size: 15px;
  margin: 12px 0;
  background: #eef4ff;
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
</style>
