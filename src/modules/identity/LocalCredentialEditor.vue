<template>
  <Sheet
    class="max-w-[min(620px,calc(100vw-80px))]"
    labelledby="credential-editor-title"
    :aria-busy="busy"
    @dismiss="close"
  >
    <div class="space-y-5">
      <header class="flex items-center justify-between gap-4 border-b border-border pb-4">
        <DialogTitle
          as="h3"
          id="credential-editor-title"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
        >
          {{
            translate(userId ? 'identity.credentialSettings' : 'identity.createLocalAccountTitle')
          }}
        </DialogTitle>
        <Button
          variant="ghost"
          size="icon-sm"
          :aria-label="translate('identity.close')"
          :disabled="!!closeReason"
          :title="closeReason || undefined"
          @click="close"
        >
          <X class="size-4" aria-hidden="true" />
        </Button>
      </header>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <Alert v-if="unknown" tone="warning" role="status">
        {{
          userId
            ? translate('identity.updateRequestUnconfirmed')
            : translate('identity.createRequestUnconfirmed')
        }}
      </Alert>
      <Button
        v-if="userId && (unknown || !loaded)"
        variant="outline"
        size="sm"
        :disabled="busy"
        @click="read"
      >
        {{
          unknown
            ? translate('identity.verifyLoginSettings')
            : translate('identity.reloadLoginSettings')
        }}
      </Button>
      <form class="space-y-4" @submit.prevent="save">
        <FormField v-if="!userId" :id="displayNameId" :label="translate('identity.name')">
          <template #default="{ describedBy }">
            <Input
              :id="displayNameId"
              v-model="displayName"
              :aria-describedby="describedBy"
              maxlength="80"
              :disabled="busy || unknown"
            />
          </template>
        </FormField>
        <FormField
          :id="loginNameId"
          :label="translate('identity.loginAccount')"
          :description="translate('identity.loginAccountPolicy')"
        >
          <template #default="{ describedBy }">
            <Input
              :id="loginNameId"
              v-model="loginName"
              :aria-describedby="describedBy"
              autocomplete="off"
              maxlength="80"
              :disabled="busy || unknown"
            />
          </template>
        </FormField>
        <FormField
          :id="passwordId"
          :label="translate(userId ? 'identity.setNewPassword' : 'identity.password')"
          :description="
            translate(userId ? 'identity.passwordKeepHint' : 'identity.passwordRoleHint')
          "
        >
          <template #default="{ describedBy }">
            <Input
              :id="passwordId"
              v-model="password"
              :aria-describedby="describedBy"
              type="password"
              show-password
              autocomplete="new-password"
              maxlength="128"
              :disabled="busy || unknown"
            />
          </template>
        </FormField>
        <Checkbox v-if="userId" v-model="enabled" :disabled="busy || unknown">
          {{ translate('identity.enableLocalLogin') }}
        </Checkbox>
        <p v-if="userId" class="text-xs leading-relaxed text-muted-foreground">
          {{ translate('identity.localLoginNotice') }}
        </p>
        <div class="pt-1">
          <Button type="submit" :disabled="!!submitReason" :title="submitReason || undefined">
            {{
              unknown && !userId
                ? translate('identity.retryOriginalCreate')
                : userId
                  ? translate('identity.saveLoginSettings')
                  : translate('identity.createAccount')
            }}
          </Button>
        </div>
      </form>
    </div>
  </Sheet>
</template>
<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { computed, onMounted, ref, useId } from 'vue'
import type { LocalCredentialStatus, PlatformUserStatus } from '@aippt/protocol/types'
import { X } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import FormField from '@/components/ui/FormField.vue'
import Input from '@/components/ui/Input.vue'
import Sheet from '@/components/ui/Sheet.vue'
import { api, ApiError, isOutcomeUnknown } from '../shared/api'
import { translate } from './messages'

/**
 * 创建本地账号，或修改已有账号的本地登录设置（登录账号、密码、是否启用）。
 * 密码只留在这个表单里，不进入任何持久草稿。
 */
