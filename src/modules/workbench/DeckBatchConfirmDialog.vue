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
        <DialogTitle
          as="h2"
          id="deck-batch-title"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
        >
          {{ title }}
        </DialogTitle>
        <p class="mt-1 text-xs text-muted-foreground">
          {{ subtitle }}
        </p>
      </div>
      <Button variant="outline" size="sm" :disabled="busy" @click="close">{{
        translate('decks.close')
      }}</Button>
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
        {{ translate('decks.confirmIrreversible') }}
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
        <Button size="sm" @click="finish">{{ translate('decks.done') }}</Button>
      </template>
      <template v-else>
        <Button variant="outline" size="sm" :disabled="busy" autofocus @click="close">{{
          translate('decks.cancel')
        }}</Button>
        <Button
          :variant="mode === 'purge_selected' || mode === 'purge_all' ? 'destructive' : 'default'"
          size="sm"
          :disabled="busy || ((mode === 'purge_selected' || mode === 'purge_all') && !confirmed)"
          @click="submit"
        >
          {{ busy ? translate('decks.processing') : actionButtonLabel }}
        </Button>
      </template>
    </footer>
  </Dialog>
</template>
<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { translate } from './messages'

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
  get accepted() {
    return translate('decks.accepted')
  },
  get updated() {
    return translate('decks.completed')
  },
  get skipped() {
    return translate('decks.skipped')
  },
  get failed() {
    return translate('decks.failed')
  },
}

const modeCopy: Record<DeckBatchMode, { title: string; description: string; button: string }> = {
  trash: {
    get title() {
      return translate('decks.batchTrash')
    },
    get description() {
      return translate('decks.batchTrashHint')
    },
    get button() {
      return translate('decks.confirmTrash')
    },
  },
  restore: {
    get title() {
      return translate('decks.batchRestoreTitle')
    },
    get description() {
      return translate('decks.batchRestoreHint')
    },
    get button() {
      return translate('decks.confirmBatchRestore')
    },
  },
  purge_selected: {
    get title() {
      return translate('decks.batchPurgeTitle')
    },
    get description() {
      return translate('decks.batchPurgeHint')
    },
    get button() {
      return translate('decks.confirmPurge')
    },
  },
  purge_all: {
    get title() {
      return translate('decks.emptyTrash')
    },
    get description() {
      return translate('decks.emptyTrashHint')
    },
    get button() {
      return translate('decks.confirmEmptyTrash')
    },
  },
}

const title = computed(() => modeCopy[props.mode].title)
const subtitle = computed(() =>
  props.mode === 'purge_all'
    ? translate('decks.trashBatchLimit')
    : translate('decks.selectedCount', { count: props.decks.length })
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
  if (!items.length) return translate('decks.nothingToProcess')
  return translate('decks.batchSummary', { ok, skipped, failed })
})

function titleOf(deckId: string) {
  return (
    props.decks.find((item) => item.id === deckId)?.title ??
    translate('decks.fallbackName', { id: deckId.slice(0, 8) })
  )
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
    error.value = failure instanceof Error ? failure.message : translate('decks.batchFailed')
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
