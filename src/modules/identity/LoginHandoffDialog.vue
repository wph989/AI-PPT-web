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
      class="stage-reveal mb-4 rounded-xl border border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] px-3.5 py-2.5"
    >
      <div
        class="mb-1 flex items-center gap-1.5 text-supporting font-semibold text-[var(--status-brand-fg)]"
      >
        <BookmarkCheck class="size-3.5 shrink-0" aria-hidden="true" />
        <span>{{ translate('guest.loginDialogSavedBadge') }}</span>
      </div>
      <p class="m-0 line-clamp-2 text-supporting leading-snug text-foreground">
        {{ preservedTopic.trim() }}
      </p>
    </div>

    <div class="mb-4 grid grid-cols-3 gap-1.5">
      <div
        v-for="perk in unlockPerks"
        :key="perk.label"
        class="flex items-center justify-center gap-1 rounded-lg bg-secondary/80 px-2 py-1.5 text-[0.75rem] font-medium text-[var(--text-secondary)] text-center"
      >
        <component :is="perk.icon" class="size-3.5 text-primary shrink-0" aria-hidden="true" />
        <span class="truncate">{{ perk.label }}</span>
      </div>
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
import { computed } from 'vue'
import { ArrowRight, BookmarkCheck, CloudUpload, Database, Sparkles } from '@lucide/vue'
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

const unlockPerks = computed(() => [
  { icon: Sparkles, label: translate('guest.dialogUnlockAi') },
  { icon: Database, label: translate('guest.dialogUnlockKb') },
  { icon: CloudUpload, label: translate('guest.dialogUnlockCloud') },
])
</script>
