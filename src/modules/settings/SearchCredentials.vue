<template>
  <SettingPanel
    :setting="setting"
    heading-id="search-credentials-heading"
    title="联网搜索"
    description="管理 Brave 网页和图片搜索服务。文稿是否联网仍由每份文稿的来源设置决定。"
    legend="Brave 搜索配置"
  >
    <template #intro="{ data }">
      <p v-if="data" class="text-sm text-muted-foreground">
        当前服务：{{ data.enabled ? '已启用' : '已停用' }} · 凭证：{{
          data.configured ? `已配置${data.hint ? `（${data.hint}）` : ''}` : '未配置'
        }}
      </p>
    </template>
    <template #default="{ draft, data, disabled }">
      <Checkbox v-model="draft.enabled" :disabled="disabled">启用 Brave 搜索</Checkbox>
      <div class="mt-4 max-w-lg space-y-1.5">
        <label :for="keyInputId" class="block text-sm font-medium text-foreground">
          替换 API 密钥
        </label>
        <Input
          :id="keyInputId"
          v-model="draft.apiKey"
          type="password"
          show-password
          autocomplete="new-password"
          maxlength="1000"
          :disabled="disabled || draft.clearKey"
          aria-describedby="search-key-help"
        />
      </div>
      <p id="search-key-help" class="text-xs text-muted-foreground">
        留空保留现有凭证。密钥保存后不回显，也不保存在浏览器中。
      </p>
      <Checkbox
        v-if="data.configured"
        v-model="draft.clearKey"
        :disabled="disabled"
        @update:model-value="draft.apiKey = ''"
      >
        清除现有凭证
      </Checkbox>
    </template>
  </SettingPanel>
</template>
<script setup lang="ts">
import { useId } from 'vue'
import type { SearchCredential, SearchCredentialPatch } from '@aippt/protocol/types'
import Checkbox from '@/components/ui/Checkbox.vue'
import Input from '@/components/ui/Input.vue'
import { usePlatformAccess } from './access'
import SettingPanel from './SettingPanel.vue'
import { useVersionedSetting } from './versioned-setting'

type Draft = { enabled: boolean; apiKey: string; clearKey: boolean }
const keyInputId = useId()
const access = usePlatformAccess()
const setting = useVersionedSetting<SearchCredential, Draft>({
  path: '/search/providers/brave',
  schema: 'SearchCredential',
  noun: '搜索配置',
  canRead: () => access.runtimeRead.value,
  canManage: () => access.runtimeManage.value,
  values: (data) => ({ enabled: data.enabled, apiKey: '', clearKey: false }),
  check: (draft) =>
    draft.apiKey && (!draft.apiKey.trim() || /[\p{Cc}]/u.test(draft.apiKey))
      ? '密钥不能为空白或包含控制字符。'
      : '',
  body: (draft): SearchCredentialPatch => ({
    enabled: draft.enabled,
    ...(draft.clearKey ? { apiKey: null } : draft.apiKey ? { apiKey: draft.apiKey } : {}),
  }),
  // 密钥只存在于本次请求的内存里：不留作核对依据，请求结束后无论成败都清掉。
  // 读取只能得到脱敏状态，动过密钥的保存无法靠读取确认。
  remember: (draft) => (draft.apiKey || draft.clearKey ? null : { ...draft }),
  settled: (draft) => {
    draft.apiKey = ''
  },
  savedText: '搜索配置已保存。',
  texts: {
    conflict: '搜索配置已更新，请读取当前配置后比较并重新输入密钥。',
    unknown: '搜索配置保存结果尚未确认，请先核对，不会自动重新发送密钥。',
    unverified:
      '已读取当前搜索配置。密钥不回显，无法据此确认上次替换是否成功；如需替换，请重新输入并保存。',
  },
})
</script>
