<template>
  <Dialog
    open
    :trigger="trigger"
    class="w-[min(560px,calc(100vw-48px))]"
    labelledby="account-security-title"
    @dismiss="emit('close')"
  >
    <header class="flex items-start justify-between gap-4 border-b border-border pb-4">
      <div class="min-w-0">
        <DialogTitle
          as="h2"
          id="account-security-title"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
        >
          {{ translate('identity.personalSecurity') }}
        </DialogTitle>
        <p class="mt-1 truncate font-mono text-xs text-muted-foreground">
          {{ session.me?.user.id }}
        </p>
      </div>
      <Button variant="outline" size="sm" :disabled="busy" @click="emit('close')">
        {{ translate('identity.close') }}
      </Button>
    </header>

    <div class="space-y-6 py-4">
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <Alert v-if="notice" tone="info" role="status">{{ notice }}</Alert>

      <section class="space-y-3" aria-labelledby="profile-name-heading">
        <h3 id="profile-name-heading" class="text-sm font-semibold text-foreground">
          {{ translate('identity.profile') }}
        </h3>
        <form class="flex flex-wrap items-end gap-3" @submit.prevent="saveDisplayName">
          <FormField
            class="min-w-[220px] flex-1 space-y-1.5"
            :id="ids.displayName"
            :label="translate('identity.displayName')"
          >
            <Input
              :id="ids.displayName"
              v-model="displayName"
              autocomplete="name"
              maxlength="120"
              required
              :disabled="busy"
            />
          </FormField>
          <Button
            type="submit"
            size="sm"
            :disabled="
              busy || !displayName.trim() || displayName.trim() === session.me?.user.displayName
            "
          >
            {{ translate('identity.saveDisplayName') }}
          </Button>
        </form>
      </section>

      <section class="space-y-3 border-t border-border pt-5" aria-labelledby="own-password-heading">
        <div>
          <h3 id="own-password-heading" class="text-sm font-semibold text-foreground">
            {{ translate('identity.changePassword') }}
          </h3>
          <p class="mt-0.5 text-xs text-muted-foreground">
            {{ translate('identity.passwordPolicy') }}
          </p>
        </div>
        <form class="space-y-3" @submit.prevent="changePassword">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField
              class="sm:col-span-2 space-y-1.5"
              :id="ids.currentPassword"
              :label="translate('identity.currentPassword')"
            >
              <Input
                :id="ids.currentPassword"
                v-model="currentPassword"
                type="password"
                autocomplete="current-password"
                :disabled="busy"
                required
              />
            </FormField>
            <FormField
              class="space-y-1.5"
              :id="ids.newPassword"
              :label="translate('identity.newPassword')"
            >
              <Input
                :id="ids.newPassword"
                v-model="newPassword"
                type="password"
                autocomplete="new-password"
                minlength="12"
                maxlength="128"
                :disabled="busy"
                required
              />
            </FormField>
            <FormField
              class="space-y-1.5"
              :id="ids.confirmPassword"
              :label="translate('identity.confirmPassword')"
            >
              <Input
                :id="ids.confirmPassword"
                v-model="confirmPassword"
                type="password"
                autocomplete="new-password"
                minlength="12"
                maxlength="128"
                :disabled="busy"
                required
              />
            </FormField>
          </div>
          <Button type="submit" variant="outline" size="sm" :disabled="busy || !!passwordBlock">
            {{ translate('identity.updatePassword') }}
          </Button>
        </form>
      </section>

      <section
        class="space-y-3 border-t border-border pt-5"
        aria-labelledby="session-revocations-heading"
      >
        <div>
          <h3 id="session-revocations-heading" class="text-sm font-semibold text-foreground">
            {{ translate('identity.onlineSessions') }}
          </h3>
          <p class="mt-0.5 text-xs text-muted-foreground">
            {{ translate('identity.onlineSessionsHint') }}
          </p>
        </div>
        <FormField
          class="space-y-1.5"
          :id="ids.revokeReason"
          :label="translate('identity.revokeReason')"
        >
          <Input
            :id="ids.revokeReason"
            v-model="revokeReason"
            maxlength="200"
            :placeholder="translate('identity.revokeReasonPlaceholder')"
            :disabled="busy"
          />
        </FormField>
        <div class="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" :disabled="busy" @click="revokeSessions(false)">
            {{ translate('identity.signOutOtherDevices') }}
          </Button>
          <template v-if="confirmAll">
            <Button variant="destructive" size="sm" :disabled="busy" @click="revokeSessions(true)">
              {{ translate('identity.confirmSignOutAll') }}
            </Button>
            <Button variant="ghost" size="sm" :disabled="busy" @click="confirmAll = false">
              {{ translate('identity.cancel') }}
            </Button>
          </template>
          <Button
            v-else
            variant="ghost"
            size="sm"
            class="text-destructive hover:bg-destructive/10 hover:text-destructive"
            :disabled="busy"
            @click="confirmAll = true"
          >
            {{ translate('identity.signOutAll') }}
          </Button>
        </div>
      </section>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import FormField from '@/components/ui/FormField.vue'
