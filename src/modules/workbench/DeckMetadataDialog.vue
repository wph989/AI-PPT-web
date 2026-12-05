<template>
  <p v-if="busy && !shown" role="status" class="text-sm text-muted-foreground">
    {{ translate('decks.updatingState') }}
  </p>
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
      <FormField
        v-if="action === 'rename'"
        id="deck-rename-input"
        :label="translate('decks.newName')"
      >
        <Input
          id="deck-rename-input"
          ref="nameInput"
          v-model="title"
          :maxlength="200"
          :disabled="busy || unknown"
        />
      </FormField>
      <p v-if="busy" role="status" class="text-sm text-muted-foreground">
        {{ translate('decks.checking') }}
      </p>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <Alert v-if="review && current" tone="info" live-role="status">
        <p class="mb-2">{{ translate('decks.reviewCurrent') }}</p>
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
          {{ translate('decks.verifyCurrent') }}
        </Button>
        <Button v-else type="submit" :loading="busy" :disabled="busy || !canManage || !current">
          {{
            review
              ? translate('decks.saveCurrent')
              : translate('decks.confirmAction', { action: label })
          }}
        </Button>
      </footer>
    </form>
  </DeckDialog>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, nextTick, ref } from 'vue'
import type { Deck } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import FormField from '@/components/ui/FormField.vue'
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
        {
          get label() {
            return translate('decks.currentName')
          },
          value: current.value.title,
          tabular: false,
        },
        {
          get label() {
            return translate('decks.currentFavorite')
          },
          value: current.value.favorite
            ? translate('decks.favorited')
            : translate('decks.notFavorited'),
          tabular: false,
        },
        {
          get label() {
            return translate('decks.currentStatus')
          },
          value:
            current.value.status === 'archived'
              ? translate('decks.archived')
              : translate('decks.notArchived'),
          tabular: false,
        },
      ]
    : []
)
</script>
