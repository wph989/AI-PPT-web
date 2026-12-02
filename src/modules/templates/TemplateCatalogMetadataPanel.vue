<template>
  <form class="mt-5 max-w-2xl space-y-4" aria-label="模板目录信息" @submit.prevent="save">
    <div>
      <h3 class="text-sm font-semibold text-foreground">目录信息</h3>
      <p class="mt-0.5 text-sm text-muted-foreground">填写用途与风格，便于在模板库中筛选。</p>
    </div>
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div class="space-y-1.5">
        <label :for="purposeId" class="block text-sm font-medium text-foreground">用途</label>
        <Input
          :id="purposeId"
          v-model="draft.purpose"
          maxlength="120"
          placeholder="例如：季度汇报"
          :disabled="disabled"
        />
      </div>
      <div class="space-y-1.5">
        <label :for="styleId" class="block text-sm font-medium text-foreground">风格</label>
        <Input
          :id="styleId"
          v-model="draft.style"
          maxlength="120"
          placeholder="例如：简洁商务"
          :disabled="disabled"
        />
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <Button type="submit" size="sm" :disabled="disabled || !dirty">保存目录信息</Button>
      <Button
        v-if="dirty && !pending && !conflict"
        variant="outline"
        size="sm"
        :disabled="busy"
        @click="restore"
      >
        撤销填写
      </Button>
      <Button
        v-if="pending"
        variant="secondary"
        size="sm"
        :disabled="busy || blocked || !canManage"
        @click="reconcile"
      >
        核对目录保存结果
      </Button>
      <Button v-if="conflict" variant="outline" size="sm" :disabled="busy" @click="restore">
        使用最新目录信息
      </Button>
    </div>
    <p v-if="!canManage" class="text-xs text-muted-foreground">
      需要模板管理权限以及创建者或团队管理员资格。
    </p>
    <p v-if="dirty && !pending && !conflict" class="text-xs text-[var(--status-warning-fg)]">
      填写尚未保存。保存或撤销后，才能返回列表、打开预览或进行其他模板操作。
    </p>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
  </form>
</template>
<script setup lang="ts">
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
  notice.value = '目录信息已保存。'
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
      error.value = failure instanceof Error ? failure.message : '目录信息保存失败'
      if (!pending.value) error.value += '；本地恢复记录无法保存，请检查浏览器存储。'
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
      notice.value = '本次填写尚未保存，可以再次保存。'
      emit('updated', data)
    } else {
      clearPending()
      conflict.value = true
      error.value = `目录已更新：用途“${current.purpose || '未填写'}”，风格“${current.style || '未填写'}”。请使用最新信息后重新填写。`
      emit('updated', data)
    }
  } catch (failure) {
    if (!active || request !== epoch) return
    if (isAccessDenied(failure)) {
      restore()
      emit('denied')
    } else error.value = failure instanceof Error ? failure.message : '保存结果核对失败，请重试'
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
      throw new Error('目录保存恢复记录无效')
    pending.value = command
    draft.value = { ...command.body }
    notice.value = '发现待核对的目录保存，请先核对原结果。'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '目录恢复失败'
  }
})
onBeforeUnmount(() => {
  active = false
  epoch++
  emit('pending', false)
})
</script>
