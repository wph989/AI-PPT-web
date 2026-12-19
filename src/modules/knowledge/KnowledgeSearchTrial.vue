<template>
  <section class="space-y-4" :aria-label="translate('knowledge.detail.sourceSearchTrial')">
    <p v-if="!allowed" class="text-sm text-muted-foreground" role="status">
      {{ translate('knowledge.detail.searchPermission') }}
    </p>
    <div v-else class="grid grid-cols-1 gap-6 xl:grid-cols-[340px_minmax(0,1fr)] items-start">
      <!-- 左栏：检索测试参数与输入（参考 Dify Hit Testing 布局） -->
      <div class="rounded-xl border border-border bg-secondary/40 p-4 space-y-4">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-semibold text-foreground">
            {{ translate('knowledge.detail.searchTrial') }}
          </h3>
          <Button
            variant="ghost"
            size="xs"
            :disabled="busy || decks.busy || !!command"
            :title="command ? translate('knowledge.detail.waitToRefreshDecks') : undefined"
            @click="decks.reload()"
          >
            {{ translate('knowledge.detail.refreshDecks') }}
          </Button>
        </div>

        <p
          v-if="decksLoaded && !decks.items.length"
          class="text-xs text-muted-foreground"
          role="status"
        >
          {{ translate('knowledge.detail.noSearchDecks') }}
        </p>

        <form class="space-y-3.5" @submit.prevent="search">
          <FormField
            class="space-y-1.5"
            :id="deckSelectId"
            :label="translate('knowledge.detail.searchDeck')"
          >
            <Select
              :id="deckSelectId"
              :model-value="deckId || undefined"
              :options="deckOptions"
              :placeholder="translate('knowledge.detail.selectDeck')"
              :disabled="busy || !!command"
              size="sm"
              class="w-full"
              @update:model-value="deckId = String($event ?? '')"
            />
          </FormField>

          <LoadMoreButton
            v-if="decks.nextCursor"
            :disabled="busy || decks.busy || !!command"
            @click="decks.more()"
          >
            {{ translate('knowledge.detail.moreDecks') }}
          </LoadMoreButton>

          <FormField
            class="space-y-1.5"
            :id="kindSelectId"
            :label="translate('knowledge.detail.searchChannel')"
          >
            <Select
              :id="kindSelectId"
              v-model="kind"
              :options="kindOptions"
              :disabled="busy || !!command"
              size="sm"
              class="w-full"
            />
          </FormField>

          <FormField
            class="space-y-1.5"
            :id="queryInputId"
            :label="translate('knowledge.detail.searchQuery')"
          >
            <Textarea
              :id="queryInputId"
              v-model="query"
              :rows="4"
              :maxlength="2000"
              :disabled="busy || !!command"
            />
          </FormField>

          <div class="flex flex-wrap items-center gap-2 pt-1">
            <Button
              class="w-full"
              :disabled="busy || !!searchBlock"
              :title="searchBlock || undefined"
              type="submit"
            >
              {{ translate('knowledge.detail.trySearch') }}
            </Button>
            <Button
              v-if="command"
              variant="secondary"
              size="sm"
              class="w-full"
              :disabled="busy"
              @click="reconcile"
            >
              {{
                command.taskId
                  ? translate('knowledge.detail.refreshSearch')
                  : translate('knowledge.detail.verifySearch')
              }}
            </Button>
            <Button
              v-if="result && !['queued', 'running'].includes(result.status)"
              variant="outline"
              size="sm"
              class="w-full"
              :disabled="busy"
              @click="reset"
            >
              {{ translate('knowledge.detail.newSearch') }}
            </Button>
          </div>
        </form>
      </div>

      <!-- 右栏：召回分块命中结果 -->
      <div class="min-w-0 space-y-3">
        <p v-if="busy || decks.busy" class="text-sm text-muted-foreground" role="status">
          {{ busy ? busyText : translate('knowledge.detail.loadingDecks') }}
        </p>
        <Alert v-if="error || decks.error" tone="error">{{ error || decks.error }}</Alert>

        <div
          v-if="!result && !busy && !error"
          class="rounded-xl border border-dashed border-border bg-secondary/30 px-6 py-12 text-center text-sm text-muted-foreground"
        >
          {{ translate('knowledge.detail.enterSearchQuery') }}
        </div>

        <template v-if="result">
          <p v-if="result.outcome === 'empty'" class="text-sm text-muted-foreground" role="status">
            {{ translate('knowledge.detail.noSearchResults') }}
          </p>
          <p
            v-if="result.outcome === 'pending'"
            class="text-sm text-muted-foreground"
            role="status"
          >
            {{ translate('knowledge.detail.searchPending') }}
          </p>
          <Alert v-if="result.failure" tone="error">{{ result.failure.message }}</Alert>
          <Alert v-if="result.degradedStages.length" tone="warning">
            {{ translate('knowledge.detail.degradedSearch') }}{{ result.degradedStages.join('、') }}
          </Alert>
          <Alert v-for="warning in result.warnings" :key="warning" tone="warning">
            {{ warning }}
          </Alert>
          <article
            v-for="(hit, idx) in result.hits"
            :key="hit.id"
            class="space-y-2 rounded-xl border border-border bg-card p-4 break-words transition-colors hover:border-[var(--status-brand-border)]"
          >
            <div class="flex items-center justify-between gap-2">
              <strong class="text-sm font-semibold text-foreground">{{ hit.title }}</strong>
              <Badge tone="brand" effect="soft" class="tabular-nums"> #{{ idx + 1 }} </Badge>
            </div>
            <p class="text-[13.5px] leading-relaxed text-foreground">{{ hit.excerpt }}</p>
            <small v-if="hit.kind === 'web'" class="block text-xs text-muted-foreground">
              <a
                v-if="externalLink(hit.url, true)"
                :href="externalLink(hit.url, true)"
                target="_blank"
                rel="noopener noreferrer"
                class="font-medium text-primary hover:underline"
                >{{ translate('knowledge.detail.openWebSource') }}</a
              >
              <span v-else>{{ translate('knowledge.detail.missingWebUrl') }}</span>
              {{
                translate('knowledge.detail.crawlMetadata', {
                  license: licenseNames[hit.licenseStatus],
                  date: formatDateTime(hit.fetchedAt, translate('knowledge.detail.unknownTime')),
                })
              }}
            </small>
            <small v-else class="block text-xs text-muted-foreground">
              {{ hit.location || translate('knowledge.detail.missingLocation') }}
              {{ translate('knowledge.detail.externalVersion') }}
              {{ hit.sourceVersionId || translate('knowledge.detail.externalSource') }}
            </small>
          </article>
        </template>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, onBeforeUnmount, reactive, ref, useId, watch } from 'vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Select from '@/components/ui/Select.vue'
