<template>
  <form
    class="mt-5 max-w-2xl space-y-4"
    :aria-label="translate('templates.detail.catalogForm')"
    @submit.prevent="save"
  >
    <div>
      <h3 class="text-sm font-semibold text-foreground">
        {{ translate('templates.detail.catalogDetails') }}
      </h3>
    </div>
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <FormField :id="purposeId" :label="translate('templates.detail.purpose')">
        <Input
          :id="purposeId"
          v-model="draft.purpose"
          maxlength="120"
          :placeholder="translate('templates.detail.purposeExample')"
          :disabled="disabled"
        />
      </FormField>
      <FormField :id="styleId" :label="translate('templates.detail.style')">
        <Input
          :id="styleId"
          v-model="draft.style"
          maxlength="120"
          :placeholder="translate('templates.detail.styleExample')"
          :disabled="disabled"
        />
      </FormField>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <Button type="submit" size="sm" :disabled="disabled || !dirty">{{
        translate('templates.detail.saveCatalog')
      }}</Button>
      <Button
        v-if="dirty && !pending && !conflict"
        variant="outline"
        size="sm"
        :disabled="busy"
        @click="restore"
      >
        {{ translate('templates.detail.discardCatalog') }}
      </Button>
      <Button
        v-if="pending"
        variant="secondary"
        size="sm"
        :disabled="busy || blocked || !canManage"
        @click="reconcile"
      >
        {{ translate('templates.detail.verifyCatalog') }}
      </Button>
      <Button v-if="conflict" variant="outline" size="sm" :disabled="busy" @click="restore">
        {{ translate('templates.detail.useLatestCatalog') }}
      </Button>
    </div>
    <p v-if="!canManage" class="text-xs text-muted-foreground">
      {{ translate('templates.detail.catalogPermission') }}
    </p>
    <p v-if="dirty && !pending && !conflict" class="text-xs text-[var(--status-warning-fg)]">
      {{ translate('templates.detail.catalogDirty') }}
    </p>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
  </form>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import type { Template, TemplateCatalogMetadata } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import { useSession } from '../identity/session'
import { api, isAccessDenied } from '../shared/api'
import { recoverySession } from '../shared/recovery-storage'
import { templateCatalogRecoveryKey } from './template-catalog-recovery'

/**
 * 模板在目录里的用途与风格。保存带修订号；请求正文先留在本机，
 * 响应丢失或刷新后只核对这一次保存，不覆盖其他窗口的修改。
 */
const props = defineProps<{
  template: Template
  workspaceId?: string
  canManage: boolean
  blocked: boolean
}>()
const emit = defineEmits<{ updated: [Template]; pending: [boolean]; denied: [] }>()
const owner = useSession().me?.user.id,
  purposeId = useId(),
  styleId = useId()
const storageKey = templateCatalogRecoveryKey(owner, props.workspaceId, props.template.id)
const metadata = (item: Template): TemplateCatalogMetadata =>
  item.catalogMetadata ?? { purpose: '', style: '' }
const draft = ref({ ...metadata(props.template) }),
  baseline = ref(props.template)
const busy = ref(false),
  error = ref(''),
  notice = ref(''),
  conflict = ref(false)
const pending = ref<{ body: TemplateCatalogMetadata; etag: string } | null>(null)
const dirty = computed(
  () =>
    draft.value.purpose !== metadata(baseline.value).purpose ||
    draft.value.style !== metadata(baseline.value).style
)
const disabled = computed(
  () => busy.value || !!pending.value || conflict.value || props.blocked || !props.canManage
)
let active = true,
  epoch = 0
