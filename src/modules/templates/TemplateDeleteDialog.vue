<template>
  <Dialog
    class="w-[min(520px,calc(100vw-48px))]"
    labelledby="template-delete-title"
    :trigger="trigger"
    :aria-busy="busy"
    @dismiss="close"
  >
    <div class="space-y-4">
      <header class="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div class="min-w-0 space-y-1">
          <DialogTitle
            as="h2"
            id="template-delete-title"
            tabindex="-1"
            class="text-lg font-semibold text-foreground focus:outline-none"
          >
            {{ translate('templates.detail.delete') }}
          </DialogTitle>
          <p class="break-words text-sm font-medium text-foreground">{{ display.name }}</p>
        </div>
        <Button variant="outline" size="sm" :disabled="busy" @click="close">{{
          translate('templates.detail.close')
        }}</Button>
      </header>

      <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge :tone="templateStatusTones[display.status]">
          {{ templateStatusLabels[display.status] }}
        </Badge>
        <span>{{
          display.visibility === 'private'
            ? translate('templates.detail.personalTemplate')
            : translate('templates.detail.teamTemplate')
        }}</span>
        <span v-if="current" class="tabular-nums"
          >{{ translate('templates.detail.revision') }} {{ current.revision }}</span
        >
      </div>

      <p class="text-sm leading-relaxed text-muted-foreground">
        {{ translate('templates.detail.deleteHint') }}
      </p>

      <Alert v-if="!canManage" tone="warning" role="status">
        {{ translate('templates.detail.deleteDenied') }}
      </Alert>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <p v-if="loadingStatus" class="text-sm text-muted-foreground" role="status">
        {{ translate('templates.detail.checkingState') }}
      </p>

      <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <Button variant="outline" size="sm" :disabled="busy || !canManage" @click="read">
          {{ translate('templates.detail.refreshState') }}
        </Button>
        <div class="flex flex-wrap items-center gap-2">
          <Button variant="outline" :disabled="busy" @click="close">{{
            translate('templates.detail.cancel')
          }}</Button>
          <Button
            variant="destructive"
            :loading="deleting"
            :disabled="!!confirmBlock"
            :title="confirmBlock || undefined"
            @click="confirmDelete"
          >
            {{ translate('templates.detail.confirmDelete') }}
          </Button>
        </div>
      </footer>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { translate } from './messages'

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Template } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { useSession } from '../identity/session'
import { ApiError, api, isAccessDenied } from '../shared/api'
import { templateStatusLabels, templateStatusTones } from './template-labels'

/**
 * 模板库目录的直接删除确认弹窗：
 * 先读当前模板状态与修订号，再用 If-Match 发起删除；
 * 出现 412 冲突时清空旧修订并提示用户刷新状态后再试，避免盲目覆盖。
 */
const props = defineProps<{
  template: Template
  workspaceId?: string
  canManage: boolean
  trigger?: HTMLElement | null
}>()

const emit = defineEmits<{
  close: []
  deleted: [id: string]
  denied: []
}>()

const session = useSession()
const ownerId = computed(() => session.me?.user.id ?? '')

const current = ref<Template | null>(null)
const etag = ref<string | null>(null)
const loadingStatus = ref(false)
const deleting = ref(false)
const error = ref('')

let alive = true
let epoch = 0

const busy = computed(() => loadingStatus.value || deleting.value)
const display = computed(() => current.value ?? props.template)

const confirmBlock = computed(() => {
  if (!props.canManage) return translate('templates.detail.deletePermission')
  if (busy.value) return translate('templates.detail.busy')
  if (!current.value || !etag.value) return translate('templates.detail.loadLatestFirst')
  return ''
})

function valid(actor: string, generation: number) {
  return alive && actor === ownerId.value && generation === epoch && props.canManage
}

function requestScope() {
  return props.workspaceId ? { workspaceId: props.workspaceId } : {}
}

async function read() {
  if (busy.value || !props.canManage || !ownerId.value) return
  loadingStatus.value = true
  error.value = ''
  const actor = ownerId.value
  const generation = epoch
  try {
    const response = await api.request<Template>(`/templates/${props.template.id}`, {
      schema: 'Template',
      ...requestScope(),
    })
    if (!valid(actor, generation)) return
    if (response.data.id !== props.template.id)
      throw new Error(translate('templates.detail.receiptMismatch'))
    if (!response.etag) throw new Error(translate('templates.detail.missingDeleteRevision'))
    current.value = response.data
    etag.value = response.etag
  } catch (failure) {
    if (!valid(actor, generation)) return
    current.value = null
    etag.value = null
    if (failure instanceof ApiError && failure.status === 404) {
      error.value = translate('templates.detail.deleted')
      return
    }
    if (isAccessDenied(failure)) emit('denied')
    error.value =
      failure instanceof Error ? failure.message : translate('templates.detail.readStateFailed')
  } finally {
    if (alive) loadingStatus.value = false
  }
}

async function confirmDelete() {
  if (busy.value || !props.canManage || !current.value || !etag.value || !ownerId.value) return
  deleting.value = true
  error.value = ''
  const actor = ownerId.value
  const generation = epoch
  try {
    await api.request(`/templates/${props.template.id}`, {
      method: 'DELETE',
      etag: etag.value,
      ...requestScope(),
    })
    if (!valid(actor, generation)) return
    emit('deleted', props.template.id)
  } catch (failure) {
    if (!valid(actor, generation)) return
    if (failure instanceof ApiError && failure.status === 412) {
      current.value = null
      etag.value = null
      error.value = translate('templates.detail.deleteConflict')
      return
    }
    if (failure instanceof ApiError && failure.status === 404) {
      current.value = null
      etag.value = null
      error.value = translate('templates.detail.deleted')
      return
    }
    if (isAccessDenied(failure)) emit('denied')
    error.value =
      failure instanceof Error ? failure.message : translate('templates.detail.deleteFailed')
  } finally {
    if (alive) deleting.value = false
  }
}

function close() {
  if (!busy.value) emit('close')
}

watch(
  () => props.canManage,
  (allowed) => {
    epoch++
    current.value = null
    etag.value = null
    error.value = ''
    if (allowed) void read()
  }
)

watch(
  () => props.template.id,
  () => {
    epoch++
    current.value = null
    etag.value = null
    error.value = ''
    if (props.canManage) void read()
  }
)

watch(ownerId, () => {
  epoch++
  current.value = null
  etag.value = null
})

onMounted(() => {
  if (props.canManage) void read()
})

onBeforeUnmount(() => {
  alive = false
})
</script>
