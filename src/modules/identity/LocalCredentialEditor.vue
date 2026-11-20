<template>
  <ElDrawer
    :model-value="true"
    :title="userId ? '本地登录设置' : '创建本地账号'"
    size="min(620px, calc(100vw - 80px))"
    :append-to-body="false"
    :close-on-click-modal="false"
    :before-close="close"
  >
    <p v-if="error" role="alert" class="error-banner">{{ error }}</p>
    <p v-if="unknown" role="status">
      {{
        userId
          ? '保存结果尚未确认。请先核对登录设置。'
          : '创建结果尚未确认。请重试原创建请求完成核对。'
      }}
    </p>
    <ElButton v-if="userId && (unknown || !loaded)" @click="verify" :disabled="busy">
      {{ unknown ? '核对登录设置' : '重新读取登录设置' }}
    </ElButton>
    <form class="credential-form" @submit.prevent="save">
      <label v-if="!userId"
        >姓名<ElInput v-model="displayName" maxlength="80" :disabled="busy || unknown"
      /></label>
      <label
        >登录账号<ElInput
          v-model="loginName"
          autocomplete="off"
          maxlength="80"
          :disabled="busy || unknown"
      /></label>
      <p class="muted">3—80位英文字母、数字、点、下划线、@或连字符，不区分大小写。</p>
      <label
        >{{ userId ? '设置新密码' : '密码'
        }}<ElInput
          v-model="password"
          type="password"
          show-password
          autocomplete="new-password"
          maxlength="128"
          :disabled="busy || unknown"
      /></label>
      <p class="muted">
        12—128个字符。{{ userId ? '留空保留当前密码。' : '创建后通过“分配角色”授予业务权限。' }}
      </p>
      <ElCheckbox v-if="userId" v-model="enabled" :disabled="busy || unknown"
        >启用本地登录</ElCheckbox
      >
      <p v-if="userId">
        此操作可恢复该用户的登录身份，并以该身份访问其资料。保存后现有登录会话将退出。
      </p>
      <div class="credential-actions">
        <ElButton @click="close" :disabled="busy || unknown">关闭</ElButton
        ><ElButton
          native-type="submit"
          type="primary"
          :loading="busy"
          :disabled="!valid || (unknown && !!userId) || (!!userId && !loaded)"
          >{{
            unknown && !userId ? '重试原创建请求' : userId ? '保存登录设置' : '创建账号'
          }}</ElButton
        >
      </div>
    </form>
  </ElDrawer>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElButton, ElCheckbox, ElDrawer, ElInput } from 'element-plus'
import type { LocalCredentialStatus, PlatformUserStatus } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from './session'
const props = defineProps<{ userId?: string }>(),
  emit = defineEmits<{ close: []; changed: [] }>()
const session = useSession(),
  busy = ref(false),
  unknown = ref(false),
  error = ref(''),
  loaded = ref(false)
const loginName = ref(''),
  displayName = ref(''),
  password = ref(''),
  enabled = ref(true)
let etag: string | null = null
let createKey: string | null = null
const valid = computed(
  () =>
    /^[a-z0-9][a-z0-9._@-]{2,79}$/i.test(loginName.value) &&
    (props.userId
      ? !password.value || password.value.length >= 12
      : password.value.length >= 12 && !!displayName.value.trim())
)
function close() {
  // 未确认时保留内存中的原请求和密码，防止关窗后丢失同键核对所需内容。
  if (!busy.value && !unknown.value) {
    password.value = ''
    emit('close')
  }
}
async function verify() {
  if (!props.userId) return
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
    error.value = failure instanceof Error ? failure.message : '读取本地登录设置失败'
  } finally {
    busy.value = false
  }
}
async function save() {
  if (!valid.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (props.userId) {
      if (!etag) throw new Error('请先读取当前登录设置')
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
    await session.restore()
    emit('changed')
    emit('close')
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '保存本地登录设置失败'
    // 密码不进入持久草稿；无确定回执时冻结表单，创建仍沿当前内存中的同一请求键核对。
    unknown.value =
      !(failure instanceof ApiError) || failure.status >= 500 || failure.status === 412
  } finally {
    busy.value = false
  }
}
onMounted(verify)
</script>
<style scoped>
.credential-form {
  display: grid;
  gap: 18px;
}
/* 字段标签采用纵向布局，保留组件库复选框的标签同行布局。 */
.credential-form > label:not(.el-checkbox) {
  display: grid;
  gap: 8px;
  font-size: 15px;
  font-weight: 600;
}
.credential-form .el-checkbox {
  display: inline-flex;
  gap: 0;
}
.credential-form .muted {
  margin-top: -8px;
  font-size: 15px;
}
.credential-form :deep(.el-input__inner) {
  font-size: 16px;
}
.credential-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 16px;
}
</style>
