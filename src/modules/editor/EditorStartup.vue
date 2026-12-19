<template>
  <section
    class="editor-startup grid h-full flex-1 grid-cols-1 grid-rows-[40px_minmax(0,1fr)_28px] bg-[var(--editor-stage)]"
    :aria-label="translate('editor.startup')"
  >
    <div
      class="flex items-center gap-2 border-b border-border bg-card px-3 text-xs text-muted-foreground"
      aria-hidden="true"
    >
      <span v-for="pill in startupTools" :key="pill" class="rounded-md bg-secondary px-2.5 py-1">
        {{ pill }}
      </span>
    </div>

    <div
      class="grid place-items-center p-8 text-center text-muted-foreground"
      :aria-busy="!failed && !error"
    >
      <div class="max-w-sm space-y-4">
        <div
          v-if="!failed && !error"
          class="mx-auto h-1 w-10 rounded-full bg-[var(--status-brand-border)] animate-pulse"
        />
        <p :role="failed || error ? 'alert' : 'status'" class="text-sm text-foreground">
          {{ error ? translate('editor.loadFailed') : message || translate('editor.loadingDeck') }}
        </p>
        <Button v-if="error" variant="outline" size="sm" @click="reload">{{
          translate('editor.reload')
        }}</Button>
        <Button v-else-if="failed" variant="outline" size="sm" @click="$emit('retry')">
          {{ translate('editor.retryRead') }}
        </Button>
      </div>
    </div>

    <footer
      class="flex items-center border-t border-border bg-card px-4 text-xs text-muted-foreground"
    >
      {{ failed || error ? translate('editor.notReady') : translate('editor.preparingDetails') }}
    </footer>
  </section>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { WorkspaceSnapshot } from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'
import { translate } from './messages'

defineProps<{
  initialSnapshot?: WorkspaceSnapshot
  error?: Error
  failed?: boolean
  message?: string
}>()
defineEmits<{ close: []; retry: [] }>()
const startupTools = computed(() => [
  translate('editor.insert'),
  translate('editor.textStyle'),
  translate('editor.layerOrder'),
])
function reload() {
  window.location.reload()
}
</script>
