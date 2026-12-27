<template>
  <Dialog
    v-if="open && provider"
    :open="open"
    :title="isEn ? 'Edit AI Provider' : '编辑模型服务商'"
    show-close
    class="max-w-[460px]"
    @dismiss="emit('dismiss')"
  >
    <form class="space-y-3.5 pt-1" @submit.prevent="submit">
      <div class="space-y-1">
        <label :for="`${formId}-name`" class="text-[12px] font-medium text-foreground">
          {{ isEn ? 'Provider Name' : '服务商名称' }}
        </label>
        <Input :id="`${formId}-name`" v-model="draft.name" required maxlength="80" />
      </div>

      <div class="space-y-1">
        <label :for="`${formId}-protocol`" class="text-[12px] font-medium text-foreground">
          {{ isEn ? 'Protocol' : '协议类型' }}
        </label>
        <select
          :id="`${formId}-protocol`"
          v-model="draft.protocol"
          class="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-[13px] text-foreground outline-none focus:border-foreground"
        >
          <option v-for="option in protocolOptions" :key="option.value" :value="option.value">
            {{ isEn ? option.en : option.zh }}
          </option>
        </select>
      </div>

      <div class="space-y-1">
        <label :for="`${formId}-auth`" class="text-[12px] font-medium text-foreground">
          {{ isEn ? 'Authentication' : '认证方式' }}
        </label>
        <select
          :id="`${formId}-auth`"
          v-model="draft.authMode"
          class="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-[13px] text-foreground outline-none focus:border-foreground"
        >
          <option value="api_key">API Key</option>
          <option value="none">{{ isEn ? 'None (Internal)' : '无需密钥（内网）' }}</option>
        </select>
      </div>

      <div class="space-y-1">
        <label :for="`${formId}-url`" class="text-[12px] font-medium text-foreground">
          {{ isEn ? 'API Base URL' : 'API 根地址' }}
        </label>
        <Input :id="`${formId}-url`" v-model="draft.baseUrl" type="url" required />
      </div>

      <div v-if="draft.authMode === 'api_key'" class="space-y-1">
        <label :for="`${formId}-key`" class="text-[12px] font-medium text-foreground">
          {{ isEn ? 'Replace API Key' : '替换 API 密钥' }}
        </label>
        <Input
          :id="`${formId}-key`"
          v-model="draft.apiKey"
          type="password"
          show-password
          autocomplete="new-password"
          :placeholder="isEn ? 'Leave blank to keep the saved key' : '留空则保留已保存的密钥'"
        />
      </div>

      <p class="text-[11.5px] leading-relaxed text-muted-foreground">
        {{
          isEn
            ? protocolChanged
              ? 'Changing the protocol invalidates existing model test results. Test the models again after saving.'
              : `Current protocol is ${protocolName}.`
            : protocolChanged
              ? '修改协议会使已登记模型的测试结果失效，保存后请重新测试模型。'
              : `当前协议为${protocolName}。`
        }}
      </p>

      <div class="flex justify-end gap-2 pt-2">
        <Button variant="outline" type="button" @click="emit('dismiss')">
          {{ isEn ? 'Cancel' : '取消' }}
        </Button>
        <Button type="submit" :disabled="saving || !dirty">
          {{ saving ? (isEn ? 'Saving…' : '保存中…') : isEn ? 'Save Changes' : '保存修改' }}
        </Button>
      </div>
    </form>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, reactive, useId, watch } from 'vue'
import type { AiProvider, AiProviderPatch } from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'

type ProviderEditPatch = AiProviderPatch & { protocol: AiProvider['protocol'] }

const props = defineProps<{
  open: boolean
  provider: AiProvider | null
  saving: boolean
  isEn: boolean
  protocolName: string
}>()
const emit = defineEmits<{
  dismiss: []
  save: [patch: ProviderEditPatch]
}>()
const formId = useId()
const draft = reactive({
  name: '',
  protocol: 'openai' as AiProvider['protocol'],
  authMode: 'api_key' as AiProvider['authMode'],
  baseUrl: '',
  apiKey: '',
})
const dirty = computed(() => {
  const provider = props.provider
  return (
    !!provider &&
    (draft.name.trim() !== provider.name ||
      draft.protocol !== provider.protocol ||
      draft.authMode !== provider.authMode ||
      draft.baseUrl.trim() !== provider.baseUrl ||
      !!draft.apiKey.trim())
  )
})
const protocolChanged = computed(
  () => !!props.provider && draft.protocol !== props.provider.protocol
)
const protocolOptions = [
  { value: 'openai', zh: 'OpenAI', en: 'OpenAI' },
  { value: 'openai_compatible', zh: 'OpenAI 兼容', en: 'OpenAI compatible' },
  { value: 'anthropic', zh: 'Anthropic Claude', en: 'Anthropic Claude' },
  { value: 'gemini', zh: 'Google Gemini', en: 'Google Gemini' },
  { value: 'rerank_http', zh: 'HTTP 重排', en: 'HTTP rerank' },
] as const

watch(
  [() => props.open, () => props.provider],
  ([open, provider]) => {
    if (!open || !provider) return
    draft.name = provider.name
    draft.protocol = provider.protocol
    draft.authMode = provider.authMode
    draft.baseUrl = provider.baseUrl
    draft.apiKey = ''
  },
  { immediate: true }
)

function submit() {
  if (!props.provider || !dirty.value) return
  emit('save', {
    name: draft.name.trim(),
    protocol: draft.protocol,
    authMode: draft.authMode,
    baseUrl: draft.baseUrl.trim(),
    ...(draft.apiKey.trim() ? { apiKey: draft.apiKey.trim() } : {}),
  })
}
</script>
