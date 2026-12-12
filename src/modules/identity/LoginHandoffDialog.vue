<template>
  <Dialog
    :open="open"
    :trigger="trigger"
    :title="translate('guest.loginDialogTitle')"
    :description="intentSummary || translate('guest.loginDialogDescription')"
    show-close
    :close-disabled="session.busy"
    :aria-busy="session.busy"
    @dismiss="emit('dismiss')"
  >
    <div
      v-if="preservedTopic.trim()"
      class="mb-4 rounded-xl border border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] px-3.5 py-2.5"
    >
      <div class="mb-1 flex items-center gap-1.5 text-supporting font-semibold text-primary">
        <BookmarkCheck class="size-3.5 shrink-0" aria-hidden="true" />
        <span>{{ translate('guest.loginDialogSavedBadge') }}</span>
      </div>
      <p class="line-clamp-2 text-supporting leading-snug text-foreground">
        {{ preservedTopic.trim() }}
      </p>
    </div>

    <LocalLoginForm />

    <div class="relative my-5 flex items-center">
      <span class="h-px flex-1 bg-border" />
      <span class="px-3 text-xs text-muted-foreground">{{ translate('login.or') }}</span>
      <span class="h-px flex-1 bg-border" />
    </div>

    <Button
      variant="outline"
      size="lg"
      class="w-full"
      :loading="session.busy"
      @click="emit('ssoLogin')"
    >
      {{ session.busy ? translate('login.connecting') : translate('login.organization') }}
      <ArrowRight class="size-4" aria-hidden="true" />
    </Button>

    <Alert v-if="session.error" tone="error" class="mt-4">
      {{ session.error }}
    </Alert>
  </Dialog>
</template>
<script setup lang="ts">
import { ArrowRight, BookmarkCheck } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { useLocale } from '@/modules/i18n'
import LocalLoginForm from './LocalLoginForm.vue'
import { useSession } from './session'

defineProps<{
  open: boolean
  trigger: HTMLElement | null
  intentSummary?: string
  preservedTopic: string
}>()

const emit = defineEmits<{
  dismiss: []
  ssoLogin: []
}>()

const session = useSession()
const { translate } = useLocale()
</script>
