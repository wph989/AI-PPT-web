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
              class="min-w-0 space-y-2.5 rounded-xl border border-border bg-secondary p-3.5"
            >
              <legend class="px-1 text-xs font-semibold text-foreground">知识库与资料范围</legend>
              <div class="flex flex-wrap items-center gap-2">
                <label :for="scopeSelectId" class="text-xs font-medium text-muted-foreground">
                  浏览范围
                </label>
                <Select
                  :id="scopeSelectId"
                  v-model="libraryScope"
                  :options="libraryScopeOptions"
                  :disabled="busy || libraries.busy"
                  size="sm"
                  class="min-w-[160px]"
                  @change="changeLibraryScope"
                />
                <LoadMoreButton
                  v-if="session.workspaceCursor"
                  :disabled="session.busy || libraries.busy"
                  @click="session.moreWorkspaces"
                >
                  加载更多团队
                </LoadMoreButton>
              </div>
              <p v-if="activeTeamConstraint" class="text-xs text-muted-foreground">
                当前已选定团队知识库，每次保存仅可组合个人知识库与单个团队的资源；取消已选团队项后可切换其他团队。
              </p>
              <Alert v-if="libraries.error" tone="error">{{ libraries.error }}</Alert>
              <p v-else-if="!libraries.items.length" class="text-xs text-muted-foreground">
                {{ libraryHint }}
              </p>
              <div class="space-y-2">
                <div
                  v-for="library in libraries.items"
                  :key="library.id"
                  class="space-y-1.5 rounded-lg border border-border/70 bg-card/60 px-2.5 py-2"
                >
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <Checkbox
                      :model-value="draft.knowledgeBaseIds.includes(library.id)"
                      :disabled="locked || !canSelectLibrary(library)"
                      @update:model-value="toggleLibrary(library, $event)"
                    >
                      {{ library.name }}
                    </Checkbox>
                    <Button
                      v-if="canEdit && canSelectLibrary(library)"
                      type="button"
                      variant="ghost"
                      size="sm"
                      :disabled="locked"
                      @click="toggleExpandLibrary(library)"
                    >
                      {{ expandedLibrary?.id === library.id ? '收起资料版本' : '选择固定版本' }}
                    </Button>
                  </div>
                  <div
                    v-if="expandedLibrary?.id === library.id"
                    class="mt-1 space-y-2 border-t border-border/60 pt-2 pl-2"
                  >
                    <Alert v-if="expandedDocs.error" tone="error">{{ expandedDocs.error }}</Alert>
                    <p v-else-if="expandedDocs.busy" class="text-xs text-muted-foreground">
                      正在加载资料…
                    </p>
                    <p v-else-if="!expandedDocs.items.length" class="text-xs text-muted-foreground">
                      该知识库暂无可选资料。
                    </p>
                    <div
                      v-for="doc in expandedDocs.items"
                      :key="doc.id"
                      class="space-y-1 rounded-md border border-border/50 bg-background/80 p-2"
                    >
                      <div class="flex items-center justify-between gap-2 text-xs">
                        <span class="font-medium text-foreground">{{ doc.title }}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          :disabled="locked || doc.status !== 'available' || doc.enabled === false"
                          @click="toggleSourceVersions(doc)"
                        >
                          {{ expandedSource?.id === doc.id ? '收起版本' : '选定版本' }}
                        </Button>
                      </div>
                      <div v-if="expandedSource?.id === doc.id" class="space-y-1 pl-2 pt-1">
                        <Alert v-if="expandedVersions.error" tone="error">
                          {{ expandedVersions.error }}
                        </Alert>
                        <p v-else-if="expandedVersions.busy" class="text-xs text-muted-foreground">
                          正在加载可用版本…
                        </p>
                        <p v-else-if="!readyVersions.length" class="text-xs text-muted-foreground">
                          暂无已就绪版本可选。
                        </p>
                        <Checkbox
                          v-for="ver in readyVersions"
                          :key="ver.id"
                          :model-value="draft.sourceVersionIds.includes(ver.id)"
                          :disabled="locked"
                          @update:model-value="toggleSourceVersion(doc.id, library, ver.id, $event)"
                        >
                          第 {{ ver.version }} 版 · {{ ver.assetName
                          }}{{ ver.active ? '（当前有效）' : '' }}
                        </Checkbox>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <p
                v-for="id in draft.knowledgeBaseIds.filter(
                  (id) => !libraries.items.some((item) => item.id === id)
                )"
                :key="id"
                class="flex items-center justify-between gap-2 text-xs text-muted-foreground"
              >
                <span>已选知识库：{{ libraryDisplayName(id) }}</span>
                <Button
                  v-if="canEdit"
                  type="button"
                  variant="ghost"
                  size="sm"
                  :disabled="locked"
                  @click="removeLibraryId(id)"
                >
                  移除
                </Button>
              </p>
              <div v-if="draft.sourceVersionIds.length" class="space-y-1 pt-1">
                <p class="text-xs font-medium text-foreground">
                  已固定 {{ draft.sourceVersionIds.length }} 个资料版本
                </p>
                <div class="flex flex-wrap gap-1.5">
                  <span
                    v-for="vid in draft.sourceVersionIds"
                    :key="vid"
                    class="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-xs text-foreground"
                  >
                    {{ versionLabels.get(vid) ?? `版本 ${vid.slice(0, 8)}…` }}
                    <button
                      v-if="canEdit"
                      type="button"
                      class="text-muted-foreground hover:text-destructive"
                      :disabled="locked"
                      :aria-label="`移除固定版本 ${vid}`"
                      @click="removeSourceVersionId(vid)"
                    >
                      ×
                    </button>
                  </span>
                </div>
              </div>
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
              class="min-w-0 space-y-2.5 rounded-xl border border-border bg-secondary p-3.5"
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
  SourceDocument,
  SourceList,
  SourcePolicy,
  SourcePolicyRevision,
  SourceVersion,
  SourceVersionList,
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
const libraryScope = ref<string>('personal')
const scopeSelectId = useId()
const libraryScopeOptions = computed(() => [
  { label: '个人知识库', value: 'personal' },
  ...session.workspaces.map((team) => ({ label: `团队：${team.name}`, value: team.id })),
])
const knownLibraries = reactive(new Map<string, KnowledgeBase>())
const knownVersionTeam = reactive(new Map<string, string | null>())
const versionLabels = reactive(new Map<string, string>())
const sourceVersionsByDoc = reactive(new Map<string, string[]>())
const canList = computed(
  () =>
    !!session.me?.personalActions.includes('knowledge.read') || libraryScope.value !== 'personal'
)
// 知识库范围为空时分别说明：没有权限、还在读取、确实没有。
const libraryHint = computed(() => {
  if (!canList.value)
    return '当前账号没有读取个人知识库的权限，可尝试切换有权限的团队或联系管理员。'
  return librariesLoaded.value
    ? libraryScope.value === 'personal'
      ? '还没有可以选择的个人知识库，请先到“知识库”创建。'
      : '当前团队下暂无可读取的知识库。'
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
const expandedLibrary = ref<KnowledgeBase | null>(null)
const expandedSource = ref<SourceDocument | null>(null)
const selectedTeamIds = computed(() => {
  const ids = new Set<string>()
  for (const kbId of draft.value?.knowledgeBaseIds ?? []) {
    const teamId = knownLibraries.get(kbId)?.workspaceId
    if (teamId) ids.add(teamId)
  }
  for (const vid of draft.value?.sourceVersionIds ?? []) {
    const teamId = knownVersionTeam.get(vid)
    if (teamId) ids.add(teamId)
  }
  return ids
})
const activeTeamConstraint = computed(() => selectedTeamIds.value.size > 0)
function canSelectLibrary(library: KnowledgeBase) {
  if (!library.workspaceId) return true
  if (selectedTeamIds.value.size === 0) return true
  return selectedTeamIds.value.has(library.workspaceId)
}
function libraryDisplayName(id: string) {
  return knownLibraries.get(id)?.name ?? id
}
function removeLibraryId(id: string) {
  if (!draft.value) return
  draft.value.knowledgeBaseIds = draft.value.knowledgeBaseIds.filter((item) => item !== id)
}
function removeSourceVersionId(versionId: string) {
  if (!draft.value) return
  draft.value.sourceVersionIds = draft.value.sourceVersionIds.filter((item) => item !== versionId)
}
function toggleLibrary(library: KnowledgeBase, checked: unknown) {
  if (!draft.value) return
  knownLibraries.set(library.id, library)
  const exists = draft.value.knowledgeBaseIds.includes(library.id)
  if (checked === true && !exists) {
    if (!canSelectLibrary(library)) return
    draft.value.knowledgeBaseIds.push(library.id)
  } else if (checked !== true && exists) {
    draft.value.knowledgeBaseIds = draft.value.knowledgeBaseIds.filter(
      (item) => item !== library.id
    )
  }
}
function toggleSourceVersion(
  docId: string,
  library: KnowledgeBase,
  versionId: string,
  checked: unknown
) {
  if (!draft.value) return
  knownLibraries.set(library.id, library)
  knownVersionTeam.set(versionId, library.workspaceId ?? null)
  const siblings = sourceVersionsByDoc.get(docId) ?? []
  const others = draft.value.sourceVersionIds.filter((id) => !siblings.includes(id))
  draft.value.sourceVersionIds = checked === true ? [...others, versionId] : others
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
// 可选择的知识库（个人或当前所选团队）；它的读取状态与来源设置各自独立。
const libraries = reactive(
  useAppendList<KnowledgeBase>({
    canRead: () => valid() && canList.value,
    key: (library) => library.id,
    failureText: '知识库加载失败。',
    async read(cursor) {
      const workspaceId = libraryScope.value === 'personal' ? undefined : libraryScope.value
      const { data } = await api.request<KnowledgeList>(
        `/knowledge-bases?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
        { schema: 'KnowledgeList', ...(workspaceId ? { workspaceId } : {}) }
      )
      for (const item of data.items) knownLibraries.set(item.id, item)
      librariesLoaded.value = true
      return data
    },
  })
)
const expandedDocs = reactive(
  useAppendList<SourceDocument>({
    canRead: () => valid() && !!expandedLibrary.value,
    key: (doc) => doc.id,
    failureText: '资料列表加载失败。',
    async read(cursor) {
      const target = expandedLibrary.value!
      const { data } = await api.request<SourceList>(
        `/knowledge-bases/${target.id}/documents?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
        { schema: 'SourceList', ...(target.workspaceId ? { workspaceId: target.workspaceId } : {}) }
      )
      return data
    },
  })
)
const expandedVersions = reactive(
  useAppendList<SourceVersion>({
    canRead: () => valid() && !!expandedSource.value,
    key: (version) => version.id,
    failureText: '资料版本加载失败。',
    async read(cursor) {
      const doc = expandedSource.value!
      const workspaceId = expandedLibrary.value?.workspaceId
      const { data } = await api.request<SourceVersionList>(
        `/source-documents/${doc.id}/versions?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
        { schema: 'SourceVersionList', ...(workspaceId ? { workspaceId } : {}) }
      )
      const existing = sourceVersionsByDoc.get(doc.id) ?? []
      sourceVersionsByDoc.set(
        doc.id,
        Array.from(new Set([...existing, ...data.items.map((item) => item.id)]))
      )
      for (const item of data.items) {
        knownVersionTeam.set(item.id, workspaceId ?? null)
        versionLabels.set(item.id, `${doc.title} · 第${item.version}版`)
      }
      return data
    },
  })
)
const readyVersions = computed(() =>
  expandedVersions.items.filter((version) => version.state === 'ready')
)
function changeLibraryScope() {
  expandedLibrary.value = null
  expandedSource.value = null
  expandedDocs.clear()
  expandedVersions.clear()
  librariesLoaded.value = false
  libraries.clear()
  void libraries.reload()
}
function toggleExpandLibrary(library: KnowledgeBase) {
  if (expandedLibrary.value?.id === library.id) {
    expandedLibrary.value = null
    expandedSource.value = null
    expandedDocs.clear()
    expandedVersions.clear()
    return
  }
  expandedLibrary.value = library
  expandedSource.value = null
  expandedVersions.clear()
  expandedDocs.clear()
  void expandedDocs.reload()
}
function toggleSourceVersions(doc: SourceDocument) {
  if (expandedSource.value?.id === doc.id) {
    expandedSource.value = null
    expandedVersions.clear()
    return
  }
  expandedSource.value = doc
  expandedVersions.clear()
  void expandedVersions.reload()
}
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
  if (selectedTeamIds.value.size > 1) {
    error.value = '一次只能组合个人知识库与一个团队的资源，请先取消多余团队的知识库或版本。'
    return
  }
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    // Vue的响应式代理不能交给structuredClone；只复制协议中的JSON值。
    const body = JSON.parse(JSON.stringify(draft.value)) as SourcePolicy
    if (!body.knowledgeBaseIds.length && !body.sourceVersionIds.length)
      body.knowledgeBaseImages = false
    const teamWorkspaceId =
      frozen.value?.workspaceId ?? Array.from(selectedTeamIds.value)[0] ?? null
    const request = frozen.value ?? {
      version: 1 as const,
      ownerId: owner,
      deckId: props.deckId,
      key: crypto.randomUUID(),
      etag: `"${current.value.revision}"`,
      workspaceId: teamWorkspaceId,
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
        ...(request.workspaceId ? { workspaceId: request.workspaceId } : {}),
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
