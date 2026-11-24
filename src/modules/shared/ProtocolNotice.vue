<template>
  <ElAlert
    v-if="otherRecovery"
    title="此浏览器保留了其他版本或数据环境的草稿。原记录已保留，当前环境不会提交这些草稿。"
    type="warning"
    :closable="false"
    show-icon
  />
  <dialog ref="dialog" class="protocol-notice" aria-labelledby="protocol-title" @cancel.prevent>
    <h2 id="protocol-title">页面版本或数据环境已变化</h2>
    <p role="status">
      {{
        state.saving
          ? '正在保存本地编辑，请保留当前页面…'
          : state.saveError || '本地编辑已保留，请刷新页面后继续。'
      }}
    </p>
    <ElButton v-if="state.saveError" @click="clientRuntime.saveLocal()">重试保存本地编辑</ElButton>
    <ElButton v-else :disabled="state.saving" type="primary" @click="reload">刷新页面</ElButton>
  </dialog>
</template>
<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { ElAlert, ElButton } from 'element-plus'
import { clientRuntime } from './runtime-protocol'
import { hasOtherRecovery } from './recovery-storage'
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
  async (id) => {
    if (!id || state.blocked) return
    try {
      otherRecovery.value = await hasOtherRecovery()
    } catch {
      otherRecovery.value = true
    }
  },
  { immediate: true }
)
function reload() {
  if (!state.saving && !state.saveError) window.location.reload()
}
</script>
<style scoped>
.protocol-notice {
  width: min(560px, calc(100vw - 64px));
  padding: 32px;
  border: 1px solid #dbe3f1;
  border-radius: 12px;
  color: #1c2942;
}
.protocol-notice::backdrop {
  background: rgb(20 31 55 / 45%);
}
.protocol-notice h2 {
  margin-top: 0;
  font-size: 21px;
}
.protocol-notice p {
  margin: 20px 0;
  font-size: 16px;
  line-height: 1.6;
}
</style>
