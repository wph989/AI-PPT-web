<template>
  <DeckDialog
    title-id="deck-create-title"
    :title="translate('workbench.createDeckTitle')"
    :busy="busy"
    :trigger="trigger"
    @close="emit('close')"
  >
    <p class="text-sm text-muted-foreground leading-relaxed">
      {{
        selectedTemplate
          ? translate('workbench.templateLinked')
          : translate('workbench.blankDeckDescription')
      }}
      <span
        v-if="selectedTemplate"
        class="mt-1 block font-mono text-xs text-muted-foreground break-all"
      >
        {{ translate('workbench.templateVersion') }}{{ selectedTemplate }}
      </span>
    </p>
    <form class="space-y-4" @submit.prevent="create">
      <FormField id="deck-create-name" :label="translate('workbench.deckName')">
        <Input
          id="deck-create-name"
          name="title"
          v-model="title"
          :maxlength="160"
          autofocus
          :disabled="busy || !!pending"
          :placeholder="translate('workbench.deckNamePlaceholder')"
        />
      </FormField>

      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <Alert v-if="pending" tone="info" live-role="status">
        {{ translate('workbench.createPending') }}
      </Alert>

      <footer class="flex items-center justify-end gap-2.5 pt-2">
        <Button
          v-if="pending"
          :loading="busy"
          :disabled="busy || !canCreate || unreadable"
          @click="reconcile"
        >
          {{ busy ? translate('workbench.reconciling') : translate('workbench.reconcileCreate') }}
        </Button>
        <Button v-else type="submit" :loading="busy" :disabled="busy || !canCreate || unreadable">
          {{
            busy
              ? translate('workbench.creating')
              : selectedTemplate
                ? translate('workbench.createFromTemplate')
                : translate('workbench.createAndOpen')
          }}
        </Button>
      </footer>
    </form>
  </DeckDialog>
</template>
<script setup lang="ts">
import type { Deck } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import FormField from '@/components/ui/FormField.vue'
import Input from '@/components/ui/Input.vue'
import { useLocale } from './messages'
import DeckDialog from './DeckDialog.vue'
import { useDeckCreate } from './use-deck-create'

const props = defineProps<{
  trigger: HTMLElement | null
  templateVersionId?: string
  templateWorkspaceId?: string
}>()

const emit = defineEmits<{ close: []; created: [deck: Deck] }>()
const { translate } = useLocale()

const { canCreate, title, busy, error, pending, unreadable, selectedTemplate, create, reconcile } =
  useDeckCreate(props, (deck) => {
    emit('created', deck)
    emit('close')
  })
</script>
