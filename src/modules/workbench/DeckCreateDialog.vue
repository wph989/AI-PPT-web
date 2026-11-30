<template>
  <DeckDialog
    title-id="deck-create-title"
    title="新建演示文稿"
    :busy="busy"
    :trigger="trigger"
    @close="emit('close')"
  >
    <p class="muted">
      {{
        selectedTemplate
          ? '按此版本创建个人文稿，保留模板环境，正文从空白开始。'
          : '创建个人空白文稿，随后可在文稿会话中继续创作。'
      }}
    </p>
    <p v-if="selectedTemplate" class="muted">模板版本：{{ selectedTemplate }}</p>
    <form @submit.prevent="create">
      <label
        >文稿名称<input
          v-model="title"
          required
          maxlength="160"
          autofocus
          :disabled="busy || !!pending"
      /></label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="pending" class="design-notice" role="status">
        上次创建结果尚未确认。核对时复用原请求，不会再创建一份文稿。
      </p>
      <footer>
        <ElButton
          v-if="pending"
          native-type="button"
          type="primary"
          :disabled="busy || !canCreate || unreadable"
          @click="reconcile"
        >
          {{ busy ? '正在核对…' : '核对上次创建' }}
        </ElButton>
        <ElButton
          v-else
          native-type="submit"
          type="primary"
          :disabled="busy || !canCreate || unreadable"
        >
          {{ busy ? '正在创建…' : selectedTemplate ? '从模板创建文稿' : '创建空白文稿' }}
        </ElButton>
      </footer>
    </form>
  </DeckDialog>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
import type { Deck } from '@aippt/protocol/types'
import DeckDialog from './DeckDialog.vue'
import { useDeckCreate } from './use-deck-create'

const props = defineProps<{
  trigger: HTMLElement | null
  templateVersionId?: string
  templateWorkspaceId?: string
}>()
const emit = defineEmits<{ close: []; created: [deck: Deck] }>()
const { canCreate, title, busy, error, pending, unreadable, selectedTemplate, create, reconcile } =
  useDeckCreate(props, (deck) => {
    emit('created', deck)
    emit('close')
  })
</script>
