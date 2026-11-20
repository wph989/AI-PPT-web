<template>
  <SurfaceCard
    as="article"
    class="design-card queue-overview"
    aria-labelledby="queue-overview-heading"
  >
    <header>
      <div>
        <h2 id="queue-overview-heading" tabindex="-1">队列运行概览</h2>
        <p>查看取件状态与消息计数。业务任务的进度、暂停和取消请在任务中心操作。</p>
      </div>
      <ElButton :disabled="loading" @click="load()" native-type="button">刷新队列状态</ElButton>
    </header>
    <p v-if="loading" role="status">正在读取队列状态…</p>
    <p v-if="error" class="failure" role="alert">{{ error }}</p>
    <p v-if="!loading && !error && !items.length" role="status">当前没有登记的执行队列。</p>
    <template v-if="items.length">
      <p class="muted" role="status">
        {{ error ? '以下为上次读取结果，当前状态尚未确认。' : '已读取队列状态。' }}
        读取时间：{{ new Date(snapshotAt).toLocaleString('zh-CN', { hour12: false }) }}
      </p>
      <dl class="queue-counts" aria-label="已加载队列统计">
        <div>
          <dt>已加载队列</dt>
          <dd>{{ items.length }}</dd>
        </div>
        <div>
          <dt>等待消息</dt>
          <dd>{{ items.reduce((sum, item) => sum + item.waitingJobs, 0) }}</dd>
        </div>
        <div>
          <dt>活跃消息</dt>
          <dd>{{ items.reduce((sum, item) => sum + item.activeJobs, 0) }}</dd>
        </div>
        <div>
          <dt>运行任务</dt>
          <dd>{{ items.reduce((sum, item) => sum + item.runningTasks, 0) }}</dd>
        </div>
      </dl>
      <ResourceTable class="design-table" :data="items"
        ><UiTableColumn0 min-width="200"
          ><template #header>队列</template
          ><template #default="{ row: item }">
            <strong>{{ item.id }}</strong>
          </template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>取件状态</template
          ><template #default="{ row: item }">{{ states[item.state] }}</template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>等待消息</template
          ><template #default="{ row: item }">{{ item.waitingJobs }}</template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>活跃消息</template
          ><template #default="{ row: item }">{{ item.activeJobs }}</template></UiTableColumn0
        ><UiTableColumn0 min-width="160"
          ><template #header>运行任务</template
          ><template #default="{ row: item }">{{ item.runningTasks }}</template></UiTableColumn0
        ><UiTableColumn0 min-width="240"
          ><template #header>最老等待</template
          ><template #default="{ row: item }"
            >{{ item.oldestWaitingSeconds }} 秒</template
          ></UiTableColumn0
        ><template #empty><span class="table-empty-placeholder" /></template
      ></ResourceTable>
      <p class="muted">
        消息是任务执行的唤醒通知，可能重复；消息数与业务任务数分别统计。无取件连接时显示待恢复，不推断任务已停止。
      </p>
      <p class="design-notice">暂停、恢复或取消任务请使用任务详情。</p>
      <LoadMoreButton v-if="cursor" :disabled="loading" @click="load(true)" native-type="button"
        >读取更多队列</LoadMoreButton
      >
    </template>
  </SurfaceCard>
</template>
<script setup lang="ts">
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import { ElTableColumn, ElButton } from 'element-plus'

import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Queue, QueueList } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
const session = useSession(),
  ownerId = session.me?.user.id
let active = true,
  epoch = 0
const allowed = () =>
  active && session.me?.user.id === ownerId && !!session.me?.platformActions.includes('queue.read')
watch(
  () => [session.me?.user.id, session.me?.platformActions.join(',')],
  () => {
    if (!allowed()) {
      epoch++
      items.value = []
      cursor.value = null
      snapshotAt.value = ''
      error.value = ''
    }
  },
  { flush: 'sync' }
)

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
  if (loading.value || !allowed()) return
  const request = ++epoch
  loading.value = true
  error.value = ''
  try {
    const page = (
      await api.request<QueueList>(
        `/queues${more && cursor.value ? `?cursor=${encodeURIComponent(cursor.value)}` : ''}`,
        { schema: 'QueueList' }
      )
    ).data
    if (!allowed() || request !== epoch) return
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
    if (!allowed() || request !== epoch) return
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
onBeforeUnmount(() => {
  active = false
  epoch++
})
const uiTableRows0 = () => items.value
type UiTableRow0 = ReturnType<typeof uiTableRows0>[number]
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const UiTableColumn0 = ElTableColumn<UiTableRow0>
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
.queue-overview td {
  overflow-wrap: anywhere;
}
.queue-counts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin: 20px 0;
}
.queue-counts > div {
  padding: 16px;
  background: #f6f8fc;
  border-radius: 8px;
}
.queue-counts dt {
  color: #52647d;
  font-size: 15px;
}
.queue-counts dd {
  margin: 6px 0 0;
  font-size: 26px;
  font-weight: 600;
}
</style>
