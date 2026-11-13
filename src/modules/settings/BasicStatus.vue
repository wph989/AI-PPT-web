<template>
  <article class="design-card basic-status" aria-labelledby="basic-status-heading">
    <header>
      <div>
        <h2 id="basic-status-heading" tabindex="-1">基本运行状态</h2>
        <p>查看当前服务可用性，不包含私有文稿或模型内容。</p>
      </div>
      <ElButton :disabled="busy" @click="load" native-type="button">刷新运行状态</ElButton>
    </header>
    <p v-if="busy" role="status">正在核对各项服务…</p>
    <p v-if="error" class="failure" role="alert">{{ error }}</p>
    <template v-if="status">
      <p class="muted" role="status">
        {{ error ? '以下为上次结果，当前状态尚未确认。' : '已核对服务状态。' }} 读取时间：{{
          observedAt
        }}
      </p>
      <table class="design-table">
        <thead>
          <tr>
            <th>服务</th>
            <th>状态</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(label, key) in labels" :key="key">
            <th scope="row">{{ label }}</th>
            <td>{{ states[status[key]] }}</td>
          </tr>
        </tbody>
      </table>
    </template>
  </article>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'

import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { BasicStatus } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
const session = useSession(),
  owner = session.me!.user.id
const status = ref<BasicStatus | null>(null),
  busy = ref(false),
  error = ref(''),
  observedAt = ref('')
const labels = {
  api: 'API',
  worker: 'Worker',
  database: '数据库',
  queue: '队列',
  minio: '对象存储',
}
const states = { healthy: '可用', degraded: '部分异常', unavailable: '不可用' }
let active = true
const allowed = () =>
  active &&
  session.me?.user.id === owner &&
  session.me.platformActions.includes('platform.status.read')
watch(
  () => session.me,
  () => {
    if (!allowed()) {
      status.value = null
      observedAt.value = ''
    }
  },
  { deep: true }
)
async function load() {
  if (busy.value || !allowed()) return
  busy.value = true
  error.value = ''
  try {
    const { data } = await api.request<BasicStatus>('/runtime/status', { schema: 'BasicStatus' })
    if (!allowed()) return
    status.value = data
    observedAt.value = new Date().toLocaleString('zh-CN', { hour12: false })
  } catch (failure) {
    if (!allowed()) return
    if (failure instanceof ApiError && [401, 403].includes(failure.status)) status.value = null
    error.value = failure instanceof Error ? failure.message : '运行状态读取失败。'
  } finally {
    if (active) busy.value = false
  }
}
onMounted(load)
onBeforeUnmount(() => {
  active = false
})
</script>
<style scoped>
.basic-status {
  padding: 24px;
  margin-bottom: 24px;
}
header {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  align-items: flex-start;
}
h2 {
  margin-top: 0;
}
.design-table {
  margin-top: 20px;
}
</style>
