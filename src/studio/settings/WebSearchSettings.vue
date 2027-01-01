<template>
  <section
    class="space-y-3 rounded-2xl border border-border bg-card p-4"
    aria-labelledby="brave-title"
  >
    <div class="flex items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <h3 id="brave-title" class="text-sm font-semibold">Brave Search API</h3>
        <CapabilityBadge v-if="credential" :tone="active ? 'emerald' : 'zinc'" dot>
          {{ status }}
        </CapabilityBadge>
        <span v-if="credential?.hint" class="text-xs text-muted-foreground">{{
          credential.hint
        }}</span>
      </div>
      <Switch
        v-if="credential && runtimeManage"
        v-model="enabled"
        :aria-label="isEn ? 'Enable Brave Search' : '启用 Brave Search'"
        :disabled="saving"
      />
    </div>
    <p class="text-xs leading-5 text-muted-foreground">
      {{
        isEn
          ? 'Also used by knowledge search and presentation sources. In general chat, users with search access can opt in for one message. Only keywords from their question go to Brave.'
          : '启用后，有搜索权限的用户可在通用对话中单次开启联网，只向 Brave 发送当次提问中的关键词。知识库检索和文稿网页来源也使用这项配置。'
      }}
    </p>
    <p v-if="loading" role="status" class="text-sm">{{ isEn ? 'Loading…' : '正在读取…' }}</p>
    <template v-else-if="credential">
      <form v-if="runtimeManage" @submit.prevent="save" class="space-y-2">
        <div class="flex items-center gap-2">
          <Input
            v-model="draft"
            :aria-label="isEn ? 'Brave Search API key' : 'Brave Search API 密钥'"
            type="password"
            size="sm"
            autocomplete="new-password"
            :disabled="saving"
            :placeholder="
              credential.configured
                ? isEn
                  ? 'Leave empty to keep the saved key'
                  : '留空沿用现有密钥'
                : isEn
                  ? 'Paste Brave Search API key…'
                  : '粘贴 Brave Search API 密钥…'
            "
          />
          <Button size="sm" variant="outline" type="submit" :disabled="saving || !canSave">
            {{ isEn ? 'Save credentials' : '保存凭证' }}
          </Button>
        </div>
        <p v-if="needsKey" class="text-xs text-muted-foreground" role="status">
          {{ isEn ? 'Enter a key to enable search.' : '启用联网搜索需要先填写密钥。' }}
        </p>
      </form>
      <p v-else class="text-xs text-muted-foreground">
        {{
          isEn
            ? 'Read only. A runtime administrator can update the key and enable search.'
            : '当前账号只能查看。请由有运行管理权限的管理员配置密钥并启用搜索。'
        }}
      </p>
    </template>
    <div
      v-if="error"
      role="alert"
      class="flex items-center justify-between gap-2 text-sm text-destructive"
    >
      {{ error }}
      <Button v-if="!credential" size="xs" variant="outline" @click="load()">
        {{ isEn ? 'Retry' : '重试' }}
      </Button>
    </div>
    <p v-else-if="notice" class="text-sm" role="status">{{ notice }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { SearchCredential } from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Switch from '@/components/ui/Switch.vue'
import { useLocale } from '@/modules/i18n'
import { usePlatformAccess } from '@/modules/settings/access'
import { api, ApiError, isAccessDenied } from '@/modules/shared/api'
import CapabilityBadge from '../components/CapabilityBadge.vue'

const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const { runtimeManage } = usePlatformAccess()
const path = '/search/providers/brave'
const credential = ref<SearchCredential>()
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const draft = ref('')
const enabled = ref(false)
const active = computed(() => credential.value?.configured && credential.value.enabled)
const status = computed(() => {
  if (!credential.value?.configured) return isEn.value ? 'Not configured' : '未配置'
  if (!active.value) return isEn.value ? 'Disabled' : '已关闭'
  return isEn.value ? 'Enabled' : '已启用'
})
const needsKey = computed(
  () => enabled.value && !credential.value?.configured && !draft.value.trim()
)
const canSave = computed(
  () => !needsKey.value && (draft.value.trim() || enabled.value !== credential.value?.enabled)
)
let etag: string | undefined

function apply({ data, etag: version }: { data: SearchCredential; etag: string | null }) {
  credential.value = data
  etag = version ?? '"' + data.revision + '"'
  enabled.value = data.enabled
}
async function load() {
  loading.value = true
  error.value = notice.value = ''
  try {
    apply(await api.request<SearchCredential>(path, { schema: 'SearchCredential' }))
  } catch (failure) {
    credential.value = undefined
    error.value =
      failure instanceof Error
        ? failure.message
        : isEn.value
          ? 'Could not load search settings.'
          : '无法读取联网搜索设置。'
  } finally {
    loading.value = false
  }
}
async function save() {
  if (!runtimeManage.value || !credential.value || saving.value || !canSave.value) return
  saving.value = true
  error.value = notice.value = ''
  try {
    // 使用管理员打开表单时看到的版本，避免提交前换成新版本而覆盖其他人的配置。
    apply(
      await api.request<SearchCredential>(path, {
        method: 'PATCH',
        etag,
        schema: 'SearchCredential',
        body: {
          enabled: enabled.value,
          ...(draft.value.trim() ? { apiKey: draft.value.trim() } : {}),
        },
      })
    )
    draft.value = ''
    notice.value = isEn.value ? 'Web search settings saved.' : '联网搜索设置已保存。'
  } catch (failure) {
    if (failure instanceof ApiError && failure.status === 412) {
      await load()
      if (credential.value)
        error.value = isEn.value
          ? 'Settings changed elsewhere. Review the latest status and switch before saving again.'
          : '其他人已更改配置。请核对最新状态和开关后再保存。'
    } else {
      if (isAccessDenied(failure)) {
        draft.value = ''
        credential.value = undefined
      }
      error.value =
        failure instanceof Error ? failure.message : isEn.value ? 'Save failed.' : '保存失败。'
    }
  } finally {
    saving.value = false
  }
}
watch(runtimeManage, (allowed) => {
  if (!allowed) draft.value = ''
})
onMounted(load)
</script>
