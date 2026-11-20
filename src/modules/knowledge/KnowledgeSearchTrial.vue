<template>
  <section class="search-trial" aria-label="来源检索试用">
    <h3>检索试用</h3>
    <p class="muted">
      选择文稿后按当前来源策略检索。网页事实检索只在文稿允许联网来源时开放，结果需要人工核对后才能引用。
    </p>
    <p v-if="!allowed" role="status">需要资料检索及文稿读取权限。</p>
    <template v-else>
      <ElButton :disabled="busy || !!command" @click="loadDecks()" native-type="button"
        >读取可用文稿</ElButton
      >
      <form @submit.prevent="search">
        <label
          >检索文稿<select v-model="deckId" aria-label="检索文稿" :disabled="busy || !!command">
            <option value="">请选择文稿</option>
            <option v-for="deck in decks" :key="deck.id" :value="deck.id">{{ deck.title }}</option>
          </select></label
        >
        <LoadMoreButton
          v-if="deckCursor"
          native-type="button"
          :disabled="busy || !!command"
          @click="loadDecks(true)"
        >
          加载更多文稿
        </LoadMoreButton>
        <label
          >检索渠道<select v-model="kind" aria-label="检索渠道" :disabled="busy || !!command">
            <option value="knowledge">当前知识库</option>
            <option value="web">网页事实资料</option>
          </select></label
        >
        <label
          >检索关键词<input v-model="query" maxlength="2000" :disabled="busy || !!command"
        /></label>
        <ElButton :disabled="busy || !!command || !deckId || !query.trim()" native-type="submit"
          >试用检索</ElButton
        >
      </form>
      <ElButton v-if="command" :disabled="busy" @click="reconcile" native-type="button">
        {{ command.taskId ? '刷新检索结果' : '核对原检索请求' }}
      </ElButton>
      <ElButton
        v-if="result && !['queued', 'running'].includes(result.status)"
        :disabled="busy"
        @click="reset"
        native-type="button"
      >
        重新检索
      </ElButton>
      <p v-if="busy" role="status">正在读取检索状态…</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <template v-if="result">
        <p v-if="result.outcome === 'empty'" role="status">当前来源没有匹配内容。</p>
        <p v-if="result.outcome === 'pending'" role="status">检索任务正在处理，请刷新结果。</p>
        <p v-if="result.failure" class="error" role="alert">{{ result.failure.message }}</p>
        <p v-if="result.degradedStages.length" class="design-notice">
          部分检索阶段降级：{{ result.degradedStages.join('、') }}
        </p>
        <p v-for="warning in result.warnings" :key="warning" class="design-notice">{{ warning }}</p>
        <article v-for="hit in result.hits" :key="hit.id">
          <strong>{{ hit.title }}</strong>
          <p>{{ hit.excerpt }}</p>
          <small v-if="hit.kind === 'web'" class="result-meta">
            <a
              v-if="safeLink(hit.url)"
              :href="safeLink(hit.url)"
              target="_blank"
              rel="noopener noreferrer"
              >打开网页来源</a
            >
            <span v-else>未提供网页地址</span>
            · 许可{{ licenseNames[hit.licenseStatus] }} · 抓取于{{ formatFetchedAt(hit.fetchedAt) }}
          </small>
          <small v-else class="result-meta"
            >{{ hit.location || '未提供来源位置' }} · 版本
            {{ hit.sourceVersionId || '外部来源' }}</small
          >
        </article>
      </template>
    </template>
  </section>
</template>
<script setup lang="ts">
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { ElButton } from 'element-plus'

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type {
  KnowledgeBase,
  Deck,
  DeckList,
  SourcePolicyRevision,
  SearchInput,
  SearchResult,
  Accepted,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
const props = defineProps<{ knowledge: KnowledgeBase; actions: string[] }>()
const emit = defineEmits<{ locked: [boolean] }>()
const session = useSession()
const allowed = computed(
  () =>
    props.actions.includes('source.search') && !!session.me?.personalActions.includes('deck.read')
)
const decks = ref<Deck[]>([]),
  deckCursor = ref<string | null>(null),
  deckId = ref(''),
  query = ref(''),
  kind = ref<SearchInput['kind']>('knowledge'),
  busy = ref(false),
  error = ref(''),
  result = ref<SearchResult | null>(null)
const command = ref<{
  body: SearchInput
  key: string
  taskId?: string
  attempted?: boolean
} | null>(null)
let epoch = 0
const ownerId = session.me?.user.id ?? ''
watch(
  [() => props.actions.join(','), () => session.me?.user.id],
  () => {
    epoch++
    if (!allowed.value) {
      decks.value = []
      deckCursor.value = null
      deckId.value = ''
      command.value = null
      result.value = null
      error.value = '当前没有资料检索或文稿读取权限。'
    }
  },
  { flush: 'sync' }
)
// 尚无任务身份的检索不能随切库销毁，否则未知受理只能换键重发。
watch(
  () => busy.value || (!!command.value && !command.value.taskId),
  (locked) => emit('locked', locked),
  { immediate: true }
)
let active = true
const scope = () =>
  props.knowledge.workspaceId ? { workspaceId: props.knowledge.workspaceId } : {}
async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch (failure) {
    if (!active) return
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
      result.value = null
      decks.value = []
      deckId.value = ''
      deckCursor.value = null
    }
    error.value = failure instanceof Error ? failure.message : '检索失败'
  } finally {
    if (active) busy.value = false
  }
}
async function loadDecks(append = false) {
  if (!allowed.value) return
  await run(async () => {
    const params = new URLSearchParams({ limit: '20' })
    if (append && deckCursor.value) params.set('cursor', deckCursor.value)
    const page = (await api.request<DeckList>(`/decks?${params}`, { schema: 'DeckList' })).data
    if (!active) return
    decks.value = append ? [...decks.value, ...page.items] : page.items
    deckCursor.value = page.nextCursor
  })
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
      // 首次明确拒绝才能重新编辑；未知请求的重放失败不能证明原检索没有受理。
      if (
        active &&
        !replaying &&
        failure instanceof ApiError &&
        failure.status < 500 &&
        ![408, 429].includes(failure.status)
      )
        command.value = null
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
      throw new Error('此文稿尚未启用本知识库，请先在文稿资料设置中选择。')
    if (kind.value === 'web' && (policy.policy.mode !== 'mixed' || !policy.policy.webSearch))
      throw new Error('此文稿尚未允许联网检索，请先在来源策略中开启联网检索事实资料。')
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
  })
}
const reconcile = () => run(perform)
function reset() {
  command.value = null
  result.value = null
  error.value = ''
}
onBeforeUnmount(() => {
  active = false
})
const licenseNames: Record<string, string> = {
  unknown: '未知',
  declared: '来源声明',
  verified: '已核验',
}
function formatFetchedAt(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.valueOf()) ? '时间未知' : date.toLocaleString('zh-CN')
}
function safeLink(value?: string) {
  if (!value) return undefined
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : undefined
  } catch {
    return undefined
  }
}
</script>
<style scoped>
.search-trial {
  border-top: 1px solid #dbe3f1;
  margin-top: 24px;
  padding-top: 20px;
}
form {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: end;
  margin: 16px 0;
}
label {
  display: grid;
  gap: 8px;
}
article {
  padding: 16px;
  border: 1px solid #dbe3f1;
  margin: 16px 0;
  overflow-wrap: anywhere;
}
.result-meta {
  display: block;
  color: #52647d;
}
.result-meta a {
  color: #3157d5;
}
</style>
