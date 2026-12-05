<template>
  <form class="grid gap-4 w-full" @submit.prevent="submit">
    <FormField id="local-login-name" :label="translate('login.accountLabel')">
      <Input
        id="local-login-name"
        name="username"
        v-model="loginName"
        autocomplete="username"
        autocapitalize="none"
        autocorrect="off"
        :spellcheck="false"
        :maxlength="80"
        :disabled="session.busy"
        :placeholder="translate('login.accountPlaceholder')"
      />
    </FormField>
    <FormField id="local-login-password" :label="translate('login.passwordLabel')">
      <Input
        id="local-login-password"
        name="password"
        v-model="password"
        type="password"
        autocomplete="current-password"
        :maxlength="128"
        show-password
        :disabled="session.busy"
        :placeholder="translate('login.passwordPlaceholder')"
      />
    </FormField>
    <Button
      type="submit"
      size="lg"
      class="w-full mt-1"
      :loading="session.busy"
      :disabled="!loginName.trim() || !password"
    >
      {{ translate('login.localSubmit') }}
    </Button>
    <p class="text-supporting text-muted-foreground">{{ translate('login.localHint') }}</p>
  </form>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import Button from '@/components/ui/Button.vue'
import FormField from '@/components/ui/FormField.vue'
import Input from '@/components/ui/Input.vue'
import { useLocale } from '@/modules/i18n'
import { useSession } from './session'

const session = useSession()
const { translate } = useLocale()
const loginName = ref('')
const password = ref('')

async function submit() {
  await session.loginLocal(loginName.value.trim(), password.value)
  // 密码只留在当前表单，提交后清除；不写入浏览器草稿或原请求恢复记录。
  password.value = ''
}
</script>