import { computed, ref, useId } from 'vue'
import type { LocalCredentialStatus, Me, SessionRevocationResult } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'
import { api } from '../shared/api'
import { useSession } from './session'
import { translate } from './messages'

defineProps<{ trigger?: HTMLElement | null }>()
const emit = defineEmits<{ close: [] }>()
const session = useSession()

const ids = {
  displayName: useId(),
  currentPassword: useId(),
  newPassword: useId(),
  confirmPassword: useId(),
  revokeReason: useId(),
}

const displayName = ref(session.me?.user.displayName ?? '')
const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const revokeReason = ref(translate('用户主动下线设备'))
const confirmAll = ref(false)
const busy = ref(false)
const error = ref('')
const notice = ref('')

const passwordBlock = computed(() => {
  if (!currentPassword.value || !newPassword.value || !confirmPassword.value)
    return translate('identity.passwordFieldsRequired')
  if (newPassword.value.length < 12 || newPassword.value.length > 128)
    return translate('identity.passwordLength')
  if (newPassword.value !== confirmPassword.value) return translate('identity.passwordMismatch')
  return ''
})

async function saveDisplayName() {
  const nextName = displayName.value.trim()
  if (busy.value || !nextName) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const { data } = await api.request<Me>('/me', {
      method: 'PATCH',
      body: { displayName: nextName },
      schema: 'Me',
    })
    session.me = data
    displayName.value = data.user.displayName
    notice.value = translate('identity.displayNameUpdated')
  } catch (failure) {
    error.value =
      failure instanceof Error ? failure.message : translate('identity.displayNameSaveFailed')
  } finally {
    busy.value = false
  }
}

async function changePassword() {
  if (busy.value || passwordBlock.value) {
    if (passwordBlock.value) error.value = passwordBlock.value
    return
  }
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await api.request<LocalCredentialStatus>('/me/local-login', {
      method: 'PUT',
      body: {
        currentPassword: currentPassword.value,
        newPassword: newPassword.value,
      },
      schema: 'LocalCredentialStatus',
    })
    currentPassword.value = ''
    newPassword.value = ''
    confirmPassword.value = ''
    notice.value = translate('identity.localPasswordUpdated')
  } catch (failure) {
    error.value =
      failure instanceof Error ? failure.message : translate('identity.localPasswordUpdateFailed')
  } finally {
    busy.value = false
  }
}

async function revokeSessions(includeCurrent: boolean) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const reason =
      revokeReason.value.trim() ||
      translate(includeCurrent ? 'identity.signOutAllReason' : 'identity.signOutOtherReason')
    const { data } = await api.request<SessionRevocationResult>('/auth/session-revocations', {
      method: 'POST',
      body: { includeCurrent, reason },
      idempotencyKey: crypto.randomUUID(),
      schema: 'SessionRevocationResult',
    })
    confirmAll.value = false
    if (data.currentSessionRevoked) {
      await session.restore()
      emit('close')
      return
    }
    notice.value = translate('identity.sessionsRevoked', { count: data.revokedCount })
  } catch (failure) {
    error.value =
      failure instanceof Error ? failure.message : translate('identity.sessionsRevokeFailed')
  } finally {
    busy.value = false
  }
}
</script>
