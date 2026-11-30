<template>
  <SurfaceCard as="article" aria-labelledby="concurrency-heading">
    <PanelHeading
      id="concurrency-heading"
      title="平台队列与并发"
      description="调整立即约束新的任务执行。调低限额会等待当前任务释放占用，已运行任务继续执行。"
    >
      <ElButton :disabled="loading || rows.some((row) => row.busy)" @click="load()"
        >刷新占用</ElButton
      >
    </PanelHeading>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <p v-if="loading" role="status">正在读取并发配置…</p>
    <p v-else-if="!rows.length && !error" role="status">当前没有可用的任务并发配置。</p>
    <p v-if="error && rows.length" class="muted" role="status">
      当前为上次读取的配置与占用，请刷新后核对。
    </p>
    <ResourceTable
      v-if="rows.length"
      :data="rows"
      class="config-table"
      :selected="(row) => row.config.id === shownId"
    >
      <ConfigColumn label="作用域" min-width="220"
        ><template #default="{ row }">{{ name(row.config) }}</template></ConfigColumn
      >
      <ConfigColumn label="保存上限" min-width="130"
        ><template #default="{ row }">{{ row.config.value.maxConcurrency }}</template></ConfigColumn
      >
      <ConfigColumn label="当前占用" min-width="130"
        ><template #default="{ row }">{{ row.config.occupancy }}</template></ConfigColumn
      >
      <ConfigColumn label="配置版本" min-width="130"
        ><template #default="{ row }">v{{ row.config.revision }}</template></ConfigColumn
      >
      <ConfigColumn label="操作" min-width="160"
        ><template #default="{ row }"
          ><ElButton @click="selectRow(row.config.id)">查看与调整</ElButton></template
        ></ConfigColumn
      >
    </ResourceTable>
    <p class="muted">
      此处显示已保存的执行限额与有效执行占用。队列取件状态另需队列读取权限，与并发配置分别核对。
    </p>
    <section
      v-for="row in rows"
      v-show="row.config.id === shownId"
      :key="row.config.id"
      class="concurrency-row"
      :aria-label="name(row.config)"
    >
      <h3 :id="`concurrency-${row.config.id}`" tabindex="-1">{{ name(row.config) }}</h3>
      <p class="muted">
        当前占用 {{ row.config.occupancy }} · 保存上限 {{ row.config.value.maxConcurrency }} · 版本
        {{ row.config.revision }}
      </p>
      <form class="concurrency-form" @submit.prevent="save(row)">
        <label
          >最大并发<input
            v-model.number="row.draft"
            type="number"
            min="1"
            max="100000"
            step="1"
            required
            :disabled="!canManage || row.busy || row.unknown"
        /></label>
        <label v-if="canManage"
          >修改原因<input
            v-model="row.reason"
            required
            maxlength="2000"
            :disabled="row.busy || row.unknown"
        /></label>
        <div class="row-actions">
          <ElButton
            v-if="canManage"
            type="primary"
            native-type="submit"
            :disabled="row.busy || row.unknown || row.stale"
            :title="
              row.unknown
                ? '上次保存的结果还没有核对，请先点“核对保存结果”'
                : row.stale
                  ? '保存的配置已变化，请先读取当前值'
                  : undefined
            "
            >保存并发</ElButton
          ><ElButton :disabled="row.busy" @click="read(row)">
            {{ row.unknown ? '核对保存结果' : '读取当前值' }}
          </ElButton>
        </div>
      </form>
      <p v-if="row.message" role="status" class="design-notice">{{ row.message }}</p>
      <p v-if="row.error" role="alert" class="error">{{ row.error }}</p>
    </section>
    <LoadMoreButton v-if="cursor" :disabled="loading" @click="load(true)"
      >加载更多配置</LoadMoreButton
    >
  </SurfaceCard>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type { ConfigList, RuntimeConfig, RuntimeSetting } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api, ApiError, isOutcomeUnknown, isAccessDenied } from '../shared/api'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { usePlatformAccess } from './access'
