<template>
  <article class="concurrency-panel design-card" aria-labelledby="concurrency-heading">
    <header>
      <div>
        <h2 id="concurrency-heading">平台队列与并发</h2>
        <p>调整立即约束新的任务执行。调低限额会等待当前任务释放占用，已运行任务继续执行。</p>
      </div>
      <button :disabled="loading" @click="load()">刷新占用</button>
    </header>
    <p v-if="error" role="alert" class="failure">{{ error }}</p>
    <p v-if="loading" role="status">正在读取并发配置…</p>
    <p v-else-if="!rows.length">当前没有可用的任务并发配置。</p>
    <table v-if="rows.length" class="design-table config-table">
      <thead>
        <tr>
          <th>作用域</th>
          <th>保存上限</th>
          <th>当前占用</th>
          <th>配置版本</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.config.id"
          :data-selected="(selectedConfig ?? rows[0]?.config.id) === row.config.id"
        >
          <td>{{ name(row.config) }}</td>
          <td>{{ row.config.value.maxConcurrency }}</td>
          <td>{{ row.config.occupancy }}</td>
          <td>v{{ row.config.revision }}</td>
          <td><button @click="selectedConfig = row.config.id">编辑配置</button></td>
        </tr>
      </tbody>
    </table>
    <p class="muted">
      此处显示已保存的执行限额与有效执行占用。队列取件状态另需队列读取权限，与并发配置分别核对。
    </p>
    <section
      v-for="row in rows"
      :key="row.config.id"
      v-show="row.config.id === (selectedConfig ?? rows[0]?.config.id)"
      class="concurrency-row"
      :aria-label="name(row.config)"
    >
      <div>
        <h3>{{ name(row.config) }}</h3>
        <p>
          当前占用 {{ row.config.occupancy }} · 保存上限 {{ row.config.value.maxConcurrency }} ·
          版本 {{ row.config.revision }}
        </p>
      </div>
      <form @submit.prevent="save(row)">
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
          <button v-if="canManage" class="primary" :disabled="row.busy || row.unknown || row.stale">
            保存并发</button
          ><button type="button" :disabled="row.busy" @click="read(row)">
            {{ row.unknown ? '核对保存结果' : '读取当前值' }}
          </button>
        </div>
      </form>
      <p v-if="row.message" role="status" class="notice">{{ row.message }}</p>
      <p v-if="row.error" role="alert" class="failure">{{ row.error }}</p>
    </section>
    <button v-if="cursor" :disabled="loading" @click="load(true)">加载更多配置</button>
  </article>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { ConfigList, RuntimeConfig, RuntimeSetting } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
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
const canManage = computed(() => session.me?.platformActions.includes('runtime.manage'))
const selectedConfig = ref<string | null>(null)
const rows = ref<Row[]>([]),
  cursor = ref<string | null>(null),
  loading = ref(false),
  error = ref('')
const name = (config: RuntimeConfig) =>
  config.scope === 'platform' ? '平台任务' : `队列 · ${config.resourceKey}`
async function load(more = false) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const result = await api.request<ConfigList>(
      `/runtime-configs${more && cursor.value ? `?cursor=${encodeURIComponent(cursor.value)}` : ''}`,
      { schema: 'ConfigList' }
    )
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
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '并发配置读取失败'
  } finally {
    loading.value = false
  }
}
async function read(row: Row) {
  row.busy = true
  row.error = ''
  try {
    const result = await api.request<RuntimeSetting>(`/runtime-configs/${row.config.id}`, {
      schema: 'RuntimeSetting',
    })
    row.config = { ...row.config, ...result.data }
    row.message =
      row.unknown && row.sent === result.data.value.maxConcurrency
        ? '已核对：当前并发与发送值一致。'
        : `当前保存上限为 ${result.data.value.maxConcurrency}。草稿已保留，请比较后保存。`
    row.unknown = false
    row.stale = false
    row.sent = null
  } catch (failure) {
    row.error = failure instanceof Error ? failure.message : '当前值读取失败'
  } finally {
    row.busy = false
  }
}
async function save(row: Row) {
  if (!canManage.value || row.busy || row.unknown || row.stale) return
  row.busy = true
  row.error = ''
  row.message = ''
  const expected = row.config.revision
  const sent = row.draft
  row.sent = sent
  try {
    // 列表用于展示，保存必须读取单项ETag；若其已变化，保留草稿让用户比较。
    const current = await api.request<RuntimeSetting>(`/runtime-configs/${row.config.id}`, {
      schema: 'RuntimeSetting',
    })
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
    const result = await api.request<RuntimeSetting>(`/runtime-configs/${row.config.id}`, {
      method: 'PATCH',
      etag: current.etag,
      schema: 'RuntimeSetting',
      body: { value: { maxConcurrency: sent }, reason: row.reason },
    })
    row.config = { ...row.config, ...result.data }
    row.draft = result.data.value.maxConcurrency
    row.sent = null
    row.message = '并发已保存，新任务执行使用当前上限。'
  } catch (failure) {
    if (failure instanceof ApiError && failure.status < 500) {
      row.error =
        failure.status === 412 ? '配置已更新。草稿已保留，请读取当前值后比较。' : failure.message
      row.stale = failure.status === 412 || failure.status === 403
    } else {
      row.unknown = true
      row.error = '尚未确认保存结果，请先核对当前并发。'
    }
  } finally {
    row.busy = false
  }
}
onMounted(() => load())
</script>
<style scoped>
header {
  display: flex;
  justify-content: space-between;
  align-items: start;
  gap: 20px;
}
p {
  color: #52647d;
  font-size: 15px;
  line-height: 1.7;
}
.config-table {
  margin: 18px 0;
}
.concurrency-row {
  padding-top: 20px;
  margin-top: 20px;
  border-top: 1px solid #e1e7ef;
}
form {
  display: flex;
  align-items: end;
  gap: 14px;
}
label {
  display: grid;
  gap: 7px;
  flex: 1;
}
.row-actions {
  display: flex;
  gap: 8px;
}
.notice,
.failure {
  padding: 12px 16px;
  border-radius: 8px;
  margin-top: 14px;
  font-size: 15px;
  background: #eef4ff;
}
.failure {
  color: #9b2c26;
  background: #fff1ef;
}
</style>
