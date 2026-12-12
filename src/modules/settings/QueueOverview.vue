<template>
  <Card as="article" class="space-y-4 p-6" aria-labelledby="queue-overview-heading">
    <PanelHeading id="queue-overview-heading" :title="translate('队列运行概览')">
      <Button variant="outline" size="sm" :disabled="busy" @click="reload()">{{
        translate('刷新队列状态')
      }}</Button>
    </PanelHeading>
    <p v-if="busy" class="text-sm text-muted-foreground" role="status">
      {{ translate('正在读取队列状态…') }}
    </p>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <p v-if="!busy && !error && !items.length" class="text-sm text-muted-foreground" role="status">
      {{ translate('当前没有登记的执行队列。') }}
    </p>
    <template v-if="items.length">
      <p class="text-xs text-muted-foreground" role="status">
        {{
          error
            ? translate('以下为上次读取结果，当前状态尚未确认。')
            : translate('已读取队列状态。')
        }}
        {{ translate('读取时间：') }}{{ formatDateTime(snapshotAt) }}
      </p>
      <dl class="grid grid-cols-2 gap-3 sm:grid-cols-4" :aria-label="translate('已加载队列统计')">
        <div
          v-for="count in counts"
          :key="count.label"
          class="rounded-xl border border-border bg-background/75 p-4"
        >
          <dt class="text-xs text-muted-foreground">{{ count.label }}</dt>
          <dd class="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
            {{ count.value }}
          </dd>
        </div>
      </dl>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead class="min-w-[180px]">{{ translate('队列') }}</TableHead>
            <TableHead class="min-w-[130px]">{{ translate('取件状态') }}</TableHead>
            <TableHead class="min-w-[110px]">{{ translate('等待消息') }}</TableHead>
            <TableHead class="min-w-[110px]">{{ translate('活跃消息') }}</TableHead>
            <TableHead class="min-w-[110px]">{{ translate('运行任务') }}</TableHead>
            <TableHead class="min-w-[140px]">{{ translate('最老等待') }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="row in items" :key="row.id">
            <TableCell class="font-semibold text-foreground">{{ row.id }}</TableCell>
            <TableCell class="whitespace-nowrap text-muted-foreground">{{
              states[row.state]
            }}</TableCell>
            <TableCell class="whitespace-nowrap tabular-nums">{{ row.waitingJobs }}</TableCell>
            <TableCell class="whitespace-nowrap tabular-nums">{{ row.activeJobs }}</TableCell>
            <TableCell class="whitespace-nowrap tabular-nums">{{ row.runningTasks }}</TableCell>
            <TableCell class="whitespace-nowrap tabular-nums"
              >{{ row.oldestWaitingSeconds }} {{ translate('秒') }}</TableCell
            >
          </TableRow>
        </TableBody>
      </Table>
      <p class="text-xs leading-relaxed text-muted-foreground">
        {{
          translate(
            '消息是任务执行的唤醒通知，可能重复；消息数与业务任务数分别统计。无取件连接时显示待恢复，不推断任务已停止。'
          )
        }}
      </p>
      <Alert tone="info">{{ translate('暂停、恢复或取消任务请使用任务详情。') }}</Alert>
      <LoadMoreButton v-if="nextCursor" :disabled="busy" @click="more()">
        {{ translate('读取更多队列') }}
      </LoadMoreButton>
    </template>
  </Card>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Queue, QueueList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import { formatDateTime } from '../shared/format'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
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
  get failureText() {
    return translate('队列状态暂时无法读取')
  },
  onFailure(failure) {
    if (failure instanceof ApiError && [401, 403].includes(failure.status)) {
      items.value = []
      nextCursor.value = null
      snapshotAt.value = ''
    }
  },
})
const states = {
  get running() {
    return translate('正在取件')
  },
  get paused() {
    return translate('队列已暂停')
  },
  get degraded() {
    return translate('待恢复取件')
  },
  get unavailable() {
    return translate('不可用')
  },
}
const total = (pick: (queue: Queue) => number) =>
  items.value.reduce((sum, queue) => sum + pick(queue), 0)
const counts = computed(() => [
  {
    get label() {
      return translate('已加载队列')
    },
    value: items.value.length,
  },
  {
    get label() {
      return translate('等待消息')
    },
    value: total((queue) => queue.waitingJobs),
  },
  {
    get label() {
      return translate('活跃消息')
    },
    value: total((queue) => queue.activeJobs),
  },
  {
    get label() {
      return translate('运行任务')
    },
    value: total((queue) => queue.runningTasks),
  },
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
</script>
