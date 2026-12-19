<template>
  <section class="space-y-3" aria-labelledby="queue-overview-heading">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2.5">
        <h2 id="queue-overview-heading" class="text-[14px] font-semibold text-foreground">
          {{ translate('队列运行概览') }}
        </h2>
        <span v-if="snapshotAt" class="font-mono text-[11px] text-muted-foreground tabular-nums">
          {{ formatDateTime(snapshotAt) }}
        </span>
      </div>
      <Button variant="outline" size="sm" :disabled="busy" @click="load()">
        <RefreshCw :class="['size-3.5', busy ? 'animate-spin' : '']" aria-hidden="true" />
        {{ translate('刷新队列') }}
      </Button>
    </div>

    <Alert v-if="error" tone="error" class="my-0">{{ error }}</Alert>

    <div v-if="items.length" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <BentoMetricCard
        v-for="count in counts"
        :key="count.label"
        :label="count.label"
        :value="count.value"
      />
    </div>

    <div class="data-table-frame">
      <table v-if="items.length" class="data-table">
        <thead>
          <tr>
            <th class="w-[28%]">{{ translate('队列标识') }}</th>
            <th class="w-[18%]">{{ translate('取件状态') }}</th>
            <th class="w-[13%] text-right">{{ translate('等待消息') }}</th>
            <th class="w-[13%] text-right">{{ translate('活跃消息') }}</th>
            <th class="w-[13%] text-right">{{ translate('运行任务') }}</th>
            <th class="w-[15%] text-right">{{ translate('最老等待') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in items" :key="row.id">
            <td class="font-mono text-[13px] font-medium text-foreground">{{ row.id }}</td>
            <td class="whitespace-nowrap">
              <Badge :tone="stateTones[row.state]">{{ states[row.state] }}</Badge>
            </td>
            <td class="whitespace-nowrap text-right font-mono tabular-nums">
              {{ row.waitingJobs }}
            </td>
            <td class="whitespace-nowrap text-right font-mono tabular-nums">
              {{ row.activeJobs }}
            </td>
            <td class="whitespace-nowrap text-right font-mono tabular-nums">
              {{ row.runningTasks }}
            </td>
            <td class="whitespace-nowrap text-right font-mono text-muted-foreground tabular-nums">
              {{ row.oldestWaitingSeconds }} s
            </td>
          </tr>
        </tbody>
      </table>
      <EmptyState
        v-else
        :title="busy ? translate('正在读取队列状态…') : translate('当前没有登记的执行队列。')"
        class="border-0 py-10"
      />
    </div>

    <CursorPager
      v-if="items.length || pageIndex > 0"
      id="queues-page-size"
      :page="pageIndex + 1"
      :count="items.length"
      :size="limit"
      :has-next="!!nextCursor"
      :disabled="busy"
      @size="resize"
      @first="first"
      @previous="previous"
      @next="next"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RefreshCw } from '@lucide/vue'
import type { Queue, QueueList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge, { type BadgeTone } from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'
import { formatDateTime } from '../shared/format'
import BentoMetricCard from '../ui/BentoMetricCard.vue'
import CursorPager from '../ui/CursorPager.vue'
import { usePlatformAccess } from './access'
import { translate } from './messages'

const session = useSession()
const ownerId = session.me?.user.id
const access = usePlatformAccess()
let active = true
const allowed = () => active && session.me?.user.id === ownerId && access.queueRead.value
const snapshotAt = ref('')

const {
  items,
  busy,
  error,
  limit,
  nextCursor,
  pageIndex,
  load,
  resetPage,
  restart,
  first,
  previous,
  next,
} = useCursorList<Queue>({
  canRead: allowed,
  keepOnFailure: (failure) => !(failure instanceof ApiError && [401, 403].includes(failure.status)),
  async read(cursor, size) {
    const params = new URLSearchParams({ limit: String(size) })
    if (cursor) params.set('cursor', cursor)
    const page = (await api.request<QueueList>(`/queues?${params}`, { schema: 'QueueList' })).data
    snapshotAt.value = page.snapshotAt
    return page
  },
  get failureText() {
    return translate('队列状态暂时无法读取')
  },
})

function resize(value: number) {
  limit.value = value
  resetPage()
}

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

const stateTones: Record<Queue['state'], BadgeTone> = {
  running: 'success',
  paused: 'neutral',
  degraded: 'warning',
  unavailable: 'danger',
}

const sumBy = (pick: (queue: Queue) => number) =>
  items.value.reduce((sum, queue) => sum + pick(queue), 0)

const counts = computed(() => [
  { label: translate('本页队列数'), value: items.value.length },
  { label: translate('等待消息'), value: sumBy((queue) => queue.waitingJobs) },
  { label: translate('活跃消息'), value: sumBy((queue) => queue.activeJobs) },
  { label: translate('运行任务'), value: sumBy((queue) => queue.runningTasks) },
])

watch(
  [() => session.me?.user.id, access.queueRead],
  () => {
    if (!allowed()) {
      restart()
      snapshotAt.value = ''
    }
  },
  { flush: 'sync' }
)

onMounted(() => void load())
onBeforeUnmount(() => {
  active = false
})
</script>
