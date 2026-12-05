<template>
  <Dialog
    class="w-[min(560px,calc(100vw-48px))]"
    labelledby="knowledge-delete-title"
    @dismiss="close"
  >
    <div class="space-y-4">
      <header class="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <DialogTitle
            as="h2"
            id="knowledge-delete-title"
            tabindex="-1"
            class="text-lg font-semibold text-foreground focus:outline-none"
          >
            {{ translate('knowledge.detail.deleteKnowledge') }}
          </DialogTitle>
          <p class="mt-1 break-words text-sm font-medium text-foreground">{{ knowledge.name }}</p>
        </div>
        <Button variant="outline" size="sm" :disabled="busy" @click="close">{{
          translate('knowledge.detail.close')
        }}</Button>
      </header>
      <p class="text-sm leading-relaxed text-muted-foreground">
        {{ translate('knowledge.detail.knowledgeDeleteHint') }}
      </p>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
      <Alert v-if="!canManage" tone="warning" role="status">
        {{ translate('knowledge.detail.knowledgeDeleteDenied') }}
      </Alert>
      <template v-if="!pending">
        <p v-if="current" class="text-sm text-muted-foreground">
          {{
            translate('knowledge.detail.knowledgeDeleteStats', {
              count: current.documentCount,
              revision: current.revision,
            })
          }}
        </p>
        <p v-else-if="busy" class="text-sm text-muted-foreground" role="status">
          {{ translate('knowledge.detail.loadingCurrentKnowledge') }}
        </p>
        <div class="space-y-4 pt-1">
          <Button variant="outline" size="sm" :disabled="busy || !canManage" @click="read">
            {{ translate('knowledge.detail.refreshCurrentVersion') }}
          </Button>
          <Checkbox
            v-model="confirmed"
            :disabled="busy || !current || !canManage"
            class="items-start"
          >
            {{ translate('knowledge.detail.confirmKnowledgeCheckbox') }}
          </Checkbox>
          <div>
            <Button
              variant="destructive"
              :disabled="!!confirmBlock || !canManage"
              :title="confirmBlock || undefined"
              @click="submit"
            >
              {{ translate('knowledge.detail.confirmDeleteKnowledge') }}
            </Button>
          </div>
        </div>
      </template>
      <template v-else>
        <Alert tone="warning" live-role="status">
          {{ translate('knowledge.detail.retainedKnowledgeDelete') }}
        </Alert>
        <div class="flex flex-wrap items-center gap-3">
          <Button variant="secondary" :disabled="busy || !canManage" @click="perform">
            {{
              pending.receipt
                ? translate('knowledge.detail.verifyCleanup')
                : translate('knowledge.detail.verifyDelete')
            }}
          </Button>
          <span v-if="pending.receipt" class="text-sm text-muted-foreground">
            {{
              translate('knowledge.detail.cleanupTask', {
                count: pending.receipt.affectedCitationCount,
                task: pending.receipt.taskId,
              })
            }}
          </span>
        </div>
      </template>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, onBeforeUnmount, onMounted, ref, toRaw, watch } from 'vue'
import { DialogTitle } from 'reka-ui'
import type { KnowledgeBase, SourceDeletionAccepted, Task } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import type { KnowledgeCommand } from './knowledge-command-recovery'
import { neverExecuted, usePendingCommand } from './use-pending-command'
type DeleteCommand = Extract<KnowledgeCommand, { kind: 'delete' }>
const props = defineProps<{ knowledge: KnowledgeBase; canManage: boolean; canReadTask: boolean }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const session = useSession(),
  current = ref<KnowledgeBase | null>(null),
  etag = ref<string | null>(null)
const busy = ref(false),
  blocked = ref(false),
  error = ref(''),
  notice = ref(''),
  confirmed = ref(false)
const original = usePendingCommand<DeleteCommand>('delete', () => props.knowledge),
  pending = original.pending
const owner = computed(() => session.me?.user.id ?? '')
// 确认按钮置灰时的原因；没有权限另有可见说明。
const confirmBlock = computed(() => {
  if (blocked.value) return translate('knowledge.detail.deleteRecordUnreadable')
  if (busy.value) return translate('knowledge.detail.processing')
  if (!current.value || !etag.value) return translate('knowledge.detail.readKnowledgeFirst')
  return confirmed.value ? '' : translate('knowledge.detail.confirmFirst')
})
let alive = true,
  epoch = 0
const options = () =>
  props.knowledge.workspaceId ? { workspaceId: props.knowledge.workspaceId } : {}
