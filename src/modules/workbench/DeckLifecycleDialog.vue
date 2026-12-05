<template>
  <DeckDialog
    title-id="deck-lifecycle-title"
    :title="lifecycleLabels[action]"
    :busy="busy"
    :trigger="trigger"
    @close="emit('close')"
  >
    <p class="text-sm text-muted-foreground leading-relaxed">{{ descriptions[action] }}</p>
    <form class="space-y-4" @submit.prevent="submit">
      <template v-if="action === 'version'">
        <Alert v-if="!canRestoreVersion" tone="info" live-role="status">
          {{ translate('decks.restorePermission') }}
        </Alert>
        <p v-if="versionsBusy" role="status" class="text-sm text-muted-foreground">
          {{ translate('decks.loadingVersions') }}
        </p>
        <Alert v-if="versionsError" tone="error">{{ versionsError }}</Alert>
        <FormField id="lifecycle-version-select" :label="translate('decks.savedVersion')">
          <Select
            id="lifecycle-version-select"
            v-model="selectedVersion"
            :options="versionOptions"
            :disabled="busy || !!pending || versionsBusy"
            :placeholder="translate('decks.chooseVersion')"
          />
        </FormField>
        <div v-if="selected" class="text-xs text-muted-foreground tabular-nums">
          {{ selected.snapshot.brief.topic }} ·
          {{ translate('decks.pages', { count: selected.snapshot.model.pages.length }) }}
        </div>
        <p
          v-if="!versionsBusy && !versionsError && !versions.length"
          role="status"
          class="text-sm text-muted-foreground"
        >
          {{ translate('decks.noSavedVersions') }}
        </p>
        <div class="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            :disabled="busy || versionsBusy || !!pending"
            @click="reloadVersions"
          >
            {{ translate('decks.refreshVersions') }}
          </Button>
          <LoadMoreButton
            v-if="versionsCursor"
            :disabled="busy || versionsBusy || !!pending"
            @click="moreVersions"
          >
            {{ translate('decks.moreVersions') }}
          </LoadMoreButton>
        </div>
        <Checkbox v-if="!pending" v-model="confirmRestore" :disabled="busy">
          {{ translate('decks.confirmVersionReady') }}
        </Checkbox>
      </template>

      <FormField
        v-if="action === 'purge'"
        id="lifecycle-purge-confirm"
        :label="translate('decks.confirmTitle')"
      >
        <Input id="lifecycle-purge-confirm" v-model="confirmTitle" :disabled="busy || !!pending" />
      </FormField>

      <FormField
        v-if="action === 'copy'"
        id="lifecycle-copy-title"
        :label="translate('decks.copyName')"
      >
        <Input
          id="lifecycle-copy-title"
          v-model="title"
          :maxlength="200"
          :disabled="busy || !!pending"
        />
      </FormField>

      <FormField
        v-if="action === 'trash'"
        id="lifecycle-trash-policy"
        :label="translate('decks.runningPolicy')"
      >
        <Select
          id="lifecycle-trash-policy"
          v-model="policy"
          :options="policyOptions"
          :disabled="busy || !!pending"
        />
      </FormField>

      <template v-if="action === 'copy' && current">
        <Alert v-if="!current.currentVersionId && !pending" tone="info" live-role="status">
          {{ translate('decks.saveBeforeCopy') }}
        </Alert>
      </template>

      <p v-if="busy" role="status" class="text-sm text-muted-foreground">
        {{ translate('decks.checking') }}
      </p>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <Alert v-if="pending" tone="info" live-role="status">{{ pendingNotice }}</Alert>

      <footer class="flex items-center justify-end gap-2.5 pt-2">
        <Button
          v-if="!current && !pending"
          variant="outline"
          :disabled="busy || !allowed || unreadable"
          @click="reload"
        >
          {{ translate('decks.reload') }}
        </Button>
        <Button
          v-if="pending"
          :loading="busy"
          :disabled="busy || !allowed || unreadable"
          @click="reconcile"
        >
          {{
            pending.accepted ? translate('decks.verifyProgress') : translate('decks.verifyRequest')
          }}
        </Button>
        <Button
          v-else
          type="submit"
          :variant="action === 'purge' || action === 'trash' ? 'destructive' : 'default'"
          :loading="busy"
          :disabled="busy || !ready"
        >
          {{
            action === 'version'
              ? translate('decks.confirmVersion')
              : translate('decks.confirmAction', { action: lifecycleLabels[action] })
          }}
        </Button>
      </footer>
    </form>
  </DeckDialog>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed } from 'vue'
import type { Deck, DeckVersion } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import FormField from '@/components/ui/FormField.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import { formatDateTime } from '../shared/format'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import DeckDialog from './DeckDialog.vue'
import { lifecycleLabels, type LifecycleAction } from './deck-lifecycle'
import { useDeckLifecycle } from './use-deck-lifecycle'

const props = defineProps<{
  deck: Deck
  action: LifecycleAction
  trigger: HTMLElement | null
}>()

const emit = defineEmits<{ close: []; changed: [notice: string] }>()

const descriptions: Record<LifecycleAction, string> = {
  get copy() {
    return translate('decks.copyHint')
  },
  get trash() {
    return translate('decks.trashHint')
  },
  get restore() {
    return translate('decks.restoreHint')
  },
  get version() {
    return translate('decks.versionHint')
  },
  get purge() {
    return translate('decks.purgeHint')
  },
}

const versionReasons: Record<DeckVersion['reason'], string> = {
  get auto() {
    return translate('decks.reasonAuto')
  },
  get manual() {
    return translate('decks.reasonManual')
  },
  get ai_applied() {
    return translate('decks.reasonAi')
  },
  get generation_stage() {
    return translate('decks.reasonGeneration')
  },
  get restore() {
    return translate('decks.reasonRestore')
  },
  get export_before() {
    return translate('decks.reasonExport')
  },
}

const policyOptions = [
  {
    get label() {
      return translate('decks.rejectRunning')
    },
    value: 'reject_if_running' as const,
  },
  {
    get label() {
      return translate('decks.cancelRunning')
    },
    value: 'cancel_and_wait' as const,
  },
]

const {
  allowed,
  canRestoreVersion,
  current,
  busy,
  error,
  title,
  policy,
  selectedVersion,
  confirmTitle,
  confirmRestore,
  versions,
  versionsBusy,
  versionsError,
  versionsCursor,
  unreadable,
  pending,
  selected,
  ready,
  pendingNotice,
  reload,
  reloadVersions,
  moreVersions,
  reconcile,
  submit,
} = useDeckLifecycle(props, {
  changed: (notice) => emit('changed', notice),
  close: () => emit('close'),
})

const versionOptions = computed(() => [
  {
    get label() {
      return translate('decks.chooseVersion')
    },
    value: '',
  },
  ...versions.value.map((version) => ({
    label: `${formatDateTime(version.createdAt)} · ${versionReasons[version.reason]} · ${translate('decks.revision', { revision: version.contentRevision })}`,
    value: version.id,
  })),
])
</script>