import Textarea from '@/components/ui/Textarea.vue'
import type {
  KnowledgeBase,
  Deck,
  DeckList,
  SourcePolicyRevision,
  SearchInput,
  SearchResult,
  Accepted,
} from '@aippt/protocol/types'
import { api, isOutcomeUnknown, isAccessDenied } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import { formatDateTime } from '../shared/format'
import { useSession } from '../identity/session'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { externalLink, licenseNames } from './source-links'

const props = defineProps<{ knowledge: KnowledgeBase; actions: string[]; shown: boolean }>()
const emit = defineEmits<{ locked: [boolean] }>()
const session = useSession()
const allowed = computed(
  () =>
    props.actions.includes('source.search') && !!session.me?.personalActions.includes('deck.read')
)
const deckSelectId = useId(),
  kindSelectId = useId(),
  queryInputId = useId()
const kindOptions: { label: string; value: SearchInput['kind'] }[] = [
  {
    get label() {
      return translate('knowledge.detail.currentKnowledge')
    },
    value: 'knowledge',
  },
  {
    get label() {
      return translate('knowledge.detail.webFacts')
    },
    value: 'web',
  },
]
const decksLoaded = ref(false),
  deckId = ref(''),
  query = ref(''),
  kind = ref<SearchInput['kind']>('knowledge'),
  busy = ref(false),
  busyText = ref(''),
  error = ref(''),
  result = ref<SearchResult | null>(null)
