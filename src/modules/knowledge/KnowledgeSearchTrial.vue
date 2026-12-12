<template>
  <section
    class="mt-6 space-y-4 border-t border-border pt-5"
    :aria-label="translate('knowledge.detail.sourceSearchTrial')"
  >
    <div>
      <h3 class="text-base font-semibold text-foreground">
        {{ translate('knowledge.detail.searchTrial') }}
      </h3>
    </div>
    <p v-if="!allowed" class="text-sm text-muted-foreground" role="status">
      {{ translate('knowledge.detail.searchPermission') }}
    </p>
    <template v-else>
      <Button
        variant="outline"
        size="sm"
        :disabled="busy || decks.busy || !!command"
        :title="command ? translate('knowledge.detail.waitToRefreshDecks') : undefined"
        @click="decks.reload()"
      >
        {{ translate('knowledge.detail.refreshDecks') }}
      </Button>
      <p
        v-if="decksLoaded && !decks.items.length"
        class="text-sm text-muted-foreground"
        role="status"
      >
        {{ translate('knowledge.detail.noSearchDecks') }}
      </p>
      <form class="flex flex-wrap items-end gap-4" @submit.prevent="search">
        <FormField
          class="min-w-[200px] flex-1 space-y-1.5"
          :id="deckSelectId"
          :label="translate('knowledge.detail.searchDeck')"
        >
          <Select
            :id="deckSelectId"
            :model-value="deckId || undefined"
            :options="deckOptions"
            :placeholder="translate('knowledge.detail.selectDeck')"
            :disabled="busy || !!command"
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
          class="min-w-[180px] flex-1 space-y-1.5"
          :id="kindSelectId"
          :label="translate('knowledge.detail.searchChannel')"
        >
          <Select
            :id="kindSelectId"
            v-model="kind"
            :options="kindOptions"
            :disabled="busy || !!command"
            class="w-full"
          />
        </FormField>
        <FormField
          class="min-w-[260px] flex-[2] space-y-1.5"
          :id="queryInputId"
          :label="translate('knowledge.detail.searchQuery')"
        >
          <Input
            :id="queryInputId"
            v-model="query"
            maxlength="2000"
            :disabled="busy || !!command"
          />
        </FormField>
        <Button :disabled="busy || !!searchBlock" :title="searchBlock || undefined" type="submit">
          {{ translate('knowledge.detail.trySearch') }}
        </Button>
      </form>
      <div class="flex flex-wrap items-center gap-2">
        <Button v-if="command" variant="secondary" size="sm" :disabled="busy" @click="reconcile">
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
          :disabled="busy"
          @click="reset"
        >
          {{ translate('knowledge.detail.newSearch') }}
        </Button>
      </div>
      <p v-if="busy || decks.busy" class="text-sm text-muted-foreground" role="status">
        {{ busy ? busyText : translate('knowledge.detail.loadingDecks') }}
      </p>
      <Alert v-if="error || decks.error" tone="error">{{ error || decks.error }}</Alert>
      <template v-if="result">
        <p v-if="result.outcome === 'empty'" class="text-sm text-muted-foreground" role="status">
          {{ translate('knowledge.detail.noSearchResults') }}
        </p>
        <p v-if="result.outcome === 'pending'" class="text-sm text-muted-foreground" role="status">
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
          v-for="hit in result.hits"
          :key="hit.id"
          class="space-y-2 rounded-xl border border-border bg-background/70 p-4 break-words"
        >
          <strong class="block text-sm font-semibold text-foreground">{{ hit.title }}</strong>
          <p class="text-sm leading-relaxed text-foreground">{{ hit.excerpt }}</p>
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
          <small v-else class="block text-xs text-muted-foreground"
            >{{ hit.location || translate('knowledge.detail.missingLocation') }}
            {{ translate('knowledge.detail.externalVersion') }}
            {{ hit.sourceVersionId || translate('knowledge.detail.externalSource') }}</small
          >
        </article>
      </template>
    </template>
  </section>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, onBeforeUnmount, reactive, ref, useId, watch } from 'vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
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
// shown：检索页签当前是否显示；面板随工作区一起创建，第一次显示时才读取可用文稿。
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
// 可用文稿是否已经读到；没读到时回到页签或点“重新检索”会再读一次。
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
// “试用检索”置灰时的原因；读取中另有可见状态。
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
// 检索要选一份文稿；文稿列表的读取状态独立于检索请求。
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
// 读取被拒：已读到的文稿和当前选择一并作废，失败说明保留。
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
      // 权限收回时连同在途的读取一起作废。
      decks.clear()
      forgetDecks()
      command.value = null
      result.value = null
      error.value = ''
    }
  },
  { flush: 'sync' }
)
// 尚无任务身份的检索不能随切库销毁，否则未知受理只能换键重发；读取文稿和结果不占用工作区。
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
      // 首次发送且结果明确（被拒绝或没有发出）才能重新编辑；重放失败不能证明原检索没有受理。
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
    // 现有检索受文稿策略约束；先核对当前渠道已启用，不能暗改策略或伪造独立检索渠道。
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
// 页签显示出来而文稿还没读到时自动读一次，不用先点按钮。
watch(
  () => props.shown && allowed.value,
  (ready) => {
    if (ready && !decksLoaded.value) void decks.reload()
  },
  { immediate: true }
)
onBeforeUnmount(() => {
  active = false
  // 检索命令只在这个面板里；面板卸载后没有可核对的请求，不能让工作区继续被它占着。
  emit('locked', false)
})
</script>
