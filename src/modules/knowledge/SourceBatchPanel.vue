<template>
  <section
    ref="panel"
    tabindex="-1"
    class="my-5 space-y-3 rounded-xl border border-border bg-secondary/45 p-5 focus:outline-none"
    aria-label="批量资料操作"
    :aria-busy="busy"
  >
    <p class="text-sm text-foreground">
      已选择 {{ selected.length }} 份资料。逐项核对当前版本，成功项保留，失败项可重新选择后重试。
    </p>
    <div class="flex flex-wrap items-end gap-3">
      <div class="w-60 space-y-1.5">
        <label :for="actionId" class="block text-xs font-medium text-muted-foreground"
          >批量操作</label
        >
        <Select
          :id="actionId"
          v-model="action"
          :options="actionOptions"
          :disabled="busy || !!pending || !canManage"
          class="w-full"
        />
      </div>
      <Button size="sm" :disabled="!!blockReason" :title="blockReason || undefined" @click="submit">
        执行批量操作
      </Button>
    </div>
    <Checkbox
      v-if="action === 'delete' && !pending"
      v-model="confirmed"
      :disabled="busy"
      class="items-start pt-1"
    >
      确认删除所选资料并移除摘录；原件将异步清理，引用保留失效标识。
    </Checkbox>
    <p v-if="busy && !pending" class="text-sm text-muted-foreground" role="status">
      正在核对所选资料的当前版本…
    </p>
    <Alert v-if="pending" tone="warning" role="status">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>
          上次批量请求共 {{ pending.body.items.length }} 项，结果待核对；原请求和各项版本已保留。
        </span>
        <Button
          variant="outline"
          size="sm"
          :disabled="busy || disabled || !canManage"
          :title="
            !canManage
              ? '需要资料管理权限才能核对'
              : disabled
                ? '资料列表还有读取、上传或重命名没有结束，结束后才能核对'
                : '按原请求再提交一次，核对上次的结果'
          "
          @click="perform"
        >
          核对批量原请求
        </Button>
      </div>
    </Alert>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
    <ul
      v-if="result"
      class="space-y-1.5 pl-5 text-sm break-words list-disc"
      aria-label="批量逐项结果"
    >
      <li v-for="item in result.items" :key="item.sourceId">
        {{ titles.get(item.sourceId) ?? item.sourceId }} · {{ statuses[item.status]
        }}<span v-if="item.code"> · {{ item.code }}</span>
        <TaskLink v-if="item.taskId" :task-id="item.taskId" :can-read="canReadTask ?? false" />
      </li>
    </ul>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import type {
  KnowledgeBase,
  SourceBatchInput,
  SourceBatchResult,
  SourceDocument,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Select from '@/components/ui/Select.vue'
import { useSession } from '../identity/session'
import { ApiError, api } from '../shared/api'
import TaskLink from '../tasks/TaskLink.vue'
import type { KnowledgeCommand } from './knowledge-command-recovery'
import { readSource } from './source-requests'
import { neverExecuted, usePendingCommand } from './use-pending-command'
type BatchCommand = Extract<KnowledgeCommand, { kind: 'batch' }>
const props = defineProps<{
  knowledge: KnowledgeBase
  selected: SourceDocument[]
  canManage: boolean
  canRetry: boolean
  disabled: boolean
  canReadTask?: boolean
}>()
const emit = defineEmits<{ completed: [failedIds: string[]]; locked: [value: boolean] }>()
const session = useSession()
const actionId = useId()
const actionOptions = computed(() => [
  { label: '启用', value: 'enable' as const },
  { label: '停用', value: 'disable' as const },
  {
    label: `重试失败解析${props.canRetry ? '' : '（需要任务控制权限）'}`,
    value: 'retry_failed' as const,
    disabled: !props.canRetry,
  },
  { label: '删除资料', value: 'delete' as const },
])
const action = ref<SourceBatchInput['action']>('disable'),
  confirmed = ref(false),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  result = ref<SourceBatchResult | null>(null)
const original = usePendingCommand<BatchCommand>('batch', () => props.knowledge),
  pending = original.pending
const blocked = ref(false)
const panel = ref<HTMLElement>()
// 本次提交的资料名称，结果列表用它代替资料身份；恢复出来的旧请求没有名称，退回显示身份。
const titles = new Map<string, string>()
// 不能执行时的原因，同时决定“执行批量操作”是否可用。
const blockReason = computed(() => {
  if (!props.canManage) return '当前没有管理资料的权限'
  if (blocked.value) return '本地保存的上一次批量请求读不出来，暂时不能发起新的批量操作'
  if (pending.value) return '请先核对上一次批量请求'
  if (busy.value) return '批量操作正在处理'
  if (props.disabled) return '资料列表还有读取、上传或重命名没有结束'
  if (!props.selected.length) return '请先在列表中勾选资料'
  if (props.selected.length > 100) return '一次最多操作 100 份资料'
  if (action.value === 'retry_failed' && !props.canRetry) return '重试解析需要任务控制权限'
  if (action.value === 'delete' && !confirmed.value) return '请先勾选删除确认'
  return ''
})
// 行内删除/重试复用同一确认和持久回执流程，避免单项入口绕过批量的并发保护。
async function choose(value: SourceBatchInput['action']) {
  if (busy.value || pending.value || props.disabled) return
  action.value = value
  confirmed.value = false
  await nextTick()
  panel.value?.focus()
  panel.value?.scrollIntoView({ block: 'nearest' })
  // 重试不改动资料内容，不需要再确认一次；删除仍须在面板里勾选确认后执行。
  if (value === 'retry_failed') await submit()
}
defineExpose({ choose })
watch(
  () => props.selected.map((item) => `${item.id}:${item.revision}`).join(','),
  () => {
    confirmed.value = false
  }
)
const owner = computed(() => session.me?.user.id ?? '')
const statuses = {
  updated: '已更新',
  accepted: '已受理清理或重试',
  skipped: '状态已符合',
  failed: '失败',
}
let alive = true,
  epoch = 0
function current(actor: string, generation: number) {
  return alive && owner.value === actor && epoch === generation && props.canManage
}
watch([busy, pending], () => emit('locked', busy.value || !!pending.value), { immediate: true })
watch(
  () => props.canManage,
  (allowed) => {
    if (!allowed) {
      epoch++
      result.value = null
      error.value = '当前没有管理资料的权限。'
    }
  }
)
watch(owner, () => {
  epoch++
  original.detach()
  result.value = null
})
async function submit() {
  if (
    busy.value ||
    blocked.value ||
    pending.value ||
    props.disabled ||
    !props.canManage ||
    !owner.value ||
    !props.selected.length ||
    props.selected.length > 100
  )
    return
  if (
    (action.value === 'delete' && !confirmed.value) ||
    (action.value === 'retry_failed' && !props.canRetry)
  )
    return
  busy.value = true
  error.value = ''
  notice.value = ''
  result.value = null
  const actor = owner.value,
    generation = epoch
  const selected = props.selected.map((source) => ({ id: source.id, revision: source.revision }))
  titles.clear()
  for (const source of props.selected) titles.set(source.id, source.title)
  try {
    const items: SourceBatchInput['items'] = []
    // 逐项取当前版本：每批几份一起读，结果仍按所选顺序排列。
    for (let start = 0; start < selected.length; start += 6) {
      const batch = selected.slice(start, start + 6)
      const latest = await Promise.all(
        batch.map((source) => readSource(source.id, props.knowledge.workspaceId))
      )
      if (!current(actor, generation)) return
      for (const [index, source] of batch.entries()) {
        const { data, etag } = latest[index]
        if (
          data.knowledgeBaseId !== props.knowledge.id ||
          data.revision !== source.revision ||
          !etag
        )
          throw new Error('所选资料已变化，请刷新后重新确认。')
        items.push({ sourceId: source.id, etag })
      }
    }
    const value: BatchCommand = {
      version: 1,
      kind: 'batch',
      ownerId: actor,
      knowledgeId: props.knowledge.id,
      workspaceId: props.knowledge.workspaceId,
      key: crypto.randomUUID(),
      body: {
        action: action.value,
        items,
        ...(action.value === 'delete' ? { excerptPolicy: 'remove_excerpts' } : {}),
      },
    }
    // 发包前持久冻结整批身份；存储失败时不发写请求，避免部分成功后无法核对。
    original.freeze(value)
  } catch (failure) {
    if (current(actor, generation))
      error.value = failure instanceof Error ? failure.message : '批量确认失败'
  } finally {
    busy.value = false
  }
  if (current(actor, generation) && pending.value) await perform()
}
async function perform() {
  const saved = pending.value
  if (!saved || busy.value || !props.canManage || props.disabled || saved.ownerId !== owner.value)
    return
  busy.value = true
  error.value = ''
  const generation = epoch,
    actor = owner.value,
    first = original.sending()
  try {
    const value = (
      await api.request<SourceBatchResult>(
        `/knowledge-bases/${saved.knowledgeId}/document-actions`,
        {
          method: 'POST',
          schema: 'SourceBatchResult',
          body: saved.body,
          idempotencyKey: saved.key,
          ...(saved.workspaceId ? { workspaceId: saved.workspaceId } : {}),
        }
      )
    ).data
    if (!current(actor, generation)) return
    const ids = saved.body.items.map((item) => item.sourceId)
    if (
      value.items.length !== ids.length ||
      value.items.some((item, i) => item.sourceId !== ids[i])
    )
      throw new Error('批量回执身份与原请求不一致，请保留原请求核对。')
    original.release()
    result.value = value
    const failed = value.items
      .filter((item) => item.status === 'failed')
      .map((item) => item.sourceId)
    notice.value = `已核对 ${value.items.length} 项，${failed.length} 项失败。受理不代表清理或重试已经完成。`
    emit('completed', failed)
  } catch (failure) {
    if (!current(actor, generation)) return
    if (failure instanceof ApiError && [401, 403].includes(failure.status)) result.value = null
    // 第一次发出就被服务器明确拒绝，或者根本没有发出：原请求没有执行，放开它。
    // 重放时的失败不能证明这一点，仍然保留原请求等待核对。
    if (neverExecuted(failure, first)) original.release()
    error.value = failure instanceof Error ? failure.message : '批量操作结果未知，请核对原请求'
  } finally {
    if (alive) busy.value = false
  }
}
onMounted(() => {
  try {
    if (original.restore(owner.value) && pending.value) action.value = pending.value.body.action
  } catch (failure) {
    blocked.value = true
    error.value = failure instanceof Error ? failure.message : '原请求恢复失败'
  }
})
onBeforeUnmount(() => {
  alive = false
  epoch++
})
</script>
