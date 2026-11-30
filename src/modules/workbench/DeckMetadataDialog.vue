<template>
  <p v-if="busy && !shown" role="status">正在处理文稿状态…</p>
  <DeckDialog
    v-if="shown"
    title-id="deck-metadata-title"
    :title="label"
    :busy="busy"
    :trigger="trigger"
    @close="close"
  >
    <p class="muted">{{ deck.title }}</p>
    <form @submit.prevent="save">
      <label v-if="action === 'rename'"
        >新名称<input
          ref="nameInput"
          v-model="title"
          required
          maxlength="200"
          :disabled="busy || unknown"
      /></label>
      <p v-if="busy" role="status">正在核对文稿…</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div v-if="review && current" class="design-notice" role="status">
        文稿状态已重新读取，请核对后再保存。
        <dl>
          <dt>当前名称</dt>
          <dd>{{ current.title }}</dd>
          <dt>当前收藏</dt>
          <dd>{{ current.favorite ? '已收藏' : '未收藏' }}</dd>
          <dt>当前状态</dt>
          <dd>{{ current.status === 'archived' ? '已归档' : '未归档' }}</dd>
        </dl>
      </div>
      <footer>
        <ElButton
          v-if="unknown"
          native-type="button"
          :disabled="busy || !canManage"
          @click="reconcile"
        >
          核对当前状态
        </ElButton>
        <ElButton
          v-else
          native-type="submit"
          type="primary"
          :disabled="busy || !canManage || !current"
        >
          {{ review ? '确认基于当前状态保存' : '确认' + label }}
        </ElButton>
      </footer>
    </form>
  </DeckDialog>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
import { nextTick, ref } from 'vue'
import type { Deck } from '@aippt/protocol/types'
import DeckDialog from './DeckDialog.vue'
import { useDeckMetadata, type MetadataAction } from './use-deck-metadata'

const props = defineProps<{
  deck: Deck
  action: MetadataAction
  trigger: HTMLElement | null
}>()
const emit = defineEmits<{ close: []; changed: [deck: Deck, notice: string] }>()
const nameInput = ref<HTMLInputElement>()
const {
  canManage,
  label,
  current,
  title,
  busy,
  error,
  unknown,
  review,
  shown,
  close,
  reconcile,
  save,
} = useDeckMetadata(props, {
  changed: (deck, notice) => emit('changed', deck, notice),
  close() {
    // 收藏与归档直接保存时没有窗口可以归还焦点，这里统一交还入口。
    props.trigger?.focus()
    emit('close')
  },
  nameReady() {
    // 打开时名称还在读取、输入框不可用，焦点先落在标题上；读完后交给输入框并选中原名，可以直接改写。
    // 用户已把焦点移到别处时不打扰。
    void nextTick(() => {
      if (document.activeElement?.id !== 'deck-metadata-title') return
      nameInput.value?.focus()
      nameInput.value?.select()
    })
  },
})
</script>
<style scoped>
dd {
  margin-left: 0;
}
dt {
  margin-top: 8px;
  color: #52647d;
}
</style>