import PanelHeading from './PanelHeading.vue'

type Row = {
  config: RuntimeConfig
  draft: number
  reason: string
  busy: boolean
  unknown: boolean
  stale: boolean
  sent: number | null
  message: string
  error: string
}
const session = useSession()
const access = usePlatformAccess()
const ownerId = session.me?.user.id
let active = true,
  epoch = 0
const canRead = computed(() => session.me?.user.id === ownerId && access.runtimeRead.value)
const canManage = access.runtimeManage
const valid = (generation = epoch) => active && canRead.value && generation === epoch
const selectedConfig = ref<string | null>(null)
const rows = ref<Row[]>([]),
  cursor = ref<string | null>(null),
  loading = ref(false),
  error = ref('')
/** 正在查看的配置；没有选过时是第一项。 */
const shownId = computed(() => selectedConfig.value ?? rows.value[0]?.config.id)
const name = (config: RuntimeConfig) =>
  config.scope === 'platform' ? '平台任务' : `队列 · ${config.resourceKey}`
async function selectRow(id: string) {
  selectedConfig.value = id
  await nextTick()
  document.getElementById(`concurrency-${id}`)?.focus()
}
function clearRows() {
  epoch++
  rows.value = []
  cursor.value = null
  selectedConfig.value = null
}
watch(
  canRead,
  (allowed) => {
    if (!allowed) {
      clearRows()
      error.value = ''
    }
  },
  { flush: 'sync' }
)
const revoked = (failure: unknown) => isAccessDenied(failure)
async function load(more = false) {
  if (loading.value || !valid() || rows.value.some((row) => row.busy)) return
  const generation = epoch
  loading.value = true
  error.value = ''
  try {
    const result = await api.request<ConfigList>(
      `/runtime-configs${more && cursor.value ? `?cursor=${encodeURIComponent(cursor.value)}` : ''}`,
      { schema: 'ConfigList' }
    )
    if (!valid(generation)) return
    const existing = new Map(rows.value.map((row) => [row.config.id, row]))
    const loaded = result.data.items.map((config) => {
      const row = existing.get(config.id)
      // 占用刷新不能覆盖未保存草稿或解除未知状态；解除必须显式读取该项的持久值。
      if (row) {
        const preserveDraft =
          row.busy || row.unknown || row.stale || row.draft !== row.config.value.maxConcurrency
        if (config.revision !== row.config.revision && preserveDraft) {
          row.stale = true
          row.message = '保存配置已变化，草稿已保留，请读取当前值后比较。'
        }
        // 未编辑的输入随保存值一起更新，不能把旧上限与刷新后的新修订拼接提交。
        if (!preserveDraft) row.draft = config.value.maxConcurrency
        row.config = config
        return row
      }
      return {
        config,
        draft: config.value.maxConcurrency,
        reason: '',
        busy: false,
        unknown: false,
        stale: false,
        sent: null,
        message: '',
        error: '',
      }
    })
    rows.value = more
      ? [...rows.value, ...loaded.filter((row) => !existing.has(row.config.id))]
      : [
          ...loaded,
          ...rows.value.filter(
            (row) =>
              !result.data.items.some((item) => item.id === row.config.id) &&
              (row.unknown || row.draft !== row.config.value.maxConcurrency)
          ),
        ]
    cursor.value = result.data.nextCursor
    if (!rows.value.some((row) => row.config.id === selectedConfig.value))
      selectedConfig.value = rows.value[0]?.config.id ?? null
  } catch (failure) {
    if (!valid(generation)) return
    if (revoked(failure)) clearRows()
    error.value = failure instanceof Error ? failure.message : '并发配置读取失败'
  } finally {
    loading.value = false
  }
}
async function read(row: Row) {
  if (!valid() || row.busy || loading.value) return
  const generation = epoch
  row.busy = true
  row.error = ''
  try {
    const result = await api.request<RuntimeSetting>(`/runtime-configs/${row.config.id}`, {
      schema: 'RuntimeSetting',
    })
    if (!valid(generation)) return
    if (result.data.id !== row.config.id) throw new Error('并发回执与所选配置不一致。')
    row.config = { ...row.config, ...result.data }
    row.message =
      row.unknown && row.sent === result.data.value.maxConcurrency
        ? '已核对：当前并发与发送值一致。'
        : `当前保存上限为 ${result.data.value.maxConcurrency}。草稿已保留，请比较后保存。`
    row.unknown = false
    row.stale = false
    row.sent = null
  } catch (failure) {
    if (!valid(generation)) return
    if (revoked(failure)) clearRows()
    row.error = failure instanceof Error ? failure.message : '当前值读取失败'
  } finally {
    row.busy = false
  }
}
async function save(row: Row) {
  if (!valid() || !canManage.value || row.busy || row.unknown || row.stale || loading.value) return
  const generation = epoch
  row.busy = true
  row.error = ''
  row.message = ''
  const expected = row.config.revision
  const sent = row.draft
  // 修改发出之前的失败都不算“结果未知”：此时服务器上什么都没有变。
  let submitted = false
  try {
    // 列表用于展示，保存必须读取单项的保存版本；若其已变化，保留草稿让用户比较。
    const current = await api.request<RuntimeSetting>(`/runtime-configs/${row.config.id}`, {
      schema: 'RuntimeSetting',
    })
    if (!valid(generation) || !canManage.value) return
    if (current.data.id !== row.config.id) throw new Error('并发回执与所选配置不一致。')
    if (current.data.revision !== expected) {
      row.config = { ...row.config, ...current.data }
      row.stale = true
      row.error = '配置已更新。草稿已保留，请读取当前值后比较。'
      return
    }
    if (!current.etag) {
      row.error = '当前配置缺少保存版本凭据，请读取当前值后重试。'
      return
    }
    row.sent = sent
    submitted = true
    const result = await api.request<RuntimeSetting>(`/runtime-configs/${row.config.id}`, {
      method: 'PATCH',
      etag: current.etag,
      schema: 'RuntimeSetting',
      body: { value: { maxConcurrency: sent }, reason: row.reason },
    })
    if (!valid(generation) || !canManage.value) return
    row.config = { ...row.config, ...result.data }
    row.draft = result.data.value.maxConcurrency
    row.sent = null
    row.message = '并发已保存，新任务执行使用当前上限。'
  } catch (failure) {
    if (!valid(generation)) return
    if (revoked(failure)) {
      clearRows()
      error.value = failure instanceof Error ? failure.message : '并发配置已不可用'
    } else if (!submitted) {
      row.error = `保存前没有读到当前配置，修改还没有提交：${
        failure instanceof Error ? failure.message : '请稍后重试'
      }`
    } else if (isOutcomeUnknown(failure)) {
      row.unknown = true
      row.error = '尚未确认保存结果，请先核对当前并发。'
    } else {
      row.stale = failure instanceof ApiError && failure.status === 412
      row.error = row.stale
        ? '配置已更新。草稿已保留，请读取当前值后比较。'
        : failure instanceof Error
          ? failure.message
          : '并发保存失败'
    }
  } finally {
    row.busy = false
  }
}
onMounted(() => load())
onBeforeUnmount(() => {
  active = false
  epoch++
})
// 列组件独立于表格推导类型，显式绑定行类型才能保留单元格的严格检查。
const ConfigColumn = ElTableColumn<Row>
</script>
<style scoped>
.config-table {
  margin: 18px 0;
}
.concurrency-row {
  margin-top: 20px;
  padding-top: 20px;
  border-top: 1px solid var(--ui-border);
}
.concurrency-form {
  display: flex;
  align-items: end;
  flex-wrap: wrap;
  gap: 14px;
}
.concurrency-form label {
  display: grid;
  flex: 0 1 320px;
  gap: 7px;
}
.concurrency-row .design-notice,
.concurrency-row .error {
  margin-top: 14px;
}
</style>