watch(
  () => busy.value || !!pending.value || dirty.value,
  (value) => emit('pending', value),
  { flush: 'sync' }
)
watch(
  () => props.template,
  (item) => {
    if (!dirty.value && !pending.value) {
      baseline.value = item
      draft.value = { ...metadata(item) }
    }
  }
)
watch(
  () => props.canManage,
  (allowed) => {
    if (!allowed) {
      epoch++
      busy.value = false
      restore()
    }
  }
)
function clearPending() {
  recoverySession.removeItem(storageKey)
  pending.value = null
}
function restore() {
  clearPending()
  conflict.value = false
  baseline.value = props.template
  draft.value = { ...metadata(baseline.value) }
  error.value = ''
  notice.value = ''
}
function accepted(item: Template) {
  clearPending()
  baseline.value = item
  draft.value = { ...metadata(item) }
  conflict.value = false
  error.value = ''
  notice.value = translate('templates.detail.catalogSaved')
  emit('updated', item)
}
async function save() {
  if (disabled.value || !dirty.value) return
  const request = ++epoch
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    // 先保留确切正文与修订；刷新或响应丢失后只能核对这次保存，不能覆盖其他窗口的修改。
    const command = {
      body: { purpose: draft.value.purpose.trim(), style: draft.value.style.trim() },
      etag: `"${baseline.value.revision}"`,
    }
    recoverySession.setItem(storageKey, JSON.stringify(command))
    pending.value = command
    const { data } = await api.request<Template>(`/templates/${props.template.id}/catalog`, {
      method: 'PUT',
      body: command.body,
      etag: command.etag,
      schema: 'Template',
      workspaceId: props.workspaceId,
    })
    if (active && request === epoch) accepted(data)
  } catch (failure) {
    if (!active || request !== epoch) return
    if (isAccessDenied(failure)) {
      restore()
      emit('denied')
    } else {
      error.value =
        failure instanceof Error ? failure.message : translate('templates.detail.catalogSaveFailed')
      if (!pending.value) error.value += translate('templates.detail.recoveryWriteFailed')
    }
  } finally {
    if (request === epoch) busy.value = false
  }
}
async function reconcile() {
  if (busy.value || !pending.value || !props.canManage || props.blocked) return
  const request = ++epoch,
    command = pending.value
  busy.value = true
  error.value = ''
  try {
    const { data } = await api.request<Template>(`/templates/${props.template.id}`, {
      schema: 'Template',
      workspaceId: props.workspaceId,
    })
    if (!active || request !== epoch) return
    const current = metadata(data)
    if (current.purpose === command.body.purpose && current.style === command.body.style)
      accepted(data)
    else if (`"${data.revision}"` === command.etag) {
      clearPending()
      baseline.value = data
      notice.value = translate('templates.detail.unsavedRetry')
      emit('updated', data)
    } else {
      clearPending()
      conflict.value = true
      error.value = translate('templates.detail.catalogConflict', {
        purpose: current.purpose || translate('templates.detail.notSpecified'),
        style: current.style || translate('templates.detail.notSpecified'),
      })
      emit('updated', data)
    }
  } catch (failure) {
    if (!active || request !== epoch) return
    if (isAccessDenied(failure)) {
      restore()
      emit('denied')
    } else
      error.value =
        failure instanceof Error ? failure.message : translate('templates.detail.verifySaveFailed')
  } finally {
    if (request === epoch) busy.value = false
  }
}
onMounted(() => {
  try {
    const stored = recoverySession.getItem(storageKey)
    if (!stored || !props.canManage) return
    const command = JSON.parse(stored)
    if (
      publicValidator.check('TemplateCatalogMetadata', command.body).length ||
      !/^"[1-9]\d*"$/.test(command.etag)
    )
      throw new Error(translate('templates.detail.invalidCatalogRecovery'))
    pending.value = command
    draft.value = { ...command.body }
    notice.value = translate('templates.detail.verifyCatalogFirst')
  } catch (failure) {
    error.value =
      failure instanceof Error
        ? failure.message
        : translate('templates.detail.catalogRecoveryFailed')
  }
})
onBeforeUnmount(() => {
  active = false
  epoch++
  emit('pending', false)
})
</script>
