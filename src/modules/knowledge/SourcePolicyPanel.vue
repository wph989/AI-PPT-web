<template>
  <div ref="policyRoot" class="mt-6">
    <Accordion v-model="policyExpanded">
      <AccordionItem value="policy" :title="factsOnly ? '知识库与资料范围' : '资料与配图来源'">
        <div class="space-y-4">
          <p v-if="!canRead" class="text-sm text-muted-foreground" role="status">
            当前账号没有文稿来源读取权限。
          </p>
          <Alert v-else-if="!canEdit" tone="info">
            当前账号只能查看这份文稿的来源设置，修改需要文稿编辑权限。
          </Alert>
          <p v-if="busy" class="text-sm text-muted-foreground" role="status">正在核对资料范围…</p>
          <Alert v-if="error" tone="error">{{ error }}</Alert>
          <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
          <form v-if="draft" class="space-y-4" @submit.prevent="save">
            <div class="space-y-1.5">
              <label :for="modeSelectId" class="block text-sm font-medium text-foreground">
                事实资料范围
              </label>
              <Select
                :id="modeSelectId"
                v-model="draft.mode"
                :options="modeOptions"
                :disabled="locked"
                class="w-full"
                @change="modeChanged"
              />
            </div>
            <!-- 勾选项各自按 locked 禁用，不禁用整个分组：只读或待核对时仍然可以继续读取后面的知识库。 -->
            <fieldset
              class="min-w-0 space-y-2.5 rounded-xl border border-border bg-secondary/25 p-3.5"
            >
              <legend class="px-1 text-xs font-semibold text-foreground">知识库范围</legend>
              <Alert v-if="libraries.error" tone="error">{{ libraries.error }}</Alert>
              <p v-else-if="!libraries.items.length" class="text-xs text-muted-foreground">
                {{ libraryHint }}
              </p>
              <div class="space-y-2">
                <Checkbox
                  v-for="library in libraries.items"
                  :key="library.id"
                  :model-value="draft.knowledgeBaseIds.includes(library.id)"
                  :disabled="locked"
                  @update:model-value="toggleLibrary(library.id, $event)"
                >
                  {{ library.name }}
                </Checkbox>
              </div>
              <p
                v-for="id in draft.knowledgeBaseIds.filter(
                  (id) => !libraries.items.some((item) => item.id === id)
                )"
                :key="id"
                class="text-xs text-muted-foreground"
              >
                已选知识库：{{ id }}（保留原选择）
              </p>
              <p v-if="draft.sourceVersionIds.length" class="text-xs text-muted-foreground">
                已固定 {{ draft.sourceVersionIds.length }} 个资料版本，本次更改保留原版本选择。
              </p>
              <LoadMoreButton
                v-if="libraries.nextCursor"
                :disabled="libraries.busy"
                @click="libraries.more()"
              >
                加载更多知识库
              </LoadMoreButton>
            </fieldset>
            <fieldset
              v-if="!factsOnly"
              :disabled="locked"
              class="min-w-0 space-y-2.5 rounded-xl border border-border bg-secondary/25 p-3.5"
            >
              <legend class="px-1 text-xs font-semibold text-foreground">独立渠道</legend>
              <div class="space-y-2">
                <Checkbox
                  v-model="draft.webSearch"
                  :title="draft.mode !== 'mixed' ? needsMixed : undefined"
                  :disabled="locked || draft.mode !== 'mixed'"
                >
                  联网检索事实资料
                </Checkbox>
                <Checkbox
                  v-model="draft.knowledgeBaseImages"
                  :title="
                    !draft.knowledgeBaseIds.length && !draft.sourceVersionIds.length
                      ? '先在上面选择知识库，才能从其中取图'
                      : undefined
                  "
                  :disabled="
                    locked || (!draft.knowledgeBaseIds.length && !draft.sourceVersionIds.length)
                  "
                >
                  从所选知识库或资料取图
                </Checkbox>
                <Checkbox
                  v-model="draft.imageSearch"
                  :title="draft.mode !== 'mixed' ? needsMixed : undefined"
                  :disabled="locked || draft.mode !== 'mixed'"
                >
                  联网搜索配图
                </Checkbox>
              </div>
              <p class="text-xs text-muted-foreground">
                事实资料与两种图片渠道分别控制；许可不明的图片仍需手动确认。
              </p>
            </fieldset>
            <div class="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" :disabled="busy" @click="load">
                {{ pending ? '核对原来源设置' : '刷新来源设置' }}
              </Button>
              <Button
                v-if="pending && frozen"
                variant="secondary"
                size="sm"
                :disabled="busy || !canEdit"
                @click="save"
              >
                核对原来源保存请求
              </Button>
              <Button v-if="!pending" size="sm" :disabled="busy || !canEdit" type="submit">
                保存来源范围
              </Button>
            </div>
            <Alert v-if="pending" tone="warning" role="status">
              保存结果待核对，原选择和请求身份已保留；可读取当前设置或按原身份核对保存请求。
            </Alert>
          </form>
          <ImageSearchPanel
            v-if="current && !factsOnly"
            :key="deckId"
            :deck-id="deckId"
            :policy="current"
            :replacement-target="imageTarget"
            @changed="emit('changed')"
          />
        </div>
      </AccordionItem>
    </Accordion>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, useId, watch, nextTick } from 'vue'
