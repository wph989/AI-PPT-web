<template>
  <Card
    as="section"
    class="browser-export p-5 space-y-4 my-4"
    aria-labelledby="browser-export-title"
  >
    <div>
      <h3 id="browser-export-title" class="text-base font-semibold text-foreground">
        {{ translate('exports.savedVersionExport') }}
      </h3>
    </div>

    <ol class="flex flex-wrap items-center gap-2 text-xs" :aria-label="translate('exports.steps')">
      <li
        v-for="(name, index) in stages"
        :key="name"
        :aria-current="index === model.stage ? 'step' : undefined"
        :class="
          cn(
            'rounded-full border px-3 py-1 font-medium transition-colors',
            index === model.stage
              ? 'border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)]'
              : index < model.stage
                ? 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]'
                : 'border-border bg-secondary text-muted-foreground'
          )
        "
      >
        {{ index + 1 }}. {{ name }}
      </li>
    </ol>

    <Alert v-if="model.error" tone="error">{{ model.error }}</Alert>
    <p v-if="model.notice" role="status" class="text-xs text-[var(--status-success-fg)]">
      {{ model.notice }}
    </p>
    <p v-if="!model.allowed" role="status" class="text-xs text-muted-foreground">
      {{ translate('exports.recheckPermissions') }}
    </p>

    <template v-else-if="!model.state">
      <FormField
        id="export-version"
        :label="translate('exports.savedVersion')"
        class="grid gap-1.5 max-w-md"
      >
        <Select
          id="export-version"
          v-model="model.selected"
          :options="versionOptions"
          :disabled="model.busy || !model.versions.length"
          :placeholder="translate('exports.selectVersion')"
        />
      </FormField>
      <div class="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" :disabled="model.busy" @click="model.reloadVersions">
          {{ translate('exports.refreshVersions') }}
        </Button>
        <LoadMoreButton
          v-if="model.hasMoreVersions"
          :disabled="model.busy"
          @click="model.moreVersions"
        >
          {{ translate('exports.moreVersions') }}
        </LoadMoreButton>
        <Button
          size="sm"
          :disabled="model.busy || !model.selected"
          :title="model.selected ? undefined : translate('exports.chooseVersionFirst')"
          @click="model.start"
        >
          {{ translate('exports.prepare') }}
        </Button>
      </div>
      <div
        v-if="!model.busy && !model.error && !model.versions.length"
        class="rounded-xl border border-dashed border-border p-4 space-y-2.5"
      >
        <p role="status" class="text-xs text-muted-foreground">
          {{ translate('exports.noSavedVersion') }}
        </p>
        <Button
          variant="outline"
          size="sm"
          :disabled="!model.canSaveVersion"
          @click="emit('saveVersion')"
        >
          {{ translate('exports.goSaveVersion') }}
        </Button>
        <p v-if="!model.canSaveVersion" class="text-xs text-muted-foreground">
          {{ translate('exports.savePermission') }}
        </p>
      </div>
    </template>

    <template v-else>
      <p class="text-xs text-foreground leading-relaxed">
        {{ translate('exports.savedVersion') }}
        <span class="font-mono">{{ model.state.versionId }}</span><br />{{ model.status }}
      </p>
      <Alert v-if="model.state.terminal" tone="error">
        {{ translate('exports.exportStopped') }}{{ model.state.terminal.message }}
        {{ translate('exports.restartExportHint') }}
      </Alert>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          v-if="!model.state.terminal || model.state.blob"
          variant="outline"
          size="sm"
          :disabled="model.busy"
          @click="model.resume(false)"
        >
          {{
            model.state.blob
              ? translate('exports.downloadSame')
              : translate('exports.verifyPrepare')
          }}
        </Button>
        <Button
          v-if="!model.state.terminal"
          size="sm"
          :disabled="!!model.publishReason"
          :title="model.publishReason || undefined"
          @click="model.resume(true)"
        >
          {{
            model.run?.state === 'verifying'
              ? translate('exports.publishing')
              : translate('exports.uploadPublish')
          }}
        </Button>
        <Button
          v-if="!model.state.terminal || model.state.accepted"
          variant="outline"
          size="sm"
          :disabled="model.busy"
          @click="model.refresh"
        >
          {{ translate('exports.verifyPublication') }}
        </Button>
        <Button
          v-if="model.canCancel"
          variant="outline"
          size="sm"
          class="text-destructive hover:bg-destructive/10 hover:text-destructive"
          :disabled="model.busy"
          @click="model.cancel"
        >
          {{ translate('exports.cancelExport') }}
        </Button>
        <Button
          v-if="model.finished"
          variant="outline"
          size="sm"
          :disabled="model.busy"
          @click="model.reset"
        >
          {{ translate('exports.endExport') }}
        </Button>
      </div>
      <p class="text-xs text-muted-foreground">
        {{ translate('exports.retainedExport') }}
      </p>
    </template>

    <p v-if="model.busy" role="status" class="text-xs text-muted-foreground">
      {{
        model.state ? translate('exports.processingOriginal') : translate('exports.loadingVersions')
      }}
    </p>
  </Card>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed } from 'vue'
import type { Deck } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Select from '@/components/ui/Select.vue'
import { cn } from '@/lib/utils'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { useBrowserExport } from './use-browser-export'

const props = defineProps<{ deck: Deck }>()
const emit = defineEmits<{
  changed: []
  saveVersion: []
}>()
const stages = computed(() => [
  translate('exports.chooseVersion'),
  translate('exports.prepare'),
  translate('exports.publishDownload'),
])
const model = useBrowserExport({ deck: () => props.deck, onChanged: () => emit('changed') })
const versionOptions = computed(() =>
  model.versions.map((version) => ({
    label: version.label,
    value: version.id,
  }))
)
</script>
