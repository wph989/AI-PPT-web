<template>
  <form class="local-login-form" @submit.prevent="submit">
    <label for="local-login-name">登录账号</label>
    <ElInput
      id="local-login-name"
      v-model="loginName"
      autocomplete="username"
      maxlength="80"
      :disabled="session.busy"
    />
    <label for="local-login-password">密码</label>
    <ElInput
      id="local-login-password"
      v-model="password"
      type="password"
      autocomplete="current-password"
      maxlength="128"
      show-password
      :disabled="session.busy"
    />
    <ElButton
      native-type="submit"
      type="primary"
      size="large"
      :loading="session.busy"
      :disabled="!loginName.trim() || !password"
      >登录</ElButton
    >
    <p class="login-account-note">使用管理员设置的账号和独立本地密码。</p>
  </form>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { ElButton, ElInput } from 'element-plus'
import { useSession } from './session'
const session = useSession(),
  loginName = ref(''),
  password = ref('')
async function submit() {
  await session.loginLocal(loginName.value.trim(), password.value)
  // 密码只留在当前表单，提交后清除；不写入浏览器草稿或原请求恢复记录。
  password.value = ''
}
</script>
<style scoped>
.local-login-form {
  display: grid;
  gap: 12px;
  margin: 28px 0 18px;
}
.local-login-form label {
  font-size: 15px;
  font-weight: 600;
}
.local-login-form :deep(.el-input__wrapper) {
  min-height: 40px;
}
.local-login-form :deep(.el-input__inner) {
  font-size: 16px;
}
.local-login-form .el-button {
  width: 100%;
  margin-top: 8px;
}
</style>
