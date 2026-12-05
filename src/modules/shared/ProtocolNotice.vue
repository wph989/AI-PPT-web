<template>
  <Alert
    v-if="otherRecovery"
    class="protocol-recovery-alert mx-4 mt-3 mb-0"
    tone="warning"
    :title="translate('发现跨环境未提交草稿')"
  >
    {{
      translate('此浏览器保留了其他版本或数据环境的草稿。原记录已保留，当前环境不会提交这些草稿。')
    }}
  </Alert>
  <dialog
    ref="dialog"
    class="protocol-notice m-auto w-[min(540px,calc(100vw-48px))] rounded-2xl border border-border bg-card p-8 text-foreground shadow-[0_16px_48px_rgba(0,0,0,0.10),0_2px_10px_rgba(0,0,0,0.05)] backdrop:bg-[#1D1D1F]/24 backdrop:backdrop-blur-[4px]"
    aria-labelledby="protocol-title"
    @cancel.prevent
  >
    <h2 id="protocol-title" class="text-[21px] font-semibold tracking-[-0.015em] text-foreground">
      {{ translate('页面版本或数据环境已变化') }}
    </h2>
    <p role="status" class="my-5 text-sm leading-relaxed text-muted-foreground">
      {{
        state.saving
          ? translate('正在保存本地编辑，请保留当前页面…')
          : state.saveError || translate('本地编辑已保留，请刷新页面后继续。')
      }}
    </p>
    <Button v-if="state.saveError" variant="outline" @click="clientRuntime.saveLocal()">
      {{ translate('重试保存本地编辑') }}
    </Button>
    <Button v-else :disabled="state.saving" @click="reload">{{ translate('刷新页面') }}</Button>
  </dialog>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { nextTick, ref, watch } from 'vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import { clientRuntime } from './runtime-protocol'
import { useSession } from '../identity/session'

const state = clientRuntime.state
const dialog = ref<HTMLDialogElement>()
const otherRecovery = ref(false)
const session = useSession()

watch(
  () => [state.blocked, state.saving, state.saveError],
  async () => {
    if (!state.blocked) return
    await nextTick()
    if (!dialog.value?.open) dialog.value?.showModal()
    if (!state.saving) dialog.value?.querySelector('button')?.focus()
  },
  { immediate: true }
)

watch(
  () => session.me?.user.id,
  async (id, _previousId, onCleanup) => {
    let active = true
    onCleanup(() => {
      active = false
    })
    otherRecovery.value = false
    if (!id || state.blocked) return
    try {
      const { hasOtherRecovery } = await import('./recovery-storage')
      if (!active) return
      const hasRecovery = await hasOtherRecovery()
      if (active) otherRecovery.value = hasRecovery
    } catch {
      if (active) otherRecovery.value = true
    }
  },
  { immediate: true }
)

function reload() {
  if (!state.saving && !state.saveError) window.location.reload()
}
</script>
<style scoped>
.product-app:has(.conversation-workspace.editing) .protocol-recovery-alert {
  position: fixed;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 80;
  width: min(680px, calc(100vw - 48px));
  margin: 0;
  box-shadow: 0 12px 32px -8px rgba(26, 25, 23, 0.16);
}
</style>
