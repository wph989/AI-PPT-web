<template>
  <SettingPanel
    :setting="setting"
    heading-id="security-policy-heading"
    :title="translate('identity.securityTitle')"
    :legend="translate('identity.securityLegend')"
    :save-label="translate('identity.saveSecurity')"
  >
    <template #default="{ draft, current, disabled }">
      <div class="space-y-5">
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField
            v-for="item in fields"
            :id="`sec-${item.key}`"
            :key="item.key"
            :label="translate('field.withUnit', { label: item.label, unit: item.unit })"
            required
            :description="`${translate('范围')} ${item.min}–${item.max} ${item.unit} ${translate('· 当前')} ${current[item.key]} ${item.unit}`"
            class="rounded-xl border border-border bg-secondary/50 p-3.5"
          >
            <template #default="{ describedBy }">
              <Input
                :id="`sec-${item.key}`"
                required
                :aria-describedby="describedBy"
                :model-value="String(draft[item.key] ?? '')"
                type="number"
                :min="item.min"
                :max="item.max"
                step="1"
                :disabled="disabled"
                @update:model-value="draft[item.key] = toNumericValue($event)"
              />
            </template>
          </FormField>
        </div>
        <FormField
          id="security-policy-reason"
          :label="translate('identity.securityReason')"
          required
          class="max-w-lg"
        >
          <Input
            id="security-policy-reason"
            required
            :model-value="String(draft.reason ?? '')"
            maxlength="500"
            :placeholder="translate('identity.securityReasonPlaceholder')"
            :disabled="disabled"
            @update:model-value="draft.reason = String($event ?? '')"
          />
        </FormField>
      </div>
    </template>
  </SettingPanel>
</template>
<script setup lang="ts">
import { translate } from './messages'
import { computed } from 'vue'
import type { SecurityPolicy, SecurityPolicyValues } from '@aippt/protocol/types'
import Input from '@/components/ui/Input.vue'
import FormField from '@/components/ui/FormField.vue'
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
  {
    key: 'loginTransactionSeconds',
    get label() {
      return translate('identity.loginTransaction')
    },
    get unit() {
      return translate('identity.seconds')
    },
    min: 60,
    max: 3600,
  },
  {
    key: 'sessionIdleSeconds',
    get label() {
      return translate('identity.sessionIdle')
    },
    get unit() {
      return translate('identity.seconds')
    },
    min: 300,
    max: 604800,
  },
  {
    key: 'sessionAbsoluteSeconds',
    get label() {
      return translate('identity.sessionAbsolute')
    },
    get unit() {
      return translate('identity.seconds')
    },
    min: 300,
    max: 2592000,
  },
  {
    key: 'identityRecheckSeconds',
    get label() {
      return translate('identity.identityRecheck')
    },
    get unit() {
      return translate('identity.seconds')
    },
    min: 5,
    max: 300,
  },
  {
    key: 'downloadTicketSeconds',
    get label() {
      return translate('identity.downloadTicket')
    },
    get unit() {
      return translate('identity.seconds')
    },
    min: 30,
    max: 3600,
  },
  {
    key: 'clockToleranceSeconds',
    get label() {
      return translate('identity.clockTolerance')
    },
    get unit() {
      return translate('identity.seconds')
    },
    min: 0,
    max: 120,
  },
]

function toNumericValue(value: unknown) {
  if (value === '' || value === null || value === undefined) return Number.NaN
  return Number(value)
}

const setting = useVersionedSetting<SecurityPolicy, SecurityDraft>({
  path: '/security-policy',
  schema: 'SecurityPolicy',
  get noun() {
    return translate('identity.securityNoun')
  },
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
        return translate('{value1}须为 {value2} 到 {value3} {value4}之间的整数。', {
          value1: field.label,
          value2: field.min,
          value3: field.max,
          value4: field.unit,
        })
    }
    if (draft.sessionAbsoluteSeconds < draft.sessionIdleSeconds)
      return translate('identity.securityTimeoutInvalid')
    if (!draft.reason.trim()) return translate('identity.securityReasonRequired')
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
  get savedText() {
    return translate('identity.securitySaved')
  },
})
</script>
