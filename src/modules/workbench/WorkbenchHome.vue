<template>
  <WorkspacePage
    class="workbench-home"
    title-id="workbench-title"
    :title="translate(creationExpanded ? 'workbench.createTitle' : 'workbench.library')"
    scene="creation"
    :compact="!creationExpanded"
    aria-labelledby="workbench-title"
  >
    <template v-if="filtering" #actions>
      <Button
        :variant="creationExpanded ? 'outline' : 'default'"
        :aria-expanded="creationExpanded"
        :aria-controls="creationId"
        @click="creationExpanded = !creationExpanded"
      >
        <ChevronUp v-if="creationExpanded" class="size-4" aria-hidden="true" />
        <Plus v-else class="size-4" aria-hidden="true" />
        {{ translate(creationExpanded ? 'workbench.hideCreation' : 'workbench.showCreation') }}
      </Button>
    </template>
    <template #stage>
      <div v-show="creationExpanded" :id="creationId" class="creation-options">
        <section class="min-w-0 space-y-2" :aria-labelledby="`${creationId}-ai`">
          <h2 :id="`${creationId}-ai`" class="workspace-section-title flex items-center gap-2">
            <NotebookPen class="size-5 text-primary" aria-hidden="true" />
            {{ translate('workbench.quickCreate') }}
          </h2>
          <Card
            class="creation-composer-card rounded-2xl border-card shadow-[var(--shadow-raised)] focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/12 transition-[border-color,box-shadow]"
          >
            <TopicCreationForm
              @open="emit('open', $event)"
              @browse-templates="emit('navigate', 'templates')"
              @request-login="emit('requestLogin', $event)"
            />
          </Card>
        </section>
        <section class="manual-creation min-w-0" :aria-labelledby="`${creationId}-manual`">
          <h2 :id="`${creationId}-manual`" class="workspace-section-title flex items-center gap-2">
            <PenLine class="size-5 text-primary" aria-hidden="true" />
            {{ translate('workbench.directEdit') }}
          </h2>
          <div class="mt-2 grid flex-1 auto-rows-fr gap-3">
            <Button
              variant="outline"
              class="manual-action min-w-0 justify-start gap-3.5 whitespace-normal rounded-xl px-5 text-left text-body font-semibold"
              :disabled="!!session.me && !canCreateDeck"
              :aria-describedby="
                session.me && !canCreateDeck ? `${creationId}-blank-hint` : undefined
              "
              @click="emit('createBlank', $event)"
            >
              <img
                src="@/assets/studio/new-slide.svg"
                alt=""
                width="66"
                height="52"
                draggable="false"
              />
              {{ translate('workbench.blankDeck') }}
              <ArrowUpRight class="ml-auto size-5 text-muted-foreground" aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              class="manual-action min-w-0 justify-start gap-3.5 whitespace-normal rounded-xl px-5 text-left text-body font-semibold"
              @click="emit('chooseImport', $event)"
            >
              <img
                src="@/assets/studio/import-folder.svg"
                alt=""
                width="66"
                height="52"
                draggable="false"
              />
              {{ translate('workbench.importPptx') }}
              <ArrowUpRight class="ml-auto size-5 text-muted-foreground" aria-hidden="true" />
            </Button>
          </div>
          <p
            v-if="session.me && !canCreateDeck"
            :id="`${creationId}-blank-hint`"
            class="mt-2 text-sm text-muted-foreground"
          >
            {{ translate('workbench.noCreatePermission') }}
          </p>
        </section>
      </div>
    </template>

    <section class="library-wall recent-section" aria-labelledby="library-title">
      <DeckOverview
        v-if="session.me"
        :key="revision"
        @filter-context="setFilterContext"
        @downloads="emit('navigate', 'downloads')"
        @open="(deckId, saveVersion) => emit('open', deckId, saveVersion)"
      >
        <template #heading="{ status, query }">
          <h2 id="library-title" class="workspace-section-title">
            {{
              status === 'trashed'
                ? translate('workbench.trashTitle')
                : status === 'archived'
                  ? translate('workbench.archiveTitle')
                  : query
                    ? translate('workbench.searchResults')
                    : translate('workbench.recentDecks')
            }}
          </h2>
        </template>
      </DeckOverview>
      <PublicShowcaseOverview
        v-else
        @open-local="emit('openLocal', $event)"
        @request-login="emit('requestLogin', $event)"
      />
    </section>
  </WorkspacePage>
</template>
<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { ArrowUpRight, ChevronUp, PenLine, Plus, NotebookPen } from '@lucide/vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import { useLocale } from './messages'
import { useSession } from '../identity/session'
import WorkspacePage from '../ui/WorkspacePage.vue'
import DeckOverview from './DeckOverview.vue'
import PublicShowcaseOverview from './PublicShowcaseOverview.vue'
import TopicCreationForm from './TopicCreationForm.vue'
import type { PptistDocument } from '../editor/pptist-adapter'

defineProps<{ revision?: number }>()

const emit = defineEmits<{
  createBlank: [event: MouseEvent]
  chooseImport: [event: MouseEvent]
  navigate: [view: 'templates' | 'downloads']
  open: [deckId: string, saveVersion?: boolean]
  openLocal: [payload: { document: PptistDocument; title: string; trigger: HTMLElement | null }]
  requestLogin: [
    payload: { trigger: HTMLElement | null; intentSummary: string; preservedTopic: string },
  ]
}>()

const session = useSession()
const { translate } = useLocale()
const canCreateDeck = computed(() => !!session.me?.personalActions.includes('deck.create'))

const creationId = useId()
const filtering = ref(false),
  creationExpanded = ref(true)
function setFilterContext(value: boolean) {
  filtering.value = value
  creationExpanded.value = !value
}
</script>
<style scoped>
.creation-options {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(280px, 0.42fr);
  gap: clamp(26px, 2.2vw, 36px);
  margin-block-start: calc(var(--workspace-gap) - 4px);
}
.manual-creation {
  display: flex;
  flex-direction: column;
  max-block-size: 258px;
}
.manual-action {
  min-height: 76px;
  border-color: var(--card);
  box-shadow: var(--shadow-raised);
}
.manual-action img {
  flex: none;
  pointer-events: none;
  filter: drop-shadow(0 4px 3px rgb(28 68 49 / 13%));
}
.manual-action:enabled:is(:hover, :focus-visible) {
  border-color: var(--brand-fold);
  background-color: var(--card);
  box-shadow: var(--shadow-paper);
  color: var(--primary);
}
.manual-action:disabled img {
  filter: grayscale(0.8);
  opacity: 0.65;
}
@media (prefers-reduced-motion: no-preference) {
  .manual-action img {
    transition: transform var(--motion-standard) ease-out;
  }
  .manual-action:enabled:is(:hover, :focus-visible) img {
    transform: translateY(-2px) rotate(-4deg);
  }
}
</style>
