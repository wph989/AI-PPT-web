<template>
  <p v-if="busy && !shown" role="status" class="text-sm text-muted-foreground">正在处理文稿状态…</p>
  <DeckDialog
    v-if="shown"
    title-id="deck-metadata-title"
    :title="label"
    :busy="busy"
    :trigger="trigger"
    @close="close"
  >
    <p class="text-sm text-muted-foreground">{{ deck.title }}</p>
    <form class="space-y-4" @submit.prevent="save">
      <div v-if="action === 'rename'" class="grid gap-1.5">
        <label for="deck-rename-input" class="text-sm font-medium text-foreground">新名称</label>
        <Input
          id="deck-rename-input"
          ref="nameInput"
          v-model="title"
          :maxlength="200"
          :disabled="busy || unknown"
        />
      </div>
      <p v-if="busy" role="status" class="text-sm text-muted-foreground">正在核对文稿…</p>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <Alert v-if="review && current" tone="info" live-role="status">
        <p class="mb-2">文稿状态已重新读取，请核对后再保存。</p>
        <KeyValueList :items="reviewItems" :columns="3" />
      </Alert>
      <footer class="flex items-center justify-end gap-2.5 pt-2">
        <Button
          v-if="unknown"
          variant="outline"
          :loading="busy"
          :disabled="busy || !canManage"
          @click="reconcile"
        >
          核对当前状态
        </Button>
        <Button v-else type="submit" :loading="busy" :disabled="busy || !canManage || !current">
          {{ review ? '确认基于当前状态保存' : '确认' + label }}
        </Button>
      </footer>
    </form>
  </DeckDialog>
</template>
<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { Deck } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import KeyValueList from '../ui/KeyValueList.vue'
import DeckDialog from './DeckDialog.vue'
import { useDeckMetadata, type MetadataAction } from './use-deck-metadata'

const props = defineProps<{
  deck: Deck
  action: MetadataAction
  trigger: HTMLElement | null
}>()

const emit = defineEmits<{ close: []; changed: [deck: Deck, notice: string] }>()
const nameInput = ref<InstanceType<typeof Input>>()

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
    props.trigger?.focus()
    emit('close')
  },
  nameReady() {
    void nextTick(() => {
      if (document.activeElement?.id !== 'deck-metadata-title') return
      nameInput.value?.focus()
      nameInput.value?.select()
    })
  },
})

const reviewItems = computed(() =>
  current.value
    ? [
        { label: '当前名称', value: current.value.title, tabular: false },
        { label: '当前收藏', value: current.value.favorite ? '已收藏' : '未收藏', tabular: false },
        {
          label: '当前状态',
          value: current.value.status === 'archived' ? '已归档' : '未归档',
          tabular: false,
        },
      ]
    : []
)
</script>
