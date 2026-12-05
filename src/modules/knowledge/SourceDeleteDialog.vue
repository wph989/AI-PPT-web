<template>
  <Dialog
    class="w-[min(540px,calc(100vw-48px))]"
    labelledby="source-delete-title"
    :trigger="trigger"
    :aria-busy="busy"
    @dismiss="close"
  >
    <div class="space-y-4">
      <header class="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div class="min-w-0">
          <DialogTitle
            as="h2"
            id="source-delete-title"
            ref="heading"
            tabindex="-1"
            class="text-lg font-semibold text-foreground focus:outline-none"
          >
            {{ translate('knowledge.detail.deleteSource') }}
          </DialogTitle>
          <p class="mt-1 break-words text-sm font-medium text-foreground">{{ source.title }}</p>
        </div>
        <Button variant="outline" size="sm" :disabled="busy" @click="close">{{
          translate('knowledge.detail.close')
        }}</Button>
      </header>
      <p class="text-sm leading-relaxed text-muted-foreground">
        {{ translate('knowledge.detail.deleteSourceHint') }}
      </p>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <Alert v-if="!canManage" tone="warning" role="status">
        {{ translate('knowledge.detail.deleteSourceDenied') }}
      </Alert>
      <template v-if="receipt">
        <Alert tone="info" role="status">
          <div class="space-y-1.5">
            <p>
              {{
                translate('knowledge.detail.deleteAccepted', {
                  count: receipt.affectedCitationCount,
                })
              }}
            </p>
            <TaskLink :task-id="receipt.taskId" :can-read="canReadTask" />
          </div>
        </Alert>
        <div class="flex justify-end">
          <Button size="sm" @click="close">{{ translate('knowledge.detail.done') }}</Button>
        </div>
      </template>
      <template v-else>
        <p v-if="current" class="text-xs text-muted-foreground">
          {{ translate('knowledge.detail.currentRevision') }} {{ current.revision }} ·
          {{ current.assetName }}
        </p>
        <p v-else-if="busy" class="text-xs text-muted-foreground" role="status">
          {{ translate('knowledge.detail.checkingSourceRevision') }}
        </p>
        <div class="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" :disabled="busy || !canManage" @click="read">
            {{ translate('knowledge.detail.refreshCurrentVersion') }}
          </Button>
        </div>
        <Checkbox
          v-model="confirmed"
          :disabled="busy || !current || !canManage"
          class="items-start"
        >
          {{ translate('knowledge.detail.confirmSourceCheckbox') }}
        </Checkbox>
        <div class="flex items-center justify-end gap-2 pt-1">
          <Button variant="outline" size="sm" :disabled="busy" @click="close">{{
            translate('knowledge.detail.cancel')
          }}</Button>
          <Button
            variant="destructive"
            size="sm"
            :disabled="busy || !canManage || !current || !etag || !confirmed"
            @click="submit"
          >
            {{ translate('knowledge.detail.confirmDeleteSource') }}
          </Button>
        </div>
      </template>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { translate } from './messages'

import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { SourceDeletionAccepted, SourceDocument } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { api } from '../shared/api'
import TaskLink from '../tasks/TaskLink.vue'
import { readSource } from './source-requests'

const props = defineProps<{
  source: SourceDocument
  workspaceId: string | null
  canManage: boolean
  canReadTask: boolean
  trigger?: HTMLElement | null
}>()
const emit = defineEmits<{
  close: []
  deleted: [receipt: SourceDeletionAccepted]
}>()

const current = ref<SourceDocument | null>(null)
const etag = ref<string | null>(null)
const confirmed = ref(false)
const busy = ref(false)
const error = ref('')
const receipt = ref<SourceDeletionAccepted | null>(null)
let active = true

async function read() {
  if (busy.value || !props.canManage) return
  busy.value = true
  error.value = ''
  try {
    const result = await readSource(props.source.id, props.workspaceId)
    if (!active) return
    if (result.data.id !== props.source.id || !result.etag)
      throw new Error(translate('knowledge.detail.sourceRevisionIncomplete'))
    current.value = result.data
    etag.value = result.etag
  } catch (failure) {
    if (active)
      error.value =
        failure instanceof Error
          ? failure.message
          : translate('knowledge.detail.sourceVersionReadFailed')
  } finally {
    if (active) busy.value = false
  }
}

async function submit() {
  if (busy.value || !props.canManage || !etag.value || !confirmed.value) return
  busy.value = true
  error.value = ''
  try {
    const { data } = await api.request<SourceDeletionAccepted>(
      `/source-documents/${props.source.id}`,
      {
        method: 'DELETE',
        etag: etag.value,
        body: { excerptPolicy: 'remove_excerpts' },
        schema: 'SourceDeletionAccepted',
        ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
      }
    )
    if (!active) return
    receipt.value = data
    emit('deleted', data)
  } catch (failure) {
    if (active)
      error.value =
        failure instanceof Error
          ? failure.message
          : translate('knowledge.detail.deleteSourceFailed')
  } finally {
    if (active) busy.value = false
  }
}

function close() {
  if (busy.value) return
  emit('close')
}

onMounted(() => void read())
onBeforeUnmount(() => {
  active = false
})
</script>
