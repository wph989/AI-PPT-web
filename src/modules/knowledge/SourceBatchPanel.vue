<template>
  <section
    ref="panel"
    tabindex="-1"
    class="my-5 space-y-3 rounded-xl border border-[var(--status-brand-border)] bg-[var(--status-brand-bg)]/60 p-4 focus:outline-none"
    :aria-label="translate('knowledge.detail.batchDocuments')"
    :aria-busy="busy"
  >
    <p class="text-sm text-foreground">
      {{ translate('knowledge.detail.batchSelection', { count: selected.length }) }}
    </p>
    <div class="flex flex-wrap items-end gap-3">
      <FormField
        class="w-60 space-y-1.5"
        :id="actionId"
        :label="translate('knowledge.detail.batchAction')"
      >
        <Select
          :id="actionId"
          v-model="action"
          :options="actionOptions"
          :disabled="busy || !!pending || !canManage"
          class="w-full"
        />
      </FormField>
      <Button size="sm" :disabled="!!blockReason" :title="blockReason || undefined" @click="submit">
        {{ translate('knowledge.detail.runBatch') }}
      </Button>
    </div>
    <Checkbox
      v-if="action === 'delete' && !pending"
      v-model="confirmed"
      :disabled="busy"
      class="items-start pt-1"
    >
      {{ translate('knowledge.detail.confirmBatchDelete') }}
    </Checkbox>
    <p v-if="busy && !pending" class="text-sm text-muted-foreground" role="status">
      {{ translate('knowledge.detail.checkingSelectedSources') }}
    </p>
    <Alert v-if="pending" tone="warning" role="status">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>
          {{ translate('knowledge.detail.batchPending', { count: pending.body.items.length }) }}
        </span>
        <Button
          variant="outline"
          size="sm"
          :disabled="busy || disabled || !canManage"
          :title="
            !canManage
              ? translate('knowledge.detail.verifyManagePermission')
              : disabled
                ? translate('knowledge.detail.waitForSourceList')
                : translate('knowledge.detail.replayBatchHint')
          "
          @click="perform"
        >
          {{ translate('knowledge.detail.verifyBatch') }}
        </Button>
      </div>
    </Alert>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
    <ul
      v-if="result"
      class="space-y-1.5 pl-5 text-sm break-words list-disc"
      :aria-label="translate('knowledge.detail.batchResults')"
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
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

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
  {
    get label() {
      return translate('knowledge.detail.enable')
    },
    value: 'enable' as const,
  },
  {
    get label() {
      return translate('knowledge.detail.disable')
    },
    value: 'disable' as const,
  },
  {
    label: `${translate('knowledge.detail.retryParsing')}${props.canRetry ? '' : translate('knowledge.detail.taskPermissionSuffix')}`,
    value: 'retry_failed' as const,
    disabled: !props.canRetry,
  },
  {
    get label() {
      return translate('knowledge.detail.deleteSource')
    },
    value: 'delete' as const,
  },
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
  if (!props.canManage) return translate('knowledge.detail.sourceManageDenied')
  if (blocked.value) return translate('knowledge.detail.batchRecordUnreadable')
  if (pending.value) return translate('knowledge.detail.verifyBatchFirst')
  if (busy.value) return translate('knowledge.detail.batchBusy')
  if (props.disabled) return translate('knowledge.detail.sourceListBusy')
  if (!props.selected.length) return translate('knowledge.detail.selectSources')
  if (props.selected.length > 100) return translate('knowledge.detail.batchLimit')
  if (action.value === 'retry_failed' && !props.canRetry)
    return translate('knowledge.detail.retryPermission')
  if (action.value === 'delete' && !confirmed.value)
    return translate('knowledge.detail.confirmDeleteFirst')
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
  get updated() {
    return translate('knowledge.detail.updated')
  },
  get accepted() {
    return translate('knowledge.detail.cleanupRetryAccepted')
  },
  get skipped() {
    return translate('knowledge.detail.alreadyMatches')
  },
  get failed() {
    return translate('knowledge.detail.failed')
  },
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
      error.value = translate('knowledge.detail.sourceManageDeniedMessage')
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
          throw new Error(translate('knowledge.detail.selectionChanged'))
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
      error.value =
        failure instanceof Error
          ? failure.message
          : translate('knowledge.detail.batchConfirmFailed')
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
      throw new Error(translate('knowledge.detail.batchReceiptMismatch'))
    original.release()
    result.value = value
    const failed = value.items
      .filter((item) => item.status === 'failed')
      .map((item) => item.sourceId)
    notice.value = translate('knowledge.detail.batchVerified', {
      count: value.items.length,
      failed: failed.length,
    })
    emit('completed', failed)
  } catch (failure) {
    if (!current(actor, generation)) return
    if (failure instanceof ApiError && [401, 403].includes(failure.status)) result.value = null
    // 第一次发出就被服务器明确拒绝，或者根本没有发出：原请求没有执行，放开它。
    // 重放时的失败不能证明这一点，仍然保留原请求等待核对。
    if (neverExecuted(failure, first)) original.release()
    error.value =
      failure instanceof Error ? failure.message : translate('knowledge.detail.batchUnknown')
  } finally {
    if (alive) busy.value = false
  }
}
onMounted(() => {
  try {
    if (original.restore(owner.value) && pending.value) action.value = pending.value.body.action
  } catch (failure) {
    blocked.value = true
    error.value =
      failure instanceof Error
        ? failure.message
        : translate('knowledge.detail.requestRestoreFailed')
  }
})
onBeforeUnmount(() => {
  alive = false
  epoch++
})
</script>
