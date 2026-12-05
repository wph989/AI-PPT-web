<template>
  <Card as="article" class="space-y-4 p-6" aria-labelledby="basic-status-heading">
    <PanelHeading id="basic-status-heading" :title="translate('基本运行状态')">
      <Button variant="outline" size="sm" :disabled="busy" @click="load">{{
        translate('刷新运行状态')
      }}</Button>
    </PanelHeading>
    <p v-if="busy" class="text-sm text-muted-foreground" role="status">
      {{ translate('正在核对各项服务…') }}
    </p>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <template v-if="status">
      <p class="text-xs text-muted-foreground" role="status">
        {{
          error ? translate('以下为上次结果，当前状态尚未确认。') : translate('已核对服务状态。')
        }}
        {{ translate('读取时间：') }}{{ observedAt }}
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{{ translate('服务') }}</TableHead>
            <TableHead>{{ translate('状态') }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="row in tableRows" :key="row.label">
            <TableCell class="font-medium text-foreground">{{ row.label }}</TableCell>
            <TableCell class="whitespace-nowrap text-muted-foreground">{{ row.state }}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </template>
  </Card>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { BasicStatus } from '@aippt/protocol/types'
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
import { formatDateTime } from '../shared/format'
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
  get database() {
    return translate('数据库')
  },
  get queue() {
    return translate('队列')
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
const tableRows = computed(() =>
  Object.entries(labels).map(([key, label]) => ({
    label,
    state: status.value ? states[status.value[key as keyof typeof labels]] : '',
  }))
)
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
