<template>
  <section class="space-y-3" aria-labelledby="basic-status-heading">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2.5">
        <h2 id="basic-status-heading" class="text-[14px] font-semibold text-foreground">
          {{ translate('核心基础设施状态') }}
        </h2>
        <span v-if="observedAt" class="font-mono text-[11px] text-muted-foreground tabular-nums">
          {{ observedAt }}
        </span>
      </div>
      <Button variant="outline" size="sm" :disabled="busy" @click="load">
        <RefreshCw :class="['size-3.5', busy ? 'animate-spin' : '']" aria-hidden="true" />
        {{ translate('刷新状态') }}
      </Button>
    </div>

    <Alert v-if="error" tone="error" class="my-0">{{ error }}</Alert>

    <div v-if="status" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <BentoMetricCard
        v-for="row in tableRows"
        :key="row.key"
        :label="row.label"
        :value="row.stateLabel"
        :badge="row.rawState.toUpperCase()"
        :badge-tone="row.tone"
      />
    </div>
    <p v-else-if="busy" class="text-[13px] text-muted-foreground" role="status">
      {{ translate('正在核对各项服务…') }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RefreshCw } from '@lucide/vue'
import type { BasicStatus } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import type { BadgeTone } from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import { formatDateTime } from '../shared/format'
import BentoMetricCard from '../ui/BentoMetricCard.vue'
import { usePlatformAccess } from './access'
import { translate } from './messages'

const session = useSession()
const owner = session.me?.user.id
const access = usePlatformAccess()
const status = ref<BasicStatus | null>(null)
const busy = ref(false)
const error = ref('')
const observedAt = ref('')

const labels = {
  api: 'API 服务',
  worker: '后台 Worker',
  get database() {
    return translate('数据库')
  },
  get queue() {
    return translate('消息队列')
  },
  get minio() {
    return translate('对象存储')
  },
}

const states = {
  get healthy() {
    return translate('可用')
  },
  get degraded() {
    return translate('部分异常')
  },
  get unavailable() {
    return translate('不可用')
  },
}

const tones: Record<'healthy' | 'degraded' | 'unavailable', BadgeTone> = {
  healthy: 'success',
  degraded: 'warning',
  unavailable: 'danger',
}

const tableRows = computed(() =>
  Object.entries(labels).map(([key, label]) => {
    const raw = status.value ? status.value[key as keyof typeof labels] : 'unavailable'
    return {
      key,
      label,
      rawState: raw,
      stateLabel: states[raw],
      tone: tones[raw],
    }
  })
)

let active = true
const allowed = () => active && session.me?.user.id === owner && access.statusRead.value

watch([() => session.me?.user.id, access.statusRead], () => {
  if (!allowed()) {
    status.value = null
    observedAt.value = ''
  }
})

async function load() {
  if (busy.value || !allowed()) return
  busy.value = true
  error.value = ''
  try {
    const { data } = await api.request<BasicStatus>('/runtime/status', { schema: 'BasicStatus' })
    if (!allowed()) return
    status.value = data
    observedAt.value = formatDateTime(new Date())
  } catch (failure) {
    if (!allowed()) return
    if (failure instanceof ApiError && [401, 403].includes(failure.status)) status.value = null
    error.value = failure instanceof Error ? failure.message : translate('运行状态读取失败。')
  } finally {
    if (active) busy.value = false
  }
}

onMounted(load)
onBeforeUnmount(() => {
  active = false
})
</script>
