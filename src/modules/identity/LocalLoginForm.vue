<template>
  <form class="grid gap-4 w-full" @submit.prevent="submit">
    <div class="grid gap-1.5">
      <label for="local-login-name" class="text-sm font-medium text-foreground">登录账号</label>
      <Input
        id="local-login-name"
        v-model="loginName"
        autocomplete="username"
        :maxlength="80"
        :disabled="session.busy"
        placeholder="输入账号名称"
      />
    </div>
    <div class="grid gap-1.5">
      <label for="local-login-password" class="text-sm font-medium text-foreground">密码</label>
      <Input
        id="local-login-password"
        v-model="password"
        type="password"
        autocomplete="current-password"
        :maxlength="128"
        show-password
        :disabled="session.busy"
        placeholder="输入独立密码"
      />
    </div>
    <Button
      type="submit"
      size="lg"
      class="w-full mt-1"
      :loading="session.busy"
      :disabled="!loginName.trim() || !password"
    >
      登录
    </Button>
    <p class="text-xs text-muted-foreground">使用管理员设置的账号和独立本地密码。</p>
  </form>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import { useSession } from './session'

const session = useSession()
const loginName = ref('')
const password = ref('')

async function submit() {
  await session.loginLocal(loginName.value.trim(), password.value)
  // 密码只留在当前表单，提交后清除；不写入浏览器草稿或原请求恢复记录。
  password.value = ''
}
</script>
