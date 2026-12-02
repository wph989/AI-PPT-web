<template>
  <SettingPanel
    :setting="setting"
    heading-id="security-policy-heading"
    title="平台安全策略"
    description="管理登录事务、会话闲置与绝对有效期、身份复核间隔、下载签名与时钟容差。修改对新签发或下次复核生效，保存时须填写变更原因。"
    legend="平台安全策略配置"
    save-label="保存安全策略"
  >
    <template #default="{ draft, current, disabled }">
      <div class="space-y-5">
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="item in fields"
            :key="item.key"
            class="min-w-0 space-y-1.5 rounded-xl border border-border bg-secondary/50 p-3.5"
          >
            <label :for="`sec-${item.key}`" class="block text-xs font-medium text-foreground">
              {{ item.label }}（{{ item.unit }}）
            </label>
            <Input
              :id="`sec-${item.key}`"
              :model-value="String(draft[item.key] ?? '')"
              type="number"
              :min="item.min"
              :max="item.max"
              step="1"
              :disabled="disabled"
              @update:model-value="draft[item.key] = toNumericValue($event)"
            />
            <p class="text-[11px] text-muted-foreground tabular-nums">
              范围 {{ item.min }}–{{ item.max }} {{ item.unit }} · 当前 {{ current[item.key] }}
              {{ item.unit }}
            </p>
          </div>
        </div>
        <div class="max-w-lg space-y-1.5">
          <label for="security-policy-reason" class="block text-xs font-medium text-foreground">
            变更原因（必填）
          </label>
          <Input
            id="security-policy-reason"
            :model-value="String(draft.reason ?? '')"
            maxlength="500"
            placeholder="说明调整安全策略的原因"
            :disabled="disabled"
            @update:model-value="draft.reason = String($event ?? '')"
          />
        </div>
      </div>
    </template>
  </SettingPanel>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { SecurityPolicy, SecurityPolicyValues } from '@aippt/protocol/types'
import Input from '@/components/ui/Input.vue'
import { useSession } from '../identity/session'
import SettingPanel from '../settings/SettingPanel.vue'
import { useVersionedSetting } from '../settings/versioned-setting'

type SecurityDraft = {
  loginTransactionSeconds: number
  sessionIdleSeconds: number
  sessionAbsoluteSeconds: number
  identityRecheckSeconds: number
  downloadTicketSeconds: number
  clockToleranceSeconds: number
  reason: string
}

const session = useSession()
const canRead = computed(() => !!session.me?.platformActions.includes('platform.security.read'))
const canManage = computed(() => !!session.me?.platformActions.includes('platform.security.manage'))

const fields: Array<{
  key: keyof SecurityPolicyValues
  label: string
  unit: string
  min: number
  max: number
}> = [
  { key: 'loginTransactionSeconds', label: '登录事务有效期', unit: '秒', min: 60, max: 3600 },
  { key: 'sessionIdleSeconds', label: '会话闲置超时', unit: '秒', min: 300, max: 604800 },
  { key: 'sessionAbsoluteSeconds', label: '会话最长有效期', unit: '秒', min: 300, max: 2592000 },
  { key: 'identityRecheckSeconds', label: '身份状态复核间隔', unit: '秒', min: 5, max: 300 },
  { key: 'downloadTicketSeconds', label: '下载临时凭据有效期', unit: '秒', min: 30, max: 3600 },
  { key: 'clockToleranceSeconds', label: '令牌时钟偏差容限', unit: '秒', min: 0, max: 120 },
]

function toNumericValue(value: unknown) {
  if (value === '' || value === null || value === undefined) return Number.NaN
  return Number(value)
}

const setting = useVersionedSetting<SecurityPolicy, SecurityDraft>({
  path: '/security-policy',
  schema: 'SecurityPolicy',
  noun: '安全策略',
  canRead: () => canRead.value,
  canManage: () => canManage.value,
  values(data) {
    return {
      ...data.values,
      reason: '',
    }
  },
  check(draft) {
    for (const field of fields) {
      const val = draft[field.key]
      if (!Number.isInteger(val) || val < field.min || val > field.max)
        return `${field.label}须为 ${field.min} 到 ${field.max} ${field.unit}之间的整数。`
    }
    if (draft.sessionAbsoluteSeconds < draft.sessionIdleSeconds)
      return '会话最长有效期不能小于会话闲置超时时间。'
    if (!draft.reason.trim()) return '修改安全策略须填写变更原因。'
    return ''
  },
  body(draft) {
    return {
      value: {
        loginTransactionSeconds: draft.loginTransactionSeconds,
        sessionIdleSeconds: draft.sessionIdleSeconds,
        sessionAbsoluteSeconds: draft.sessionAbsoluteSeconds,
        identityRecheckSeconds: draft.identityRecheckSeconds,
        downloadTicketSeconds: draft.downloadTicketSeconds,
        clockToleranceSeconds: draft.clockToleranceSeconds,
      },
      reason: draft.reason.trim(),
    }
  },
  remember(draft) {
    return {
      ...draft,
      reason: '',
    }
  },
  savedText: '平台安全策略已更新，后续会话及复核将应用新阈值。',
})
</script>
