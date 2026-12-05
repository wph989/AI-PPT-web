<template>
  <section
    class="workbench-home mx-auto w-full max-w-[1680px] px-[var(--workspace-gutter)] pt-12 pb-14 space-y-14"
    aria-labelledby="workbench-title"
  >
    <div class="mx-auto w-full max-w-[820px]">
      <header class="mb-7 text-center space-y-2.5">
        <h1
          id="workbench-title"
          class="text-headline font-semibold tracking-[-0.025em] leading-[1.3] text-foreground"
        >
          {{ translate('workbench.createTitle') }}
        </h1>
      </header>

      <Card
        as="section"
        :aria-label="translate('workbench.quickCreate')"
        class="creation-composer-card rounded-2xl border-input bg-card shadow-[0_4px_20px_rgba(0,0,0,0.05),0_1px_3px_rgba(0,0,0,0.04)] focus-within:border-primary/70 focus-within:ring-[3px] focus-within:ring-primary/12 transition-[border-color,box-shadow] duration-[160ms] ease-[var(--ease-apple)]"
      >
        <TopicCreationForm
          ref="topicForm"
          @open="emit('open', $event)"
          @browse-templates="emit('navigate', 'templates')"
        >
          <template #extra-actions>
            <Separator orientation="vertical" class="h-4 mx-0.5 hidden sm:block" />
            <Button
              variant="ghost"
              size="sm"
              :disabled="!canCreateDeck"
              :title="canCreateDeck ? translate('workbench.blankDeckTitle') : createBlocked"
              @click="emit('createBlank', $event)"
            >
              <AppIcon name="plus" />
              {{ translate('workbench.blankDeck') }}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              :disabled="!canCreateDeck"
              :title="canCreateDeck ? translate('workbench.importPptxTitle') : createBlocked"
              @click="emit('chooseImport', $event)"
            >
              <AppIcon name="upload" />
              {{ translate('workbench.importPptx') }}
            </Button>
          </template>
        </TopicCreationForm>
      </Card>
    </div>

    <section class="library-wall recent-section" aria-labelledby="library-title">
      <DeckOverview
        :key="revision"
        @downloads="emit('navigate', 'downloads')"
        @choose-import="emit('chooseImport', $event)"
        @open="(deckId, saveVersion) => emit('open', deckId, saveVersion)"
      >
        <template #heading>
          <h2
            id="library-title"
            class="text-[21px] font-semibold tracking-[-0.015em] text-foreground"
          >
            {{ translate('workbench.recentDecks') }}
          </h2>
        </template>
      </DeckOverview>
    </section>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Separator from '@/components/ui/Separator.vue'
import { useLocale } from './messages'
import { useSession } from '../identity/session'
import AppIcon from '../ui/AppIcon.vue'
import DeckOverview from './DeckOverview.vue'
import TopicCreationForm from './TopicCreationForm.vue'

defineProps<{ revision?: number }>()

/** Gamma 风格焦点工作台：上方居中叙事起稿区，下方清爽高质感最近文稿网格。 */
const emit = defineEmits<{
  createBlank: [event: MouseEvent]
  chooseImport: [event: MouseEvent]
  navigate: [view: 'templates' | 'downloads']
  open: [deckId: string, saveVersion?: boolean]
}>()

const session = useSession()
const { translate } = useLocale()
const canCreateDeck = computed(() => !!session.me?.personalActions.includes('deck.create'))
const createBlocked = computed(() => translate('workbench.noCreatePermission'))

const topicForm = ref<InstanceType<typeof TopicCreationForm>>()
defineExpose({
  /** 焦点快速回到创作输入框，已输入内容保持不变。 */
  async focusAiCreation() {
    await nextTick()
    topicForm.value?.focus()
  },
})
</script>
