<template>
  <SurfaceCard
    as="article"
    class="search-credentials design-card"
    aria-labelledby="search-credentials-heading"
  >
    <header>
      <div>
        <h2 id="search-credentials-heading" tabindex="-1">联网搜索</h2>
        <p>管理 Brave 网页和图片搜索服务。文稿是否联网仍由每份文稿的来源设置决定。</p>
      </div>
      <span v-if="current" class="revision">版本 {{ current.revision }}</span>
    </header>
    <p v-if="error" class="failure" role="alert">{{ error }}</p>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <p v-if="busy && !current" role="status">正在读取搜索配置…</p>
    <template v-if="current">
      <p class="saved-status">
        当前服务：{{ current.enabled ? '已启用' : '已停用' }} · 凭证：{{
          current.configured ? `已配置${current.hint ? `（${current.hint}）` : ''}` : '未配置'
        }}
      </p>
      <form @submit.prevent="save">
        <fieldset :disabled="busy || !canManage || !etag || unknown || stale">
          <legend class="sr-only">Brave 搜索配置</legend>
          <label class="check-row"
            ><input v-model="enabled" type="checkbox" />启用 Brave 搜索</label
          >
          <label class="credential-field">
            <span>替换 API 密钥</span>
            <input
              v-model="apiKey"
              type="password"
              autocomplete="new-password"
              maxlength="1000"
              :disabled="clearKey"
              aria-describedby="search-key-help"
            />
          </label>
          <p id="search-key-help">留空保留现有凭证。密钥保存后不回显，也不保存在浏览器中。</p>
          <label v-if="current.configured" class="check-row">
            <input v-model="clearKey" type="checkbox" @change="apiKey = ''" />清除现有凭证
          </label>
        </fieldset>
        <div class="row-actions">
          <ElButton
            v-if="canManage"
            class="primary"
            :disabled="busy || !etag || unknown || stale"
            native-type="submit"
            type="primary"
          >
            保存搜索配置
          </ElButton>
          <ElButton native-type="button" :disabled="busy" @click="load">
            {{ unknown ? '核对搜索配置' : '读取搜索配置' }}
          </ElButton>
          <span v-if="!canManage">当前账号可查看配置，修改需运行管理权限。</span>
        </div>
      </form>
    </template>
    <ElButton v-else-if="!busy" @click="load" native-type="button">重试读取搜索配置</ElButton>
  </SurfaceCard>
</template>
<script setup lang="ts">
import SurfaceCard from '../ui/SurfaceCard.vue'
import { ElButton } from 'element-plus'

import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { SearchCredential, SearchCredentialPatch } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'

const session = useSession()
const canRead = computed(() => !!session.me?.platformActions.includes('runtime.read'))
const canManage = computed(() => !!session.me?.platformActions.includes('runtime.manage'))
const current = shallowRef<SearchCredential | null>(null)
const etag = ref<string | null>(null),
  enabled = ref(false),
  apiKey = ref(''),
  clearKey = ref(false),
  busy = ref(false),
  unknown = ref(false),
  stale = ref(false),
  error = ref(''),
  notice = ref('')
let epoch = 0
const path = '/search/providers/brave'
function reset() {
  epoch++
  current.value = null
  etag.value = null
  apiKey.value = ''
  clearKey.value = false
  enabled.value = false
  busy.value = false
  unknown.value = false
  stale.value = false
  error.value = ''
  notice.value = ''
}
async function load() {
  if (!canRead.value || busy.value) return
  const requestEpoch = epoch
  busy.value = true
  error.value = ''
  try {
    const result = await api.request<SearchCredential>(path, { schema: 'SearchCredential' })
    if (requestEpoch !== epoch || !canRead.value) return
    const wasUnknown = unknown.value
    if (!current.value) enabled.value = result.data.enabled
    current.value = result.data
    etag.value = result.etag
    unknown.value = false
    stale.value = false
    notice.value = wasUnknown
      ? '已读取当前搜索配置。密钥不回显，无法据此确认上次替换是否成功；如需替换，请重新输入并保存。'
      : '已读取当前搜索配置。未保存的启停选择已保留。'
    if (!result.etag) error.value = '搜索配置缺少保存版本，请重新读取后再修改。'
  } catch (value) {
    if (requestEpoch !== epoch) return
    if (value instanceof ApiError && [401, 403].includes(value.status)) reset()
    else etag.value = null
    error.value = value instanceof Error ? value.message : '搜索配置读取失败，请重试。'
  } finally {
    if (requestEpoch === epoch) busy.value = false
  }
}
async function save() {
  if (
    !canRead.value ||
    !canManage.value ||
    busy.value ||
    !etag.value ||
    unknown.value ||
    stale.value
  )
    return
  if (apiKey.value && (!apiKey.value.trim() || /[\p{Cc}]/u.test(apiKey.value))) {
    error.value = '密钥不能为空白或包含控制字符。'
    return
  }
  const body: SearchCredentialPatch = {
    enabled: enabled.value,
    ...(clearKey.value ? { apiKey: null } : apiKey.value ? { apiKey: apiKey.value } : {}),
  }
  const requestEpoch = epoch
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await api.request<SearchCredential>(path, {
      method: 'PATCH',
      schema: 'SearchCredential',
      etag: etag.value,
      body,
    })
    if (requestEpoch !== epoch || !canManage.value) return
    current.value = result.data
    etag.value = result.etag
    enabled.value = result.data.enabled
    clearKey.value = false
    notice.value = '搜索配置已保存。'
  } catch (value) {
    if (requestEpoch !== epoch) return
    if (value instanceof ApiError && [401, 403].includes(value.status)) reset()
    else if (
      value instanceof ApiError &&
      value.status < 500 &&
      ![408, 429].includes(value.status)
    ) {
      stale.value = value.status === 412
      error.value = stale.value
        ? '搜索配置已更新，请读取当前配置后比较并重新输入密钥。'
        : value.message
      return
    } else unknown.value = true
    error.value = unknown.value
      ? '搜索配置保存结果尚未确认，请先核对，不会自动重新发送密钥。'
      : '当前没有修改搜索配置的权限。'
  } finally {
    // 密钥只存在于本次请求内存，失败也不落盘；核对只能读脱敏状态，不能冒充密钥匹配证明。
    if (requestEpoch === epoch) {
      apiKey.value = ''
      busy.value = false
    }
  }
}
watch(
  () => [session.me?.user.id, canRead.value, canManage.value],
  () => {
    reset()
    if (canRead.value) void load()
  },
  { flush: 'sync' }
)
onMounted(load)
onBeforeUnmount(reset)
</script>
<style scoped>
.search-credentials {
  margin-bottom: 16px;
}
header {
  display: flex;
  justify-content: space-between;
  align-items: start;
  gap: 20px;
}
p {
  color: #52647d;
  font-size: 15px;
  line-height: 1.7;
}
.revision {
  background: #eef3ff;
  color: #3157d5;
  padding: 3px 8px;
  border-radius: 5px;
  white-space: nowrap;
}
fieldset {
  border: 0;
  padding: 0;
  margin: 16px 0;
}
.check-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.credential-field {
  display: grid;
  gap: 8px;
  margin-top: 16px;
  max-width: 520px;
}
.row-actions {
  flex-wrap: wrap;
}
.failure,
.notice {
  padding: 12px 16px;
  background: #eef4ff;
  border-radius: 8px;
}
.failure {
  background: #fff1ef;
  color: #9b2c26;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
