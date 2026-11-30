<template>
  <SurfaceCard as="article" aria-labelledby="queue-overview-heading">
    <PanelHeading
      id="queue-overview-heading"
      title="队列运行概览"
      description="查看取件状态与消息计数。业务任务的进度、暂停和取消请在任务中心操作。"
    >
      <ElButton :disabled="busy" @click="reload()">刷新队列状态</ElButton>
    </PanelHeading>
    <p v-if="busy" role="status">正在读取队列状态…</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="!busy && !error && !items.length" role="status">当前没有登记的执行队列。</p>
    <template v-if="items.length">
      <p class="muted" role="status">
        {{ error ? '以下为上次读取结果，当前状态尚未确认。' : '已读取队列状态。' }}
        读取时间：{{ formatDateTime(snapshotAt) }}
      </p>
      <dl class="queue-counts" aria-label="已加载队列统计">
        <div v-for="count in counts" :key="count.label">
          <dt>{{ count.label }}</dt>
          <dd>{{ count.value }}</dd>
        </div>
      </dl>
      <ResourceTable class="queue-table" :data="items">
        <QueueColumn label="队列" min-width="200"
          ><template #default="{ row }"
            ><strong>{{ row.id }}</strong></template
          ></QueueColumn
        >
        <QueueColumn label="取件状态" min-width="160"
          ><template #default="{ row }">{{ states[row.state] }}</template></QueueColumn
        >
        <QueueColumn prop="waitingJobs" label="等待消息" min-width="160" />
        <QueueColumn prop="activeJobs" label="活跃消息" min-width="160" />
        <QueueColumn prop="runningTasks" label="运行任务" min-width="160" />
        <QueueColumn label="最老等待" min-width="240"
          ><template #default="{ row }">{{ row.oldestWaitingSeconds }} 秒</template></QueueColumn
        >
      </ResourceTable>
      <p class="muted">
        消息是任务执行的唤醒通知，可能重复；消息数与业务任务数分别统计。无取件连接时显示待恢复，不推断任务已停止。
      </p>
      <p class="design-notice">暂停、恢复或取消任务请使用任务详情。</p>
      <LoadMoreButton v-if="nextCursor" :disabled="busy" @click="more()"
        >读取更多队列</LoadMoreButton
      >
    </template>
  </SurfaceCard>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type { Queue, QueueList } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import { formatDateTime } from '../shared/format'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { usePlatformAccess } from './access'
import PanelHeading from './PanelHeading.vue'

const session = useSession(),
  ownerId = session.me?.user.id
const access = usePlatformAccess()
let active = true
const allowed = () => active && session.me?.user.id === ownerId && access.queueRead.value
const snapshotAt = ref('')
// 只展示已授权接口的观测值。读取失败保留带时间的上次结果，不伪造零消息或健康状态；
// 权限被收回或会话失效时则不能继续展示先前的平台数据。
const { items, busy, error, nextCursor, reload, more, clear } = useAppendList<Queue>({
  canRead: allowed,
  async read(cursor) {
    const page = (
      await api.request<QueueList>(
        `/queues${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
        { schema: 'QueueList' }
      )
    ).data
    snapshotAt.value = page.snapshotAt
    return page
  },
  key: (queue) => queue.id,
  failureText: '队列状态暂时无法读取',
  onFailure(failure) {
    if (failure instanceof ApiError && [401, 403].includes(failure.status)) {
      items.value = []
      nextCursor.value = null
      snapshotAt.value = ''
    }
  },
})
const states = {
  running: '正在取件',
  paused: '队列已暂停',
  degraded: '待恢复取件',
  unavailable: '不可用',
}
const total = (pick: (queue: Queue) => number) =>
  items.value.reduce((sum, queue) => sum + pick(queue), 0)
const counts = computed(() => [
  { label: '已加载队列', value: items.value.length },
  { label: '等待消息', value: total((queue) => queue.waitingJobs) },
  { label: '活跃消息', value: total((queue) => queue.activeJobs) },
  { label: '运行任务', value: total((queue) => queue.runningTasks) },
])
watch(
  [() => session.me?.user.id, access.queueRead],
  () => {
    if (!allowed()) {
      clear()
      snapshotAt.value = ''
    }
  },
  { flush: 'sync' }
)
onMounted(() => void reload())
onBeforeUnmount(() => {
  active = false
  clear()
})
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const QueueColumn = ElTableColumn<Queue>
</script>
<style scoped>
.queue-table {
  margin: 20px 0;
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
  color: var(--ui-muted);
  font-size: 15px;
}
.queue-counts dd {
  margin: 6px 0 0;
  font-size: 26px;
  font-weight: 600;
}
</style>
