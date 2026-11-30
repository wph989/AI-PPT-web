<template>
  <SurfaceCard as="article" aria-labelledby="basic-status-heading">
    <PanelHeading
      id="basic-status-heading"
      title="基本运行状态"
      description="查看当前服务可用性，不包含私有文稿或模型内容。"
    >
      <ElButton :disabled="busy" @click="load">刷新运行状态</ElButton>
    </PanelHeading>
    <p v-if="busy" role="status">正在核对各项服务…</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <template v-if="status">
      <p class="muted" role="status">
        {{ error ? '以下为上次结果，当前状态尚未确认。' : '已核对服务状态。' }} 读取时间：{{
          observedAt
        }}
      </p>
      <ResourceTable :data="tableRows">
        <StatusColumn prop="label" label="服务" />
        <StatusColumn prop="state" label="状态" />
      </ResourceTable>
    </template>
  </SurfaceCard>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type { BasicStatus } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import { formatDateTime } from '../shared/format'
import ResourceTable from '../ui/ResourceTable.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { usePlatformAccess } from './access'
import PanelHeading from './PanelHeading.vue'

const session = useSession(),
  owner = session.me?.user.id
const access = usePlatformAccess()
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
const tableRows = computed(() =>
  Object.entries(labels).map(([key, label]) => ({
    label,
    state: status.value ? states[status.value[key as keyof typeof labels]] : '',
  }))
)
const StatusColumn = ElTableColumn<{ label: string; state: string }>
let active = true
const allowed = () => active && session.me?.user.id === owner && access.statusRead.value
// 换了账号或被收回权限后，不能继续展示先前读到的平台状态。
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