function valid(actor: string, generation: number) {
  return alive && actor === owner.value && epoch === generation && props.canManage
}
watch(
  () => props.canManage,
  (allowed) => {
    if (!allowed) {
      epoch++
      current.value = null
      confirmed.value = false
      notice.value = ''
      error.value = ''
    }
  }
)
watch(owner, () => {
  epoch++
  current.value = null
  original.detach()
  confirmed.value = false
  notice.value = ''
})
async function read() {
  if (busy.value || pending.value || !props.canManage) return
  busy.value = true
  error.value = ''
  confirmed.value = false
  const actor = owner.value,
    generation = epoch
  try {
    const value = await api.request<KnowledgeBase>(`/knowledge-bases/${props.knowledge.id}`, {
      schema: 'KnowledgeBase',
      ...options(),
    })
    if (valid(actor, generation)) {
      if (
        value.data.id !== props.knowledge.id ||
        value.data.workspaceId !== props.knowledge.workspaceId
      )
        throw new Error(translate('knowledge.detail.deleteTargetMismatch'))
      current.value = value.data
      etag.value = value.etag
    }
  } catch (failure) {
    if (valid(actor, generation)) {
      current.value = null
      etag.value = null
      error.value =
        failure instanceof Error
          ? failure.message
          : translate('knowledge.detail.knowledgeReadFailed')
    }
  } finally {
    if (alive) busy.value = false
  }
}
async function submit() {
  if (
    busy.value ||
    pending.value ||
    blocked.value ||
    !props.canManage ||
    !confirmed.value ||
    !current.value ||
    !etag.value ||
    !owner.value
  )
    return
  try {
    const value: DeleteCommand = {
      version: 1,
      kind: 'delete',
      ownerId: owner.value,
      knowledgeId: props.knowledge.id,
      workspaceId: props.knowledge.workspaceId,
      etag: etag.value,
      body: { excerptPolicy: 'remove_excerpts' },
      snapshot: structuredClone(toRaw(current.value)),
    }
    original.freeze(value)
    await perform()
  } catch (failure) {
    error.value =
      failure instanceof Error ? failure.message : translate('knowledge.detail.deleteStoreFailed')
  }
}
async function perform() {
  const saved = pending.value
  if (busy.value || !saved || saved.ownerId !== owner.value || !props.canManage) return
  busy.value = true
  error.value = ''
  const actor = owner.value,
    generation = epoch
  let first = false
  try {
    if (!saved.receipt) {
      first = original.sending()
      const value = (
        await api.request<SourceDeletionAccepted>(`/knowledge-bases/${saved.knowledgeId}`, {
          method: 'DELETE',
          schema: 'SourceDeletionAccepted',
          etag: saved.etag,
          body: saved.body,
          ...options(),
        })
      ).data
      if (!valid(actor, generation)) return
      if (value.resourceId !== saved.knowledgeId)
        throw new Error(translate('knowledge.detail.deleteReceiptMismatch'))
      saved.receipt = value
      original.update(saved)
      emit('changed')
      notice.value = translate('knowledge.detail.cleanupAccepted')
      return
    }
    if (!props.canReadTask) {
      notice.value = translate('knowledge.detail.cleanupDenied')
      return
    }
    const task = (
      await api.request<Task>(`/tasks/${saved.receipt.taskId}`, { schema: 'Task', ...options() })
    ).data
    if (!valid(actor, generation)) return
    if (task.id !== saved.receipt.taskId || task.capability !== 'knowledge.cleanup')
      throw new Error(translate('knowledge.detail.cleanupTaskMismatch'))
    if (task.state === 'succeeded') {
      original.release()
      current.value = null
      etag.value = null
      confirmed.value = false
      notice.value = translate('knowledge.detail.cleanupCompleted')
      emit('changed')
    } else
      notice.value = ['failed', 'cancelled'].includes(task.state)
        ? translate('knowledge.detail.cleanupIncomplete')
        : translate('knowledge.detail.cleanupPending')
  } catch (failure) {
    if (!valid(actor, generation)) return
    // 受理前的明确拒绝可以放开原请求：412是版本已变化，读取最新版本后重新确认；
    // 第一次发出就被明确拒绝，或者根本没有发出，同样说明删除没有执行。网络及5xx保留原身份。
    if (
      !saved.receipt &&
      ((failure instanceof ApiError && failure.status === 412) || neverExecuted(failure, first))
    ) {
      original.release()
      current.value = null
      etag.value = null
      confirmed.value = false
    }
    error.value =
      failure instanceof Error
        ? failure.message
        : translate('knowledge.detail.knowledgeDeleteUnknown')
  } finally {
    if (alive) busy.value = false
  }
}
function close() {
  if (!busy.value) emit('close')
}
onMounted(async () => {
  try {
    if (original.restore(owner.value)) return
  } catch (failure) {
    blocked.value = true
    error.value =
      failure instanceof Error
        ? failure.message
        : translate('knowledge.detail.originalRecoveryFailed')
    return
  }
  await read()
})
onBeforeUnmount(() => {
  alive = false
  epoch++
})
</script>
