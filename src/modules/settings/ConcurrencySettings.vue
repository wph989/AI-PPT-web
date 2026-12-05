<template>
  <Card as="article" class="space-y-4 p-6" aria-labelledby="concurrency-heading">
    <PanelHeading id="concurrency-heading" :title="translate('平台队列与并发')">
      <Button
        variant="outline"
        size="sm"
        :disabled="loading || rows.some((row) => row.busy)"
        @click="load()"
      >
        {{ translate('刷新占用') }}
      </Button>
    </PanelHeading>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <p v-if="loading" class="text-sm text-muted-foreground" role="status">
      {{ translate('正在读取并发配置…') }}
    </p>
    <p v-else-if="!rows.length && !error" class="text-sm text-muted-foreground" role="status">
      {{ translate('当前没有可用的任务并发配置。') }}
    </p>
    <p v-if="error && rows.length" class="text-xs text-muted-foreground" role="status">
      {{ translate('当前为上次读取的配置与占用，请刷新后核对。') }}
    </p>
    <Table v-if="rows.length">
      <TableHeader>
        <TableRow>
          <TableHead class="min-w-[200px]">{{ translate('作用域') }}</TableHead>
          <TableHead class="min-w-[110px]">{{ translate('保存上限') }}</TableHead>
          <TableHead class="min-w-[110px]">{{ translate('当前占用') }}</TableHead>
          <TableHead class="min-w-[110px]">{{ translate('配置版本') }}</TableHead>
          <TableHead class="min-w-[140px]">{{ translate('操作') }}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow
          v-for="row in rows"
          :key="row.config.id"
          :data-selected="row.config.id === shownId || undefined"
        >
          <TableCell class="font-medium text-foreground">{{ name(row.config) }}</TableCell>
          <TableCell class="whitespace-nowrap tabular-nums">{{
            row.config.value.maxConcurrency
          }}</TableCell>
          <TableCell class="whitespace-nowrap tabular-nums">{{ row.config.occupancy }}</TableCell>
          <TableCell class="whitespace-nowrap text-muted-foreground tabular-nums"
            >v{{ row.config.revision }}</TableCell
          >
          <TableCell class="whitespace-nowrap">
            <Button variant="outline" size="sm" @click="selectRow(row.config.id)">{{
              translate('查看与调整')
            }}</Button>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
    <p class="text-xs text-muted-foreground">
      {{
        translate(
          '此处显示已保存的执行限额与有效执行占用。队列取件状态另需队列读取权限，与并发配置分别核对。'
        )
      }}
    </p>
    <section
      v-for="row in rows"
      v-show="row.config.id === shownId"
      :key="row.config.id"
      class="mt-5 space-y-3 border-t border-border pt-5"
      :aria-label="name(row.config)"
    >
      <h3
        :id="`concurrency-${row.config.id}`"
        tabindex="-1"
        class="text-base font-semibold text-foreground focus:outline-none"
      >
        {{ name(row.config) }}
      </h3>
      <p class="text-xs text-muted-foreground">
        {{ translate('当前占用') }} {{ row.config.occupancy }} {{ translate('· 保存上限') }}
        {{ row.config.value.maxConcurrency }} {{ translate('· 版本') }}
        {{ row.config.revision }}
      </p>
      <form class="flex flex-wrap items-end gap-3" @submit.prevent="save(row)">
        <FormField
          class="min-w-[200px] max-w-xs flex-1 space-y-1.5"
          :id="`concurrency-max-${row.config.id}`"
          :label="translate('最大并发')"
        >
          <Input
            :id="`concurrency-max-${row.config.id}`"
            :model-value="row.draft ?? ''"
            type="number"
            min="1"
            max="100000"
            step="1"
            required
            :disabled="!canManage || row.busy || row.unknown"
            @update:model-value="updateDraft(row, $event)"
          />
        </FormField>
        <FormField
          v-if="canManage"
          class="min-w-[240px] max-w-md flex-1 space-y-1.5"
          :id="`concurrency-reason-${row.config.id}`"
          :label="translate('修改原因')"
        >
          <Input
            :id="`concurrency-reason-${row.config.id}`"
            v-model="row.reason"
            required
            maxlength="2000"
            :disabled="row.busy || row.unknown"
          />
        </FormField>
        <div class="flex flex-wrap items-center gap-2">
          <Button
            v-if="canManage"
            type="submit"
            size="sm"
            :disabled="row.busy || row.unknown || row.stale"
            :title="
              row.unknown
                ? translate('上次保存的结果还没有核对，请先点“核对保存结果”')
                : row.stale
                  ? translate('保存的配置已变化，请先读取当前值')
                  : undefined
            "
          >
            {{ translate('保存并发') }}
          </Button>
          <Button variant="outline" size="sm" :disabled="row.busy" @click="read(row)">
            {{ row.unknown ? translate('核对保存结果') : translate('读取当前值') }}
          </Button>
        </div>
      </form>
      <Alert v-if="row.message" tone="info" role="status">{{ row.message }}</Alert>
      <Alert v-if="row.error" tone="error">{{ row.error }}</Alert>
    </section>
    <LoadMoreButton v-if="cursor" :disabled="loading" @click="load(true)">
      {{ translate('加载更多配置') }}
    </LoadMoreButton>
  </Card>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ConfigList, RuntimeConfig, RuntimeSetting } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Input from '@/components/ui/Input.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import { useSession } from '../identity/session'