const deckOptions = computed(() =>
  decks.items.map((deck) => ({ label: deck.title, value: deck.id }))
)
const command = ref<{
  body: SearchInput
  key: string
  taskId?: string
  attempted?: boolean
} | null>(null)
const searchBlock = computed(() => {
  if (command.value)
    return command.value.taskId
      ? translate('knowledge.detail.finishSearchFirst')
      : translate('knowledge.detail.verifySearchFirst')
  if (!deckId.value) return translate('knowledge.detail.chooseSearchDeck')
  return query.value.trim() ? '' : translate('knowledge.detail.enterSearchQuery')
})
let epoch = 0
const ownerId = session.me?.user.id ?? ''
const denied = (failure: unknown) => isAccessDenied(failure)
const decks = reactive(
  useAppendList<Deck>({
    canRead: () => allowed.value,
    key: (deck) => deck.id,
    get failureText() {
      return translate('knowledge.detail.searchDecksFailed')
    },
    async read(cursor) {
      const params = new URLSearchParams({ limit: '20' })
      if (cursor) params.set('cursor', cursor)
      const { data } = await api.request<DeckList>(`/decks?${params}`, { schema: 'DeckList' })
      decksLoaded.value = true
      return data
    },
    onFailure(failure) {
      if (!denied(failure)) return
      result.value = null
      forgetDecks()
    },
  })
)
function forgetDecks() {
  decks.items = []
  decks.nextCursor = null
  decksLoaded.value = false
  deckId.value = ''
}
watch(
  [() => props.actions.join(','), () => session.me?.user.id],
  () => {
    epoch++
    if (!allowed.value) {
      decks.clear()
      forgetDecks()
      command.value = null
      result.value = null
      error.value = ''
    }
  },
  { flush: 'sync' }
)
watch(
  () => !!command.value && !command.value.taskId,
  (locked) => emit('locked', locked),
  { immediate: true }
)
let active = true
const scope = () =>
  props.knowledge.workspaceId ? { workspaceId: props.knowledge.workspaceId } : {}
async function run(
  action: () => Promise<void>,
  text = translate('knowledge.detail.loadingSearchStatus')
) {
  if (busy.value) return
  busy.value = true
  busyText.value = text
  error.value = ''
  try {
    await action()
  } catch (failure) {
    if (!active) return
    if (denied(failure)) {
      result.value = null
      forgetDecks()
    }
    error.value =
      failure instanceof Error ? failure.message : translate('knowledge.detail.searchFailed')
  } finally {
    if (active) busy.value = false
  }
}
async function perform() {
  if (!allowed.value || session.me?.user.id !== ownerId) return
  const sent = command.value
  if (!sent) return
  if (!sent.taskId) {
    const replaying = sent.attempted === true
    sent.attempted = true
    let accepted: Accepted
    try {
      accepted = (
        await api.request<Accepted>('/searches', {
          method: 'POST',
          body: sent.body,
          idempotencyKey: sent.key,
          schema: 'Accepted',
          ...scope(),
        })
      ).data
    } catch (failure) {
      if (active && !replaying && !isOutcomeUnknown(failure)) command.value = null
      throw failure
    }
    if (!active) return
    sent.taskId = accepted.taskId
  }
  const data = (
    await api.request<SearchResult>(`/searches/${sent.taskId}`, {
      schema: 'SearchResult',
      ...scope(),
    })
  ).data
  if (active) result.value = data
}
async function search() {
  if (!allowed.value || command.value || !deckId.value || !query.value.trim()) return
  const generation = epoch,
    actor = session.me?.user.id
  await run(async () => {
    const policy = (
      await api.request<SourcePolicyRevision>(`/decks/${deckId.value}/source-policy`, {
        schema: 'SourcePolicyRevision',
      })
    ).data
    if (kind.value === 'knowledge' && !policy.policy.knowledgeBaseIds.includes(props.knowledge.id))
      throw new Error(translate('knowledge.detail.knowledgeNotEnabled'))
    if (kind.value === 'web' && (policy.policy.mode !== 'mixed' || !policy.policy.webSearch))
      throw new Error(translate('knowledge.detail.webNotEnabled'))
    if (!active || generation !== epoch || actor !== session.me?.user.id || !allowed.value) return
    command.value = {
      key: crypto.randomUUID(),
      body: {
        deckId: deckId.value,
        query: query.value.trim(),
        kind: kind.value,
        sourcePolicyVersion: policy.version,
        limit: 10,
      },
    }
    await perform()
  }, translate('knowledge.detail.searching'))
}
const reconcile = () => run(perform)
function reset() {
  command.value = null
  result.value = null
  error.value = ''
  if (!decksLoaded.value) void decks.reload()
}
watch(
  () => props.shown && allowed.value,
  (ready) => {
    if (ready && !decksLoaded.value) void decks.reload()
  },
  { immediate: true }
)
onBeforeUnmount(() => {
  active = false
  emit('locked', false)
})
</script>
