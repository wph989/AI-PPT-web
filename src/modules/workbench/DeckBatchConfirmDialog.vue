<template>
  <Dialog
    open
    class="w-[min(540px,calc(100vw-48px))]"
    labelledby="deck-batch-title"
    :trigger="trigger ?? null"
    @dismiss="close"
  >
    <header class="flex items-start justify-between gap-4 border-b border-border pb-4">
      <div class="min-w-0">
        <h2
          id="deck-batch-title"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
        >
          {{ title }}
        </h2>
        <p class="mt-1 text-xs text-muted-foreground">
          {{ subtitle }}
        </p>
      </div>
      <Button variant="outline" size="sm" :disabled="busy" @click="close">关闭</Button>
    </header>

    <div class="space-y-4 py-4">
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <p class="text-sm leading-relaxed text-muted-foreground">{{ description }}</p>

      <ul
        v-if="decks.length && !result"
        class="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-border bg-secondary p-3 text-xs text-foreground"
      >
        <li v-for="item in decks" :key="item.id" class="truncate">
          {{ item.title }} · {{ statusNames[item.status] }}
        </li>
      </ul>

      <Checkbox
        v-if="!result && (mode === 'purge_selected' || mode === 'purge_all')"
        v-model="confirmed"
        :disabled="busy"
        class="items-start"
      >
        我确认永久删除这些回收站文稿，并理解删除后无法恢复。
      </Checkbox>

      <div v-if="result" class="space-y-2.5">
        <Alert tone="info" role="status">
          {{ summaryText }}
        </Alert>
        <ul
          v-if="result.items.length"
          class="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-border bg-secondary p-3 text-xs"
        >
          <li
            v-for="item in result.items"
            :key="item.deckId"
            class="flex items-center justify-between gap-2"
          >
            <span class="truncate font-medium text-foreground">
              {{ titleOf(item.deckId) }}
            </span>
            <span class="shrink-0 text-muted-foreground">
              {{ itemStatusLabels[item.status] }}{{ item.message ? ` · ${item.message}` : '' }}
            </span>
          </li>
        </ul>
      </div>
    </div>

    <footer class="flex items-center justify-end gap-2 border-t border-border pt-4">
      <template v-if="result">
        <Button size="sm" @click="finish">完成</Button>
      </template>
      <template v-else>
        <Button variant="outline" size="sm" :disabled="busy" @click="close">取消</Button>
        <Button
          :variant="mode === 'purge_selected' || mode === 'purge_all' ? 'destructive' : 'default'"
          size="sm"
          :disabled="busy || ((mode === 'purge_selected' || mode === 'purge_all') && !confirmed)"
          @click="submit"
        >
          {{ busy ? '正在处理…' : actionButtonLabel }}
        </Button>
      </template>
    </footer>
  </Dialog>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Deck, DeckBatchLifecycleResult } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { api } from '../shared/api'
import { deckStatusLabels } from './use-deck-list'

export type DeckBatchMode = 'trash' | 'restore' | 'purge_selected' | 'purge_all'

const props = defineProps<{
  mode: DeckBatchMode
  decks: Deck[]
  trigger?: HTMLElement | null
}>()
const emit = defineEmits<{
  close: []
  completed: [summary: string]
}>()

const statusNames = deckStatusLabels
const itemStatusLabels: Record<DeckBatchLifecycleResult['items'][number]['status'], string> = {
  accepted: '已受理后台执行',
  updated: '已完成',
  skipped: '已安全跳过',
  failed: '操作失败',
}

const modeCopy: Record<DeckBatchMode, { title: string; description: string; button: string }> = {
  trash: {
    title: '批量移入回收站',
    description: '所选有效文稿将被移入回收站（正在运行任务的文稿将安全跳过），可在保留期内恢复。',
    button: '确认移入回收站',
  },
  restore: {
    title: '批量恢复文稿',
    description: '仅回收站中的文稿会被恢复，非回收站或正在删除中的文稿将安全跳过。',
    button: '确认批量恢复',
  },
  purge_selected: {
    title: '批量永久删除文稿',
    description: '仅回收站中处于可清理状态的文稿将被永久删除，包含全部版本与记录。',
    button: '确认永久删除',
  },
  purge_all: {
    title: '清空回收站',
    description: '清空回收站将永久删除当前回收站内全部个人文稿（已有物理租约或阻塞项会自动跳过）。',
    button: '确认清空回收站',
  },
}

const title = computed(() => modeCopy[props.mode].title)
const subtitle = computed(() =>
  props.mode === 'purge_all'
    ? '将清理回收站中全部可永久删除的文稿（单次最多 100 份）'
    : `已选择 ${props.decks.length} 份文稿`
)
const description = computed(() => modeCopy[props.mode].description)
const actionButtonLabel = computed(() => modeCopy[props.mode].button)

const confirmed = ref(false)
const busy = ref(false)
const error = ref('')
const result = ref<DeckBatchLifecycleResult | null>(null)
const requestKey = crypto.randomUUID()

const summaryText = computed(() => {
  const items = result.value?.items ?? []
  const ok = items.filter((item) => item.status === 'accepted' || item.status === 'updated').length
  const skipped = items.filter((item) => item.status === 'skipped').length
  const failed = items.filter((item) => item.status === 'failed').length
  if (!items.length) return '当前没有可处理的文稿。'
  return `已处理 ${ok} 项，跳过 ${skipped} 项，失败 ${failed} 项。`
})

function titleOf(deckId: string) {
  return props.decks.find((item) => item.id === deckId)?.title ?? `文稿 ${deckId.slice(0, 8)}…`
}

async function submit() {
  if (busy.value) return
  if ((props.mode === 'purge_selected' || props.mode === 'purge_all') && !confirmed.value) return
  busy.value = true
  error.value = ''
  try {
    const deckIds = props.decks.map((item) => item.id)
    const response =
      props.mode === 'trash'
        ? await api.request<DeckBatchLifecycleResult>('/decks/batch-trash', {
            method: 'POST',
            body: { deckIds },
            idempotencyKey: requestKey,
            schema: 'DeckBatchLifecycleResult',
          })
        : props.mode === 'restore'
          ? await api.request<DeckBatchLifecycleResult>('/decks/batch-restore', {
              method: 'POST',
              body: { deckIds },
              idempotencyKey: requestKey,
              schema: 'DeckBatchLifecycleResult',
            })
          : await api.request<DeckBatchLifecycleResult>('/decks/batch-purge', {
              method: 'POST',
              idempotencyKey: requestKey,
              body:
                props.mode === 'purge_all'
                  ? { mode: 'all_trashed' }
                  : { mode: 'selected', deckIds },
              schema: 'DeckBatchLifecycleResult',
            })
    result.value = response.data
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '批量操作失败，请重试。'
  } finally {
    busy.value = false
  }
}

function close() {
  if (busy.value) return
  if (result.value) emit('completed', summaryText.value)
  else emit('close')
}

function finish() {
  emit('completed', summaryText.value)
}
</script>
