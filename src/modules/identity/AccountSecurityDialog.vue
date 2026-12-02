<template>
  <Dialog
    open
    class="w-[min(560px,calc(100vw-48px))]"
    labelledby="account-security-title"
    @dismiss="emit('close')"
  >
    <header class="flex items-start justify-between gap-4 border-b border-border pb-4">
      <div class="min-w-0">
        <h2
          id="account-security-title"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
        >
          个人设置与安全
        </h2>
        <p class="mt-1 truncate font-mono text-xs text-muted-foreground">
          {{ session.me?.user.id }}
        </p>
      </div>
      <Button variant="outline" size="sm" :disabled="busy" @click="emit('close')">关闭</Button>
    </header>

    <div class="max-h-[75vh] space-y-6 overflow-y-auto py-4">
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <Alert v-if="notice" tone="info" role="status">{{ notice }}</Alert>

      <section class="space-y-3" aria-labelledby="profile-name-heading">
        <h3 id="profile-name-heading" class="text-sm font-semibold text-foreground">个人资料</h3>
        <form class="flex flex-wrap items-end gap-3" @submit.prevent="saveDisplayName">
          <div class="min-w-[220px] flex-1 space-y-1.5">
            <label :for="ids.displayName" class="block text-xs font-medium text-muted-foreground">
              显示名称
            </label>
            <Input
              :id="ids.displayName"
              v-model="displayName"
              maxlength="120"
              required
              :disabled="busy"
            />
          </div>
          <Button
            type="submit"
            size="sm"
            :disabled="
              busy || !displayName.trim() || displayName.trim() === session.me?.user.displayName
            "
          >
            保存显示名称
          </Button>
        </form>
      </section>

      <section class="space-y-3 border-t border-border pt-5" aria-labelledby="own-password-heading">
        <div>
          <h3 id="own-password-heading" class="text-sm font-semibold text-foreground">
            修改本地登录密码
          </h3>
          <p class="mt-0.5 text-xs text-muted-foreground">
            密码长度须为 12–128 位字符；修改成功后当前会话保持有效，并自动退出所有其他设备会话。
          </p>
        </div>
        <form class="space-y-3" @submit.prevent="changePassword">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div class="sm:col-span-2 space-y-1.5">
              <label
                :for="ids.currentPassword"
                class="block text-xs font-medium text-muted-foreground"
              >
                当前密码
              </label>
              <Input
                :id="ids.currentPassword"
                v-model="currentPassword"
                type="password"
                autocomplete="current-password"
                :disabled="busy"
                required
              />
            </div>
            <div class="space-y-1.5">
              <label :for="ids.newPassword" class="block text-xs font-medium text-muted-foreground">
                新密码（12–128 位）
              </label>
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
            </div>
            <div class="space-y-1.5">
              <label
                :for="ids.confirmPassword"
                class="block text-xs font-medium text-muted-foreground"
              >
                确认新密码
              </label>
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
            </div>
          </div>
          <Button type="submit" variant="outline" size="sm" :disabled="busy || !!passwordBlock">
            更新本地密码
          </Button>
        </form>
      </section>

      <section
        class="space-y-3 border-t border-border pt-5"
        aria-labelledby="session-revocations-heading"
      >
        <div>
          <h3 id="session-revocations-heading" class="text-sm font-semibold text-foreground">
            在线设备会话管理
          </h3>
          <p class="mt-0.5 text-xs text-muted-foreground">
            如果怀疑账号在其他设备上留有登录状态，可立即撤销其他或全部设备会话。
          </p>
        </div>
        <div class="space-y-1.5">
          <label :for="ids.revokeReason" class="block text-xs font-medium text-muted-foreground">
            撤销原因（可选说明）
          </label>
          <Input
            :id="ids.revokeReason"
            v-model="revokeReason"
            maxlength="200"
            placeholder="例如：清理旧设备登录状态"
            :disabled="busy"
          />
        </div>
        <div class="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" :disabled="busy" @click="revokeSessions(false)">
            退出其他设备
          </Button>
          <template v-if="confirmAll">
            <Button variant="destructive" size="sm" :disabled="busy" @click="revokeSessions(true)">
              确认退出全部设备（含本机）
            </Button>
            <Button variant="ghost" size="sm" :disabled="busy" @click="confirmAll = false">
              取消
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
            退出全部设备
          </Button>
        </div>
      </section>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import type { LocalCredentialStatus, Me, SessionRevocationResult } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'
import { api } from '../shared/api'
import { useSession } from './session'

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
const revokeReason = ref('用户主动下线设备')
const confirmAll = ref(false)
const busy = ref(false)
const error = ref('')
const notice = ref('')

const passwordBlock = computed(() => {
  if (!currentPassword.value || !newPassword.value || !confirmPassword.value)
    return '请填写当前密码与两次新密码'
  if (newPassword.value.length < 12 || newPassword.value.length > 128)
    return '新密码长度需在 12 到 128 位之间'
  if (newPassword.value !== confirmPassword.value) return '两次输入的新密码不一致'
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
    notice.value = '显示名称已更新。'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '显示名称保存失败'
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
    notice.value = '本地密码已修改，其他设备会话已撤销。'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '修改本地密码失败'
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
    const reason = revokeReason.value.trim() || (includeCurrent ? '退出全部设备' : '退出其他设备')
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
    notice.value = `已撤销 ${data.revokedCount} 个其他设备会话。`
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '撤销设备会话失败'
  } finally {
    busy.value = false
  }
}
</script>