const props = defineProps<{
  /** 要修改登录设置的账号；不提供时创建新的本地账号。 */
  userId?: string
}>()
const emit = defineEmits<{ close: []; changed: [] }>()
const displayNameId = useId(),
  loginNameId = useId(),
  passwordId = useId()
const busy = ref(false),
  /** 保存没有确定的答复：冻结表单，先核对（修改）或用同一请求重试（创建）。 */
  unknown = ref(false),
  error = ref(''),
  loaded = ref(false)
const loginName = ref(''),
  displayName = ref(''),
  password = ref(''),
  enabled = ref(true)
let etag: string | null = null,
  createKey: string | null = null

/** 表单内容不能提交的原因；可以提交时为空。 */
const invalidReason = computed(() => {
  if (!props.userId && !displayName.value.trim()) return translate('identity.fillName')
  if (!/^[a-z0-9][a-z0-9._@-]{2,79}$/i.test(loginName.value))
    return translate('identity.invalidLoginAccount')
  // 修改时密码留空表示保留当前密码。
  if (props.userId && !password.value) return ''
  return password.value.length >= 12 ? '' : translate('identity.invalidPassword')
})
const submitReason = computed(() => {
  if (props.userId && !loaded.value) return translate('identity.readLoginSettingsFirst')
  if (props.userId && unknown.value) return translate('identity.loginSettingsUnknown')
  return invalidReason.value
})
const closeReason = computed(() => {
  if (busy.value) return translate('identity.processingCloseReason')
  if (!unknown.value) return ''
  // 结果未确认时留住内存里的原请求和密码：关掉就丢了用同一请求核对所需的内容。
  return props.userId
    ? translate('identity.loginSettingsUnknown')
    : translate('identity.createRequestUnconfirmed')
})
function close() {
  if (closeReason.value) return
  password.value = ''
  emit('close')
}
async function read() {
  if (!props.userId || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const response = await api.request<LocalCredentialStatus>(
      `/platform/users/${props.userId}/local-login`,
      { schema: 'LocalCredentialStatus' }
    )
    loginName.value = response.data.loginName ?? ''
    enabled.value = response.data.enabled
    etag = response.etag
    loaded.value = true
    unknown.value = false
    password.value = ''
  } catch (failure) {
    error.value =
      failure instanceof Error ? failure.message : translate('identity.loginSettingsReadFailed')
  } finally {
    busy.value = false
  }
}
async function save() {
  if (submitReason.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (props.userId) {
      if (!etag) throw new Error(translate('identity.readLoginSettingsFirst'))
      await api.request<LocalCredentialStatus>(`/platform/users/${props.userId}/local-login`, {
        method: 'PUT',
        schema: 'LocalCredentialStatus',
        etag,
        body: {
          loginName: loginName.value,
          enabled: enabled.value,
          ...(password.value ? { password: password.value } : {}),
        },
      })
    } else {
      createKey ??= crypto.randomUUID()
      await api.request<PlatformUserStatus>('/platform/users', {
        method: 'POST',
        schema: 'PlatformUserStatus',
        idempotencyKey: createKey,
        body: {
          loginName: loginName.value,
          displayName: displayName.value.trim(),
          password: password.value,
        },
      })
    }
    password.value = ''
    // 会话和账号列表由页面在收到 changed 后统一重读。
    emit('changed')
    emit('close')
  } catch (failure) {
    error.value =
      failure instanceof Error ? failure.message : translate('identity.saveLoginSettingsFailed')
    // 没有确定答复时冻结表单；版本冲突（412）同样先读回当前设置，不在过期内容上继续改。
    unknown.value =
      isOutcomeUnknown(failure) || (failure instanceof ApiError && failure.status === 412)
    // 被明确拒绝的创建改完内容后是一次新的请求，不能沿用原来的幂等键。
    if (!unknown.value) createKey = null
  } finally {
    busy.value = false
  }
}
onMounted(read)
</script>