import { api, ApiError, isOutcomeUnknown, isAccessDenied } from '../shared/api'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { usePlatformAccess } from './access'
import PanelHeading from './PanelHeading.vue'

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
const access = usePlatformAccess()
const ownerId = session.me?.user.id
let active = true,
  epoch = 0
const canRead = computed(() => session.me?.user.id === ownerId && access.runtimeRead.value)
const canManage = access.runtimeManage
const valid = (generation = epoch) => active && canRead.value && generation === epoch
const selectedConfig = ref<string | null>(null)
const rows = ref<Row[]>([]),
  cursor = ref<string | null>(null),
  loading = ref(false),
  error = ref('')
/** 正在查看的配置；没有选过时是第一项。 */
const shownId = computed(() => selectedConfig.value ?? rows.value[0]?.config.id)
const name = (config: RuntimeConfig) =>
  config.scope === 'platform'
    ? translate('平台任务')
    : translate('队列 · {value1}', { value1: config.resourceKey ?? '—' })
function updateDraft(row: Row, raw: string) {
  const parsed = Number(raw)
  row.draft = (raw === '' || Number.isNaN(parsed) ? '' : parsed) as unknown as number
}
async function selectRow(id: string) {
  selectedConfig.value = id
  await nextTick()
  document.getElementById(`concurrency-${id}`)?.focus()
}
function clearRows() {
  epoch++
  rows.value = []
  cursor.value = null
  selectedConfig.value = null
}
watch(
  canRead,
  (allowed) => {
    if (!allowed) {
      clearRows()
      error.value = ''
    }
  },
  { flush: 'sync' }
)
const revoked = (failure: unknown) => isAccessDenied(failure)
async function load(more = false) {
  if (loading.value || !valid() || rows.value.some((row) => row.busy)) return
  const generation = epoch
  loading.value = true
  error.value = ''
  try {
    const result = await api.request<ConfigList>(
      `/runtime-configs${more && cursor.value ? `?cursor=${encodeURIComponent(cursor.value)}` : ''}`,
      { schema: 'ConfigList' }
    )
    if (!valid(generation)) return
    const existing = new Map(rows.value.map((row) => [row.config.id, row]))
    const loaded = result.data.items.map((config) => {
      const row = existing.get(config.id)
      // 占用刷新不能覆盖未保存草稿或解除未知状态；解除必须显式读取该项的持久值。
      if (row) {
        const preserveDraft =
          row.busy || row.unknown || row.stale || row.draft !== row.config.value.maxConcurrency
        if (config.revision !== row.config.revision && preserveDraft) {
          row.stale = true
          row.message = translate('保存配置已变化，草稿已保留，请读取当前值后比较。')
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
    if (!rows.value.some((row) => row.config.id === selectedConfig.value))
      selectedConfig.value = rows.value[0]?.config.id ?? null
  } catch (failure) {
    if (!valid(generation)) return
    if (revoked(failure)) clearRows()
    error.value = failure instanceof Error ? failure.message : translate('并发配置读取失败')
  } finally {
    loading.value = false
  }
}
async function read(row: Row) {
  if (!valid() || row.busy || loading.value) return
  const generation = epoch
  row.busy = true
  row.error = ''
  try {
    const result = await api.request<RuntimeSetting>(`/runtime-configs/${row.config.id}`, {
      schema: 'RuntimeSetting',
    })
    if (!valid(generation)) return
    if (result.data.id !== row.config.id) throw new Error(translate('并发回执与所选配置不一致。'))
    row.config = { ...row.config, ...result.data }
    row.message =
      row.unknown && row.sent === result.data.value.maxConcurrency
        ? translate('已核对：当前并发与发送值一致。')
        : translate('当前保存上限为 {value1}。草稿已保留，请比较后保存。', {
            value1: result.data.value.maxConcurrency,
          })
    row.unknown = false
    row.stale = false
    row.sent = null
  } catch (failure) {
    if (!valid(generation)) return
    if (revoked(failure)) clearRows()
    row.error = failure instanceof Error ? failure.message : translate('当前值读取失败')
  } finally {
    row.busy = false
  }
}
async function save(row: Row) {
  if (!valid() || !canManage.value || row.busy || row.unknown || row.stale || loading.value) return
  const generation = epoch
  row.busy = true
  row.error = ''
  row.message = ''
  const expected = row.config.revision
  const sent = row.draft
  // 修改发出之前的失败都不算“结果未知”：此时服务器上什么都没有变。
  let submitted = false
  try {
    // 列表用于展示，保存必须读取单项的保存版本；若其已变化，保留草稿让用户比较。
    const current = await api.request<RuntimeSetting>(`/runtime-configs/${row.config.id}`, {
      schema: 'RuntimeSetting',
    })
    if (!valid(generation) || !canManage.value) return
    if (current.data.id !== row.config.id) throw new Error(translate('并发回执与所选配置不一致。'))
    if (current.data.revision !== expected) {
      row.config = { ...row.config, ...current.data }
      row.stale = true
      row.error = translate('配置已更新。草稿已保留，请读取当前值后比较。')
      return
    }
    if (!current.etag) {
      row.error = translate('当前配置缺少保存版本凭据，请读取当前值后重试。')
      return
    }
    row.sent = sent
    submitted = true
    const result = await api.request<RuntimeSetting>(`/runtime-configs/${row.config.id}`, {
      method: 'PATCH',
      etag: current.etag,
      schema: 'RuntimeSetting',
      body: { value: { maxConcurrency: sent }, reason: row.reason },
    })
    if (!valid(generation) || !canManage.value) return
    row.config = { ...row.config, ...result.data }
    row.draft = result.data.value.maxConcurrency
    row.sent = null
    row.message = translate('并发已保存，新任务执行使用当前上限。')
  } catch (failure) {
    if (!valid(generation)) return
    if (revoked(failure)) {
      clearRows()
      error.value = failure instanceof Error ? failure.message : translate('并发配置已不可用')
    } else if (!submitted) {
      row.error = translate('保存前没有读到当前配置，修改还没有提交：{value1}', {
        value1: failure instanceof Error ? failure.message : translate('请稍后重试'),
      })
    } else if (isOutcomeUnknown(failure)) {
      row.unknown = true
      row.error = translate('尚未确认保存结果，请先核对当前并发。')
    } else {
      row.stale = failure instanceof ApiError && failure.status === 412
      row.error = row.stale
        ? translate('配置已更新。草稿已保留，请读取当前值后比较。')
        : failure instanceof Error
          ? failure.message
          : translate('并发保存失败')
    }
  } finally {
    row.busy = false
  }
}
onMounted(() => load())
onBeforeUnmount(() => {
  active = false
  epoch++
})
</script>
