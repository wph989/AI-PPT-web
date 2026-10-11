<template>
  <article class="design-card queue-overview" aria-labelledby="queue-overview-heading">
    <header>
      <div>
        <h2 id="queue-overview-heading">队列运行概览</h2>
        <p>查看取件状态与消息计数。业务任务的进度、暂停和取消请在任务中心操作。</p>
      </div>
      <button :disabled="loading" @click="load()">刷新队列状态</button>
    </header>
    <p v-if="loading" role="status">正在读取队列状态…</p>
    <p v-if="error" class="failure" role="alert">{{ error }}</p>
    <p v-if="!loading && !error && !items.length" role="status">当前没有登记的执行队列。</p>
    <template v-if="items.length">
      <p class="muted" role="status">
        {{ error ? '以下为上次读取结果，当前状态尚未确认。' : '已读取队列状态。' }}
        读取时间：{{ new Date(snapshotAt).toLocaleString('zh-CN', { hour12: false }) }}
      </p>
      <table class="design-table">
        <thead>
          <tr>
            <th>队列</th>
            <th>取件状态</th>
            <th>等待消息</th>
            <th>活跃消息</th>
            <th>运行任务</th>
            <th>最老等待</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in items" :key="item.id">
            <td>{{ item.id }}</td>
            <td>{{ states[item.state] }}</td>
            <td>{{ item.waitingJobs }}</td>
            <td>{{ item.activeJobs }}</td>
            <td>{{ item.runningTasks }}</td>
            <td>{{ item.oldestWaitingSeconds }} 秒</td>
          </tr>
        </tbody>
      </table>
      <p class="muted">
        消息是任务执行的唤醒通知，可能重复；消息数与业务任务数分别统计。无取件连接时显示待恢复，不推断任务已停止。
      </p>
      <button v-if="cursor" :disabled="loading" @click="load(true)">读取更多队列</button>
    </template>
  </article>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { Queue, QueueList } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'

const items = ref<Queue[]>([]),
  cursor = ref<string | null>(null),
  snapshotAt = ref(''),
  loading = ref(false),
  error = ref('')
const states = {
  running: '正在取件',
  paused: '队列已暂停',
  degraded: '待恢复取件',
  unavailable: '不可用',
}
async function load(more = false) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const page = (
      await api.request<QueueList>(
        `/queues${more && cursor.value ? `?cursor=${encodeURIComponent(cursor.value)}` : ''}`,
        { schema: 'QueueList' }
      )
    ).data
    // 只展示已授权API观测；读取失败保留带时间的旧快照，不伪造零消息或健康状态。
    items.value = more
      ? [
          ...items.value,
          ...page.items.filter((item) => !items.value.some((old) => old.id === item.id)),
        ]
      : page.items
    cursor.value = page.nextCursor
    snapshotAt.value = page.snapshotAt
  } catch (value) {
    // 故障允许保留旧观测，撤权/会话失效则不能继续展示先前的平台数据。
    if (value instanceof ApiError && (value.status === 401 || value.status === 403)) {
      items.value = []
      cursor.value = null
      snapshotAt.value = ''
    }
    error.value = value instanceof Error ? value.message : '队列状态暂时无法读取'
  } finally {
    loading.value = false
  }
}
onMounted(() => void load())
</script>
<style scoped>
.queue-overview {
  padding: 24px;
  margin-bottom: 24px;
}
.queue-overview header {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  align-items: flex-start;
  margin-bottom: 24px;
}
.queue-overview h2 {
  margin-top: 0;
}
.queue-overview header p {
  margin-bottom: 0;
}
.queue-overview .design-table {
  margin: 20px 0;
}
</style>
