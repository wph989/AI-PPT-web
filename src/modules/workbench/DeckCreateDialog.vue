<template>
  <DeckDialog
    title-id="deck-create-title"
    title="新建演示文稿"
    :busy="busy"
    :trigger="trigger"
    @close="emit('close')"
  >
    <p class="text-sm text-muted-foreground leading-relaxed">
      {{
        selectedTemplate
          ? '已关联所选版式模板，正文将从空白画布开始编辑。'
          : '创建一份空白演示文稿，随后可在工作室与 AI 对话或直接排版。'
      }}
      <span
        v-if="templateVersionId"
        class="mt-1 block font-mono text-xs text-muted-foreground break-all"
      >
        模板版本：{{ templateVersionId }}
      </span>
    </p>
    <form class="space-y-4" @submit.prevent="create">
      <div class="grid gap-1.5">
        <label for="deck-create-name" class="text-sm font-medium text-foreground">文稿名称</label>
        <Input
          id="deck-create-name"
          v-model="title"
          :maxlength="160"
          autofocus
          :disabled="busy || !!pending"
          placeholder="输入演示文稿标题"
        />
      </div>

      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <Alert v-if="pending" tone="info" live-role="status">
        上次创建结果尚未确认。核对时复用原请求，不会再创建一份文稿。
      </Alert>

      <footer class="flex items-center justify-end gap-2.5 pt-2">
        <Button
          v-if="pending"
          :loading="busy"
          :disabled="busy || !canCreate || unreadable"
          @click="reconcile"
        >
          {{ busy ? '正在核对…' : '核对上次创建' }}
        </Button>
        <Button v-else type="submit" :loading="busy" :disabled="busy || !canCreate || unreadable">
          {{ busy ? '正在创建…' : selectedTemplate ? '基于模板新建' : '创建并打开' }}
        </Button>
      </footer>
    </form>
  </DeckDialog>
</template>
<script setup lang="ts">
import type { Deck } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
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
