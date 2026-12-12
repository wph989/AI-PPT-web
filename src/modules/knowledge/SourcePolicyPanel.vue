<template>
  <div ref="policyRoot" class="mt-6">
    <Accordion v-model="policyExpanded">
      <AccordionItem
        value="policy"
        :title="
          factsOnly
            ? translate('knowledge.detail.knowledgeSourceScope')
            : translate('knowledge.detail.sourceImageSettings')
        "
      >
        <div class="space-y-4">
          <p v-if="!canRead" class="text-sm text-muted-foreground" role="status">
            {{ translate('knowledge.detail.sourcePolicyDenied') }}
          </p>
          <Alert v-else-if="!canEdit" tone="info">
            {{ translate('knowledge.detail.readonlySourcePolicy') }}
          </Alert>
          <p v-if="busy" class="text-sm text-muted-foreground" role="status">
            {{ translate('knowledge.detail.checkingSourceScope') }}
          </p>
          <Alert v-if="error" tone="error">{{ error }}</Alert>
          <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
          <form v-if="draft" class="space-y-4" @submit.prevent="save">
            <FormField
              class="space-y-1.5"
              :id="modeSelectId"
              :label="translate('knowledge.detail.factSourceScope')"
            >
              <Select
                :id="modeSelectId"
                v-model="draft.mode"
                :options="modeOptions"
                :disabled="locked"
                class="w-full"
                @change="modeChanged"
              />
            </FormField>
            <!-- 勾选项各自按 locked 禁用，不禁用整个分组：只读或待核对时仍然可以继续读取后面的知识库。 -->
            <fieldset
              class="min-w-0 space-y-2.5 rounded-xl border border-border bg-card p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
            >
              <legend class="px-1 text-xs font-semibold text-foreground">
                {{ translate('knowledge.detail.knowledgeSourceScope') }}
              </legend>
              <FormField
                class="flex flex-wrap items-center gap-2"
                :id="scopeSelectId"
                :label="translate('knowledge.detail.browseScope')"
              >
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
                  {{ translate('knowledge.detail.moreTeams') }}
                </LoadMoreButton>
              </FormField>
              <p v-if="activeTeamConstraint" class="text-xs text-muted-foreground">
                {{ translate('knowledge.detail.teamSelectionHint') }}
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
                      {{
                        expandedLibrary?.id === library.id
                          ? translate('knowledge.detail.collapseDocuments')
                          : translate('knowledge.detail.chooseFixedVersion')
                      }}
                    </Button>
                  </div>
                  <div
                    v-if="expandedLibrary?.id === library.id"
                    class="mt-1 space-y-2 border-t border-border/60 pt-2 pl-2"
                  >
                    <Alert v-if="expandedDocs.error" tone="error">{{ expandedDocs.error }}</Alert>
                    <p v-else-if="expandedDocs.busy" class="text-xs text-muted-foreground">
                      {{ translate('knowledge.detail.loadingDocuments') }}
                    </p>
                    <p v-else-if="!expandedDocs.items.length" class="text-xs text-muted-foreground">
                      {{ translate('knowledge.detail.noSelectableSources') }}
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
                          {{
                            expandedSource?.id === doc.id
                              ? translate('knowledge.detail.collapseVersions')
                              : translate('knowledge.detail.selectVersion')
                          }}
                        </Button>
                      </div>
                      <div v-if="expandedSource?.id === doc.id" class="space-y-1 pl-2 pt-1">
                        <Alert v-if="expandedVersions.error" tone="error">
                          {{ expandedVersions.error }}
                        </Alert>
                        <p v-else-if="expandedVersions.busy" class="text-xs text-muted-foreground">
                          {{ translate('knowledge.detail.loadingReadyVersions') }}
                        </p>
                        <p v-else-if="!readyVersions.length" class="text-xs text-muted-foreground">
                          {{ translate('knowledge.detail.noReadyVersions') }}
                        </p>
                        <Checkbox
                          v-for="ver in readyVersions"
                          :key="ver.id"
                          :model-value="draft.sourceVersionIds.includes(ver.id)"
                          :disabled="locked"
                          @update:model-value="toggleSourceVersion(doc.id, library, ver.id, $event)"
                        >
                          {{
                            translate('knowledge.detail.versionChoice', {
                              version: ver.version,
                              asset: ver.assetName,
                            })
                          }}{{ ver.active ? translate('knowledge.detail.currentlyActive') : '' }}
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
                <span
                  >{{ translate('knowledge.detail.selectedKnowledge')
                  }}{{ libraryDisplayName(id) }}</span
                >
                <Button
                  v-if="canEdit"
                  type="button"
                  variant="ghost"
                  size="sm"
                  :disabled="locked"
                  @click="removeLibraryId(id)"
                >
                  {{ translate('knowledge.detail.remove') }}
                </Button>
              </p>
              <div v-if="draft.sourceVersionIds.length" class="space-y-1 pt-1">
                <p class="text-xs font-medium text-foreground">
                  {{
                    translate('knowledge.detail.fixedVersionsCount', {
                      count: draft.sourceVersionIds.length,
                    })
                  }}
                </p>
                <div class="flex flex-wrap gap-1.5">
                  <span
                    v-for="vid in draft.sourceVersionIds"
                    :key="vid"
                    class="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-xs text-foreground"
                  >
                    {{
                      versionLabels.get(vid) ??
                      translate('knowledge.detail.fixedVersion', { version: vid.slice(0, 8) })
                    }}
                    <button
                      v-if="canEdit"
                      type="button"
                      class="text-muted-foreground hover:text-destructive"
                      :disabled="locked"
                      :aria-label="translate('knowledge.detail.removeFixedVersion', { id: vid })"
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
                {{ translate('knowledge.detail.moreKnowledge') }}
              </LoadMoreButton>
            </fieldset>
            <fieldset
              v-if="!factsOnly"
              :disabled="locked"
              class="min-w-0 space-y-2.5 rounded-xl border border-border bg-card p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
            >
              <legend class="px-1 text-xs font-semibold text-foreground">
                {{ translate('knowledge.detail.independentChannels') }}
              </legend>
              <div class="space-y-2">
                <Checkbox
                  v-model="draft.webSearch"
                  :title="draft.mode !== 'mixed' ? needsMixed : undefined"
                  :disabled="locked || draft.mode !== 'mixed'"
                >
                  {{ translate('knowledge.detail.webSearchFacts') }}
                </Checkbox>
                <Checkbox
                  v-model="draft.knowledgeBaseImages"
                  :title="
                    !draft.knowledgeBaseIds.length && !draft.sourceVersionIds.length
                      ? translate('knowledge.detail.selectKnowledgeForImages')
                      : undefined
                  "
                  :disabled="
                    locked || (!draft.knowledgeBaseIds.length && !draft.sourceVersionIds.length)
                  "
                >
                  {{ translate('knowledge.detail.imagesFromSources') }}
                </Checkbox>
                <Checkbox
                  v-model="draft.imageSearch"
                  :title="draft.mode !== 'mixed' ? needsMixed : undefined"
                  :disabled="locked || draft.mode !== 'mixed'"
                >
                  {{ translate('knowledge.detail.webImageSearch') }}
                </Checkbox>
              </div>
            </fieldset>
            <div class="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" :disabled="busy" @click="load">
                {{
                  pending
                    ? translate('knowledge.detail.verifySourceSettings')
                    : translate('knowledge.detail.refreshSourceSettings')
                }}
              </Button>
              <Button
                v-if="pending && frozen"
                variant="secondary"
                size="sm"
                :disabled="busy || !canEdit"
                @click="save"
              >
                {{ translate('knowledge.detail.verifySourceSave') }}
              </Button>
              <Button v-if="!pending" size="sm" :disabled="busy || !canEdit" type="submit">
                {{ translate('knowledge.detail.saveSourceScope') }}
              </Button>
            </div>
            <Alert v-if="pending" tone="warning" role="status">
              {{ translate('knowledge.detail.sourceSavePending') }}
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
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, onBeforeUnmount, reactive, ref, toRaw, useId, watch, nextTick } from 'vue'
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
  {
    get label() {
      return translate('knowledge.detail.personalKnowledge')
    },
    value: 'personal',
  },
  ...session.workspaces.map((team) => ({
    label: translate('knowledge.detail.teamOption', { name: team.name }),
    value: team.id,
  })),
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
  if (!canList.value) return translate('knowledge.detail.personalKnowledgeDenied')
  return librariesLoaded.value
    ? libraryScope.value === 'personal'
      ? translate('knowledge.detail.noPersonalKnowledge')
      : translate('knowledge.detail.noTeamKnowledge')
    : translate('knowledge.detail.loadingKnowledge')
})
const needsMixed = computed(() => translate('knowledge.detail.enableWebScopeFirst'))
const modeSelectId = useId()
const modeOptions = [
  {
    get label() {
      return translate('knowledge.detail.selectedSourcesOnly')
    },
    value: 'selected_only' as const,
  },
  {
    get label() {
      return translate('knowledge.detail.selectedAndWeb')
    },
    value: 'mixed' as const,
  },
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
  recoveryError =
    failure instanceof Error
      ? failure.message
      : translate('knowledge.detail.sourceSaveRecoveryFailed')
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
    get failureText() {
      return translate('knowledge.detail.knowledgeLoadFailed')
    },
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
    get failureText() {
      return translate('knowledge.detail.sourceListLoadFailed')
    },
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
    get failureText() {
      return translate('knowledge.detail.versionsLoadFailed')
    },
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
        versionLabels.set(
          item.id,
          translate('knowledge.detail.teamVersion', { title: doc.title, version: item.version })
        )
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
    if (data.deckId !== props.deckId)
      throw new Error(translate('knowledge.detail.policyDeckMismatch'))
    current.value = data
    if (recoveryError) error.value = recoveryError
    else if (pending.value) {
      notice.value =
        draft.value && same(data.policy, draft.value)
          ? translate('knowledge.detail.policyAlreadyMatches')
          : translate('knowledge.detail.policyDraftDiffers')
      if (draft.value && same(data.policy, draft.value)) {
        draft.value = structuredClone(data.policy)
        clearRequest()
      }
      if (!frozen.value) pending.value = false
    } else draft.value = structuredClone(data.policy)
  } catch (failure) {
    if (valid())
      error.value =
        failure instanceof Error ? failure.message : translate('knowledge.detail.policyReadFailed')
  } finally {
    if (active) busy.value = false
  }
}
async function save() {
  if (!draft.value || !current.value || busy.value || recoveryError || !canEdit.value) return
  if (selectedTeamIds.value.size > 1) {
    error.value = translate('knowledge.detail.singleTeamOnly')
    return
  }
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    // Vue代理不能结构化克隆，先解包再冻结本次提交正文。
    const body = structuredClone(toRaw(draft.value))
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
    if (data.deckId !== props.deckId)
      throw new Error(translate('knowledge.detail.policyReceiptMismatch'))
    clearRequest()
    current.value = data
    draft.value = structuredClone(data.policy)
    notice.value = translate('knowledge.detail.policySaved', {
      affected: data.affectedCitationCount
        ? translate('knowledge.detail.policyAffectedCitations', {
            count: data.affectedCitationCount,
          })
        : '',
    })
    emit('changed')
  } catch (failure) {
    if (!valid()) return
    // 结果未知时保留原键、正文与 ETag 等待核对；其余失败说明这次保存没有执行。
    if (!isOutcomeUnknown(failure)) {
      clearRequest()
      // 版本冲突后仍保留选择：先读取当前修订，再由用户决定是否提交新命令。
      pending.value = failure instanceof ApiError && failure.status === 412
    }
    error.value =
      failure instanceof Error ? failure.message : translate('knowledge.detail.policySaveUnknown')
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
