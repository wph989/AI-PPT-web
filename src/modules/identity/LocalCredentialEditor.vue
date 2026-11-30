<template>
  <EditorDrawer
    class="credential-editor"
    labelledby="credential-editor-title"
    size="min(620px, calc(100vw - 80px))"
    :aria-busy="busy"
    @dismiss="close"
  >
    <header class="editor-topline">
      <h3 id="credential-editor-title" tabindex="-1">
        {{ userId ? '本地登录设置' : '创建本地账号' }}
      </h3>
      <ElButton
        aria-label="关闭"
        :disabled="!!closeReason"
        :title="closeReason || undefined"
        native-type="button"
        @click="close"
      >
        <AppIcon name="close" />
      </ElButton>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="unknown" class="design-notice" role="status">
      {{
        userId
          ? '保存结果尚未确认。请先核对登录设置。'
          : '创建结果尚未确认。请重试原创建请求完成核对。'
      }}
    </p>
    <ElButton v-if="userId && (unknown || !loaded)" :disabled="busy" @click="read">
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
      <div class="editor-actions">
        <ElButton
          native-type="submit"
          type="primary"
          :loading="busy"
          :disabled="!!submitReason"
          :title="submitReason || undefined"
          >{{
            unknown && !userId ? '重试原创建请求' : userId ? '保存登录设置' : '创建账号'
          }}</ElButton
        >
      </div>
    </form>
  </EditorDrawer>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElButton, ElCheckbox, ElInput } from 'element-plus'
import type { LocalCredentialStatus, PlatformUserStatus } from '@aippt/protocol/types'
import { api, ApiError, isOutcomeUnknown } from '../shared/api'
import AppIcon from '../ui/AppIcon.vue'
import EditorDrawer from '../ui/EditorDrawer.vue'

/**
 * 创建本地账号，或修改已有账号的本地登录设置（登录账号、密码、是否启用）。
 * 密码只留在这个表单里，不进入任何持久草稿。
 */
const props = defineProps<{
  /** 要修改登录设置的账号；不提供时创建新的本地账号。 */
  userId?: string
}>()
const emit = defineEmits<{ close: []; changed: [] }>()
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
  if (!props.userId && !displayName.value.trim()) return '请填写姓名'
  if (!/^[a-z0-9][a-z0-9._@-]{2,79}$/i.test(loginName.value))
    return '登录账号须为 3—80 位英文字母、数字、点、下划线、@ 或连字符'
  // 修改时密码留空表示保留当前密码。
  if (props.userId && !password.value) return ''
  return password.value.length >= 12 ? '' : '密码须为 12—128 个字符'
})
const submitReason = computed(() => {
  if (props.userId && !loaded.value) return '请先读取当前登录设置'
  if (props.userId && unknown.value) return '保存结果待核对，请先核对登录设置'
  return invalidReason.value
})
const closeReason = computed(() => {
  if (busy.value) return '正在处理，完成后才能关闭'
  if (!unknown.value) return ''
  // 结果未确认时留住内存里的原请求和密码：关掉就丢了用同一请求核对所需的内容。
  return props.userId ? '保存结果待核对，请先核对登录设置' : '创建结果待确认，请先重试原创建请求'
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
    error.value = failure instanceof Error ? failure.message : '读取本地登录设置失败'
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
    // 会话和账号列表由页面在收到 changed 后统一重读。
    emit('changed')
    emit('close')
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '保存本地登录设置失败'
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
</style>