import type {
  KnowledgeBase,
  KnowledgeList,
  SourcePolicy,
  SourcePolicyRevision,
} from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Select from '@/components/ui/Select.vue'
import { recoverySession } from '../shared/recovery-storage'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { api, ApiError, isOutcomeUnknown } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import { useSession } from '../identity/session'
import ImageSearchPanel from './ImageSearchPanel.vue'
import {
  readSourcePolicyRequest,
  sourcePolicyRecoveryKey,
  type SourcePolicyRequest,
} from './source-policy-recovery'
const props = defineProps<{
    deckId: string
    imageTarget?: { slideId: string; elementId: string; altText: string }
    initialOpen?: boolean
    factsOnly?: boolean
  }>(),
  emit = defineEmits<{ changed: [] }>(),
  session = useSession(),
  owner = session.me!.user.id
const canRead = computed(
    () => session.me?.user.id === owner && session.me.personalActions.includes('deck.read')
  ),
  canEdit = computed(() => canRead.value && session.me?.personalActions.includes('deck.edit'))
const current = ref<SourcePolicyRevision | null>(null),
  draft = ref<SourcePolicy | null>(null),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  pending = ref(false),
  librariesLoaded = ref(false)
// 修改来源设置的控件何时锁定；继续读取知识库列表不受它限制。
const locked = computed(() => !canEdit.value || busy.value || pending.value)
const canList = computed(() => !!session.me?.personalActions.includes('knowledge.read'))
// 知识库范围为空时分别说明：没有权限、还在读取、确实没有。
const libraryHint = computed(() => {
  if (!canList.value) return '当前账号没有读取知识库的权限，这里不能选择知识库。'
  return librariesLoaded.value
    ? '还没有可以选择的个人知识库，请先到“知识库”创建。'
    : '正在读取知识库…'
})
const needsMixed = '事实资料范围选“允许所选资料与联网来源”后才能开启'
const modeSelectId = useId()
const modeOptions = [
  { label: '仅使用所选资料', value: 'selected_only' as const },
  { label: '允许所选资料与联网来源', value: 'mixed' as const },
]
const policyRoot = ref<HTMLElement>()
const policyExpanded = ref<string[]>(props.initialOpen ? ['policy'] : [])
const isPolicyOpen = computed(() => policyExpanded.value.includes('policy'))
function toggleLibrary(id: string, checked: unknown) {
  if (!draft.value) return
  const exists = draft.value.knowledgeBaseIds.includes(id)
  if (checked === true && !exists) draft.value.knowledgeBaseIds.push(id)
  else if (checked !== true && exists)
    draft.value.knowledgeBaseIds = draft.value.knowledgeBaseIds.filter((item) => item !== id)
}
watch(
  [() => props.imageTarget, current],
  async ([target]) => {
    if (!target) return
    if (!policyExpanded.value.includes('policy')) policyExpanded.value = ['policy']
    await nextTick()
    await nextTick()
    if (current.value) {
      const input = policyRoot.value?.querySelector<HTMLInputElement>('.image-search-panel input')
      input?.focus()
      input?.scrollIntoView({ block: 'nearest' })
    }
  },
  { immediate: true }
)
const frozen = ref<SourcePolicyRequest | null>(null)
let recoveryError = ''
try {
  const restored = readSourcePolicyRequest(owner, props.deckId)
  frozen.value = restored
  if (restored) {
    pending.value = true
    draft.value = structuredClone(restored.body)
  }
} catch (failure) {
  recoveryError = failure instanceof Error ? failure.message : '原来源保存请求无法恢复。'
  pending.value = true
}
let active = true
const valid = () => active && canRead.value
function modeChanged() {
  if (draft.value?.mode === 'selected_only') {
    draft.value.webSearch = false
    draft.value.imageSearch = false
  }
}
function same(a: SourcePolicy, b: SourcePolicy) {
  return (
    a.mode === b.mode &&
    a.webSearch === b.webSearch &&
    !!a.imageSearch === !!b.imageSearch &&
    !!a.knowledgeBaseImages === !!b.knowledgeBaseImages &&
    JSON.stringify(a.knowledgeBaseIds) === JSON.stringify(b.knowledgeBaseIds) &&
    JSON.stringify(a.sourceVersionIds) === JSON.stringify(b.sourceVersionIds) &&
    JSON.stringify(a.priority) === JSON.stringify(b.priority)
  )
}
// 可选择的个人知识库；它的读取状态与来源设置各自独立。
const libraries = reactive(
  useAppendList<KnowledgeBase>({
    canRead: () => valid() && canList.value,
    key: (library) => library.id,
    failureText: '知识库加载失败。',
    async read(cursor) {
      const { data } = await api.request<KnowledgeList>(
        `/knowledge-bases?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
        { schema: 'KnowledgeList' }
      )
      librariesLoaded.value = true
      return data
    },
  })
)
async function load() {
  if (busy.value || !valid()) return
  busy.value = true
  error.value = ''
  // 知识库列表和来源设置互不依赖，一起读；列表有自己的读取状态。
  void libraries.reload()
  try {
    const { data } = await api.request<SourcePolicyRevision>(
      `/decks/${props.deckId}/source-policy`,
      { schema: 'SourcePolicyRevision' }
    )
    if (!valid()) return
    if (data.deckId !== props.deckId) throw new Error('来源设置与文稿不一致。')
    current.value = data
    if (recoveryError) error.value = recoveryError
    else if (pending.value) {
      notice.value =
        draft.value && same(data.policy, draft.value)
          ? '当前来源设置已符合本次选择。'
          : '当前设置与草稿不同，请比较后重新确认保存。'
      if (draft.value && same(data.policy, draft.value)) {
        draft.value = structuredClone(data.policy)
        clearRequest()
      }
      if (!frozen.value) pending.value = false
    } else draft.value = structuredClone(data.policy)
  } catch (failure) {
    if (valid()) error.value = failure instanceof Error ? failure.message : '来源设置读取失败。'
  } finally {
    if (active) busy.value = false
  }
}
async function save() {
  if (!draft.value || !current.value || busy.value || recoveryError || !canEdit.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    // Vue的响应式代理不能交给structuredClone；只复制协议中的JSON值。
    const body = JSON.parse(JSON.stringify(draft.value)) as SourcePolicy
    if (!body.knowledgeBaseIds.length && !body.sourceVersionIds.length)
      body.knowledgeBaseImages = false
    const request = frozen.value ?? {
      version: 1 as const,
      ownerId: owner,
      deckId: props.deckId,
      key: crypto.randomUUID(),
      etag: `"${current.value.revision}"`,
      body,
    }
    // 先存原键、正文与ETag再外呼；刷新和未知重放不能变成新一次来源修改。
    recoverySession.setItem(sourcePolicyRecoveryKey(owner, props.deckId), JSON.stringify(request))
    frozen.value = request
    pending.value = true
    const { data } = await api.request<SourcePolicyRevision>(
      `/decks/${props.deckId}/source-policies`,
      {
        method: 'POST',
        body: request.body,
        idempotencyKey: request.key,
        etag: request.etag,
        schema: 'SourcePolicyRevision',
      }
    )
    if (!valid()) return
    if (data.deckId !== props.deckId) throw new Error('来源保存回执不一致。')
    clearRequest()
    current.value = data
    draft.value = structuredClone(data.policy)
    notice.value = `来源范围已保存${data.affectedCitationCount ? `，${data.affectedCitationCount} 处已有引用需关注` : ''}。`
    emit('changed')
  } catch (failure) {
    if (!valid()) return
    // 结果未知时保留原键、正文与 ETag 等待核对；其余失败说明这次保存没有执行。
    if (!isOutcomeUnknown(failure)) {
      clearRequest()
      // 版本冲突后仍保留选择：先读取当前修订，再由用户决定是否提交新命令。
      pending.value = failure instanceof ApiError && failure.status === 412
    }
    error.value = failure instanceof Error ? failure.message : '来源设置保存未确认。'
  } finally {
    if (active) busy.value = false
  }
}
function clearRequest() {
  recoverySession.removeItem(sourcePolicyRecoveryKey(owner, props.deckId))
  frozen.value = null
  pending.value = false
}
watch(
  isPolicyOpen,
  (open) => {
    if (open && !current.value) void load()
  },
  { immediate: true }
)
watch(canRead, (value) => {
  if (!value) {
    current.value = null
    draft.value = null
    libraries.clear()
    librariesLoaded.value = false
    pending.value = false
    frozen.value = null
  }
})
onBeforeUnmount(() => {
  active = false
})
</script>
