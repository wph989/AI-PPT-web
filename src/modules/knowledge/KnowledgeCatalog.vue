<template>
  <section
    class="knowledge-studio flex min-h-full flex-col bg-background"
    aria-labelledby="knowledge-title"
    :aria-busy="busy || checkingAuthorization"
    :inert="checkingAuthorization || undefined"
  >
    <!-- 访客态 -->
    <template v-if="!session.me">
      <WorkspaceTopbar :title="translate('knowledge.title')" />
      <div class="mx-auto w-full max-w-4xl px-6 py-10 space-y-6">
        <div class="rounded-xl border border-border bg-card p-8 space-y-6">
          <div class="space-y-2.5">
            <div
              class="inline-flex size-10 items-center justify-center rounded-lg border border-border bg-secondary text-foreground"
            >
              <BookOpenCheck class="size-5" aria-hidden="true" />
            </div>
            <h2 class="text-xl font-semibold tracking-tight text-foreground">
              {{ translate('knowledge.guestTitle') }}
            </h2>
            <p class="max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
              {{ translate('knowledge.guestSubtitle') }}
            </p>
          </div>

          <div class="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div class="rounded-lg border border-border bg-secondary/45 p-4 space-y-1">
              <strong class="block text-[13px] font-semibold text-foreground">
                {{ translate('knowledge.guestStep1Title') }}
              </strong>
              <p class="m-0 text-xs leading-relaxed text-muted-foreground">
                {{ translate('knowledge.guestStep1Desc') }}
              </p>
            </div>
            <div class="rounded-lg border border-border bg-secondary/45 p-4 space-y-1">
              <strong class="block text-[13px] font-semibold text-foreground">
                {{ translate('knowledge.guestStep2Title') }}
              </strong>
              <p class="m-0 text-xs leading-relaxed text-muted-foreground">
                {{ translate('knowledge.guestStep2Desc') }}
              </p>
            </div>
            <div class="rounded-lg border border-border bg-secondary/45 p-4 space-y-1">
              <strong class="block text-[13px] font-semibold text-foreground">
                {{ translate('knowledge.guestStep3Title') }}
              </strong>
              <p class="m-0 text-xs leading-relaxed text-muted-foreground">
                {{ translate('knowledge.guestStep3Desc') }}
              </p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2.5">
            <Button
              size="sm"
              @click="
                emit('requestLogin', {
                  trigger: $event.currentTarget as HTMLElement,
                  intentSummary: translate('knowledge.guestTitle'),
                  preservedTopic: '',
                })
              "
            >
              {{ translate('knowledge.guestLoginCta') }}
            </Button>
            <Button variant="outline" size="sm" @click="emit('ssoLogin')">
              {{ translate('login.organization') }}
            </Button>
          </div>
        </div>
      </div>
    </template>

    <!-- 登录态：RAGFlow v1.0 两级全宽知识库工作台 -->
    <template v-else>
      <WorkspaceTopbar
        :title="selectedKnowledge ? selectedKnowledge.name : translate('knowledge.title')"
        :breadcrumb="selectedKnowledge ? undefined : scopeLabel"
        :back-label="selectedKnowledge ? translate('knowledge.title') : undefined"
        @back="closeSources"
      >
        <template #actions>
          <span id="knowledge-title" tabindex="-1" class="sr-only">
            {{ selectedKnowledge ? selectedKnowledge.name : translate('knowledge.title') }}
          </span>
          <template v-if="selectedKnowledge">
            <Badge :tone="selectedKnowledge.visibility === 'private' ? 'neutral' : 'brand'">
              {{
                selectedKnowledge.visibility === 'private'
                  ? translate('knowledge.personal')
                  : translate('knowledge.teamShared')
              }}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              :disabled="sourceLocked || editorOpen"
              @click="open(selectedKnowledge.id, $event)"
            >
              {{
                translate(
                  manages(selectedKnowledge) ? 'knowledge.settings' : 'knowledge.viewSettings'
                )
              }}
            </Button>
            <Button
              v-if="canCompose"
              size="sm"
              :disabled="!!composeReason(selectedKnowledge)"
              :title="composeReason(selectedKnowledge) || undefined"
              @click="compose(selectedKnowledge)"
            >
              <Sparkles class="size-3.5" aria-hidden="true" />
              <span>{{ translate('knowledge.compose') }}</span>
            </Button>
          </template>
          <template v-else>
            <Button
              v-if="authorizationFailed"
              variant="outline"
              size="sm"
              @click="refreshCurrentScope"
            >
              {{ translate('knowledge.recheckAccess') }}
            </Button>
            <Button
              variant="outline"
              size="sm"
              :disabled="busy || !canRead || scopeLocked"
              :aria-label="translate('knowledge.refresh')"
              @click="load()"
            >
              <RefreshCw :class="['size-3.5', busy ? 'animate-spin' : '']" aria-hidden="true" />
              {{ translate('knowledge.refresh') }}
            </Button>
            <Button
              size="sm"
              :aria-label="`＋ ${translate('knowledge.create')}`"
              :disabled="!!createReason"
              :title="createReason || translate('knowledge.create')"
              @click="open(null, $event)"
            >
              <Plus class="size-3.5" aria-hidden="true" />
              <span>{{ translate('knowledge.create') }}</span>
            </Button>
          </template>
        </template>
      </WorkspaceTopbar>

      <div class="flex-1 px-6 py-5 space-y-4">
        <Alert v-if="listError" tone="error" class="my-0">
          {{ listError }}{{ items.length ? translate('knowledge.snapshot') : '' }}
        </Alert>
        <Alert v-if="error" tone="error" class="my-0">{{ error }}</Alert>
        <p v-if="notice" class="text-[13px] text-[var(--status-success-fg)]" role="status">
          {{ notice }}
        </p>

        <Alert
          v-if="
            pendingDeletions.length &&
            actions.includes('knowledge.manage') &&
            actions.includes('source.manage')
          "
          tone="warning"
          class="my-0 space-y-2"
          :aria-label="translate('knowledge.deletionPending')"
        >
          <h2 class="text-sm font-semibold">{{ translate('knowledge.deletionPending') }}</h2>
          <div v-for="item in pendingDeletions" :key="item.id" class="flex items-center gap-3">
            <span>{{ item.name }}</span>
            <Button variant="outline" size="sm" @click="openDelete(item, $event)">
              {{ translate('knowledge.originalDelete') }}
            </Button>
          </div>
        </Alert>

        <!-- 第二级：全宽知识库详情（文档 / 检索测试 / 索引与模型） -->
        <template v-if="selectedKnowledge">
          <SourceDocuments
            v-if="sourceKnowledge"
            :key="sourceKnowledge.id"
            :knowledge="sourceKnowledge"
            :actions="actions"
            :can-manage="managesSources(sourceKnowledge)"
            @close="closeSources"
            @changed="refreshWorkspace"
            @locked="sourceLocked = $event"
          />
          <section
            v-else
            class="rounded-xl border border-border bg-card p-6 space-y-4"
            :aria-label="selectedKnowledge.name"
          >
            <p class="m-0 text-[13px] leading-relaxed text-muted-foreground">
              {{ selectedKnowledge.description || translate('knowledge.noDescription') }}
            </p>
            <div
              class="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4 text-xs text-muted-foreground"
            >
              <span>{{ translate('knowledge.needSourceRead') }}</span>
              <Button
                variant="outline"
                size="sm"
                :disabled="
                  editorOpen || !manages(selectedKnowledge) || !managesSources(selectedKnowledge)
                "
                @click="openDelete(selectedKnowledge, $event)"
              >
                {{ translate('knowledge.delete') }}
              </Button>
            </div>
          </section>
        </template>

        <!-- 第一级：RAGFlow 知识库数据集卡片矩阵 + 标准分页 -->
        <template v-else>
          <DataToolbar>
            <template #search>
              <form role="search" class="flex items-center gap-2" @submit.prevent="search">
                <div class="relative min-w-[220px] flex-1">
                  <Search
                    class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    :id="searchId"
                    v-model="queryDraft"
                    size="sm"
                    clearable
                    maxlength="200"
                    class="pl-8"
                    :disabled="scopeLocked || !canRead"
                    :aria-label="translate('knowledge.search')"
                    :placeholder="translate('knowledge.searchPlaceholder')"
                    @clear="clearSearch"
                  />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  type="submit"
                  :disabled="busy || scopeLocked || !canRead"
                >
                  {{ translate('knowledge.searchAction') }}
                </Button>
              </form>
            </template>

            <template #actions>
              <span
                v-if="canRead && !busy && !listError && (items.length || total === 0)"
                class="text-[12px] text-muted-foreground tabular-nums"
                aria-live="polite"
              >
                {{ translate('共') }} {{ total ?? items.length }} {{ translate('个知识库') }}
              </span>
            </template>
          </DataToolbar>

          <div v-if="items.length" class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <article
              v-for="item in items"
              :key="item.id"
              class="group flex flex-col justify-between rounded-xl border border-border bg-card p-4 transition-all hover:border-border-strong hover:shadow-xs"
            >
              <div class="space-y-3">
                <div class="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    :data-knowledge-id="item.id"
                    :disabled="editorOpen || sourceLocked"
                    class="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-ring rounded-md"
                    @click="openSources(item, $event)"
                  >
                    <span
                      class="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-foreground"
                    >
                      <BookOpen class="size-4" aria-hidden="true" />
                    </span>
                    <span class="min-w-0 flex-1">
                      <strong class="block truncate text-[14px] font-semibold text-foreground">
                        {{ item.name }}
                      </strong>
                    </span>
                  </button>

                  <div class="flex shrink-0 items-center gap-1">
                    <Badge :tone="item.visibility === 'private' ? 'neutral' : 'brand'">
                      {{
                        item.visibility === 'private'
                          ? translate('knowledge.personal')
                          : translate('knowledge.teamShared')
                      }}
                    </Badge>
                    <RowActionMenu
                      :label="translate('knowledge.moreActions', { name: item.name })"
                      :items="cardMenuItems(item)"
                      @select="(key, ev) => onCardMenuSelect(item, key, ev)"
                    />
                  </div>
                </div>

                <p
                  class="m-0 line-clamp-2 min-h-[36px] cursor-pointer text-[12px] leading-relaxed text-muted-foreground"
                  @click="openSources(item, $event)"
                >
                  {{ item.description || translate('knowledge.noDescription') }}
                </p>
              </div>

              <div
                class="mt-4 flex items-center justify-between gap-2 border-t border-border/70 pt-3 text-[12px]"
              >
                <span class="text-muted-foreground tabular-nums">
                  {{
                    item.documentCount === 0
                      ? translate('knowledge.detail.noDocuments')
                      : translate('knowledge.documentsEnabled')
                          .replace('{count}', String(item.documentCount))
                          .replace('{enabled}', String(item.enabledDocumentCount ?? '…'))
                  }}
                </span>
                <button
                  type="button"
                  class="inline-flex cursor-pointer items-center gap-1 font-medium text-foreground transition-colors hover:text-[var(--accent-teal)]"
                  @click="openSources(item, $event)"
                >
                  <span>{{ translate('管理文档') }}</span>
                  <ArrowRight class="size-3.5" aria-hidden="true" />
                </button>
              </div>
            </article>
          </div>

          <EmptyState v-else v-bind="emptyState" role="status" class="catalog-empty">
            <template v-if="emptyState.visual === 'no-match'" #actions>
              <Button variant="outline" size="sm" :disabled="editorOpen" @click="clearSearch">
                {{ translate('knowledge.showAll') }}
              </Button>
            </template>
            <template v-else-if="emptyState.visual === 'tray' && canCreate" #actions>
              <Button
                size="sm"
                :disabled="!!createReason"
                :title="createReason || undefined"
                @click="open(null, $event)"
              >
                <Plus class="size-4" aria-hidden="true" />
                <span>{{ translate('knowledge.firstCreate') }}</span>
              </Button>
            </template>
          </EmptyState>

          <CursorPager
            v-if="items.length || pageIndex > 0"
            id="knowledge-page-size"
            :page="pageIndex + 1"
            :count="items.length"
            :total="total"
            :size="limit"
            :has-next="!!nextCursor"
            :disabled="busy || editorOpen || sourceLocked"
            @size="resize"
            @first="first"
            @previous="previous"
            @next="next"
          />
        </template>
      </div>
    </template>

    <KnowledgeDeleteDialog
      v-if="deleting"
      :knowledge="deleting"
      :can-manage="manages(deleting) && managesSources(deleting)"
      :can-read-task="actions.includes('task.read')"
      @close="closeDelete"
      @changed="deletionChanged"
    />
    <KnowledgeEditor
      v-if="editorOpen"
      :knowledge-id="editingId"
      :workspace-id="workspaceId"
      :actions="actions"
      @close="close"
      @changed="changed"
    />
  </section>
</template>

<script setup lang="ts">
import {
  computed,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  ref,
  useId,
  watch,
} from 'vue'
import { ArrowRight, BookOpen, BookOpenCheck, Plus, RefreshCw, Search, Sparkles } from '@lucide/vue'
import type { KnowledgeBase, KnowledgeList, Workspace } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import EmptyState, { type EmptyStateContent } from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import { useSession } from '../identity/session'
import { api, isAccessDenied } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'
import { managesResource } from '../shared/team-admin'
import { useWorkspaceScope } from '../shell/workspace-scope'
import CursorPager from '../ui/CursorPager.vue'
import DataToolbar from '../ui/DataToolbar.vue'
import RowActionMenu, { type RowActionItem } from '../ui/RowActionMenu.vue'
import WorkspaceTopbar from '../ui/WorkspaceTopbar.vue'
import {
  readTopicCreation,
  readWorkbenchDraft,
  saveWorkbenchDraft,
} from '../workbench/topic-creation-recovery'
import { pendingKnowledgeDeletions } from './knowledge-command-recovery'
import KnowledgeDeleteDialog from './KnowledgeDeleteDialog.vue'
import KnowledgeEditor from './KnowledgeEditor.vue'
import { useLocale } from './messages'
import SourceDocuments from './SourceDocuments.vue'

const emit = defineEmits<{
  compose: []
  requestLogin: [
    payload: { trigger: HTMLElement | null; intentSummary: string; preservedTopic: string },
  ]
  ssoLogin: []
}>()

const session = useSession()
const { activeScope } = useWorkspaceScope()
const { translate } = useLocale()
const searchId = useId()

const sourceLocked = ref(false)
const scope = ref(activeScope.value || 'personal')
const teamActions = ref<string[]>([])
const checkingAuthorization = ref(false)
const authorizationFailed = ref(false)
const error = ref('')
const notice = ref('')
const query = ref('')
const queryDraft = ref('')

let noticeTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => notice.value,
  (value) => {
    clearTimeout(noticeTimer)
    if (value)
      noticeTimer = setTimeout(() => {
        notice.value = ''
      }, 4000)
  }
)

const editorOpen = ref(false)
const editingId = ref<string | null>(null)
const selectedKnowledge = ref<KnowledgeBase | null>(null)
const sourceKnowledge = ref<KnowledgeBase | null>(null)
const deleting = ref<KnowledgeBase | null>(null)
const pendingDeletions = ref<KnowledgeBase[]>([])
const scopeLocked = computed(() => sourceLocked.value || editorOpen.value || !!deleting.value)
defineExpose({ scopeLocked })

const workspaceId = computed(() => (scope.value === 'personal' ? null : scope.value))
const scopeLabel = computed(() =>
  scope.value === 'personal'
    ? translate('knowledge.myLibraries')
    : (session.workspaces.find((t) => t.id === scope.value)?.name ??
      translate('knowledge.teamShared'))
)
const actions = computed(() =>
  workspaceId.value ? teamActions.value : (session.me?.personalActions ?? [])
)
const canRead = computed(() => actions.value.includes('knowledge.read'))
const canCreate = computed(() => actions.value.includes('knowledge.create'))
const createReason = computed(() => {
  if (!canCreate.value) return translate('knowledge.noCreatePermission')
  if (busy.value) return translate('knowledge.waitForRead')
  return editorOpen.value ? translate('knowledge.closeEditor') : ''
})

const focusHeading = () => document.getElementById('knowledge-title')?.focus()
let trigger: HTMLElement | null = null
let sourceTrigger: HTMLElement | null = null
let active = true
let requestEpoch = 0
let scopeEpoch = 0

const owner = computed(() => session.me?.user.id ?? '')
const canCompose = computed(
  () =>
    actions.value.includes('source.read') &&
    [
      'deck.create',
      'deck.read',
      'deck.edit',
      'authoring.read',
      'authoring.write',
      'task.read',
      'ai.use',
      'source.read',
      'knowledge.read',
      'asset.read',
    ].every((action) => session.me?.personalActions.includes(action))
)

function composeReason(item: KnowledgeBase) {
  if (editorOpen.value || sourceLocked.value) return translate('knowledge.closeEditor')
  return (item.enabledDocumentCount ?? item.documentCount)
    ? ''
    : translate('knowledge.emptyForCreation')
}

function compose(item: KnowledgeBase) {
  if (!canCompose.value || composeReason(item)) return
  try {
    if (readTopicCreation(owner.value)) {
      error.value = translate('knowledge.pendingCreation')
      return
    }
    const draft = readWorkbenchDraft(owner.value) ?? { topic: '', libraries: [], attachments: [] }
    if (!draft.libraries.some((library) => library.id === item.id)) {
      if (draft.libraries.length >= 100) {
        error.value = translate('knowledge.limitForCreation')
        return
      }
      saveWorkbenchDraft(owner.value, {
        ...draft,
        libraries: [
          ...draft.libraries,
          { id: item.id, name: item.name, workspaceId: item.workspaceId },
        ],
      })
    }
    emit('compose')
  } catch (failure) {
    error.value =
      failure instanceof Error ? failure.message : translate('knowledge.pendingCreation')
  }
}

const {
  items,
  busy,
  error: listError,
  limit,
  nextCursor,
  pageIndex,
  total,
  load,
  resetPage,
  restart,
  first,
  previous,
  next,
} = useCursorList<KnowledgeBase>({
  canRead: () => active && canRead.value,
  read: async (cursor, size) => {
    const epoch = requestEpoch
    error.value = ''
    readPendingDeletions()
    const params = new URLSearchParams({ limit: String(size), query: query.value })
    if (cursor) params.set('cursor', cursor)
    try {
      return (
        await api.request<KnowledgeList>(`/knowledge-bases?${params}`, {
          schema: 'KnowledgeList',
          ...(workspaceId.value ? { workspaceId: workspaceId.value } : {}),
        })
      ).data
    } catch (failure) {
      if (epoch === requestEpoch && isAccessDenied(failure)) clearPrivateState()
      throw failure
    }
  },
  get failureText() {
    return translate('knowledge.readFailed')
  },
  keepOnFailure: (failure) => !isAccessDenied(failure),
})

function resize(value: number) {
  limit.value = value
  resetPage()
}

watch([items, sourceLocked], ([list, locked]) => {
  if (!selectedKnowledge.value) return
  const matched = list.find((item) => item.id === selectedKnowledge.value?.id)
  if (!matched && locked) return
  if (matched) {
    selectedKnowledge.value = matched
    sourceKnowledge.value = actions.value.includes('source.read') ? matched : null
  }
})

function syncWorkspaceScope() {
  if (!active || scopeLocked.value || activeScope.value === scope.value) return false
  scope.value = activeScope.value
  void changeScope()
  return true
}
watch([activeScope, scopeLocked], syncWorkspaceScope)

function clearPrivateState() {
  requestEpoch++
  selectedKnowledge.value = null
  sourceKnowledge.value = null
  sourceLocked.value = false
  editorOpen.value = false
  deleting.value = null
  pendingDeletions.value = []
  notice.value = ''
}

watch(
  owner,
  () => {
    scopeEpoch++
    checkingAuthorization.value = false
    authorizationFailed.value = false
    clearPrivateState()
    teamActions.value = []
    scope.value = activeScope.value || 'personal'
    query.value = ''
    queryDraft.value = ''
    restart()
  },
  { flush: 'sync' }
)

watch(
  canRead,
  (allowed) => {
    if (allowed) return
    clearPrivateState()
    restart()
  },
  { flush: 'sync' }
)

watch(
  () => actions.value.includes('source.read'),
  (allowed) => {
    if (!allowed) {
      sourceKnowledge.value = null
      sourceLocked.value = false
    } else if (selectedKnowledge.value && !sourceKnowledge.value) {
      sourceKnowledge.value = selectedKnowledge.value
    }
  },
  { flush: 'sync' }
)

const manages = (item: KnowledgeBase) =>
  actions.value.includes('knowledge.manage') &&
  managesResource(item, actions.value, session.me?.user.id)
const managesSources = (item: KnowledgeBase) =>
  actions.value.includes('source.manage') &&
  managesResource(item, actions.value, session.me?.user.id)

function cardMenuItems(item: KnowledgeBase): RowActionItem[] {
  return [
    {
      key: 'open',
      label: translate('进入文档列表'),
      disabled: editorOpen.value || sourceLocked.value,
    },
    ...(canCompose.value
      ? [
          {
            key: 'compose',
            label: translate('knowledge.compose'),
            disabled: !!composeReason(item),
          },
        ]
      : []),
    {
      key: 'edit',
      label: translate(manages(item) ? 'knowledge.edit' : 'knowledge.view'),
      disabled: editorOpen.value || sourceLocked.value,
    },
    {
      key: 'delete',
      label: translate('knowledge.delete'),
      danger: true,
      separatorBefore: true,
      disabled: editorOpen.value || sourceLocked.value || !manages(item) || !managesSources(item),
    },
  ]
}

function onCardMenuSelect(item: KnowledgeBase, key: string, origin: Event | HTMLElement | null) {
  const el = origin instanceof Event ? (origin.currentTarget as HTMLElement | null) : origin
  if (key === 'open') openSources(item, origin)
  else if (key === 'compose') compose(item)
  else if (key === 'edit') openFromMenu(item.id, el)
  else if (key === 'delete') {
    trigger = el
    deleting.value = item
  }
}

function readPendingDeletions() {
  try {
    pendingDeletions.value = session.me
      ? pendingKnowledgeDeletions(session.me.user.id, workspaceId.value)
      : []
  } catch (failure) {
    error.value =
      failure instanceof Error
        ? failure.message
        : translate('knowledge.detail.deleteRecoveryFailed')
  }
}

function openDelete(item: KnowledgeBase, event: Event) {
  trigger = event.currentTarget as HTMLElement
  deleting.value = item
}

async function closeDelete() {
  const deletedId = deleting.value?.id
  deleting.value = null
  readPendingDeletions()
  if (deletedId && !items.value.some((item) => item.id === deletedId)) {
    selectedKnowledge.value = null
    sourceKnowledge.value = null
  }
  await nextTick()
  trigger?.focus()
}

async function deletionChanged() {
  readPendingDeletions()
  await load()
  if (selectedKnowledge.value && !items.value.some((i) => i.id === selectedKnowledge.value?.id)) {
    selectedKnowledge.value = null
    sourceKnowledge.value = null
  }
}

function openSources(item: KnowledgeBase, origin: Event | HTMLElement | null) {
  if (sourceLocked.value || editorOpen.value || !canRead.value) return
  sourceTrigger = origin instanceof Event ? (origin.currentTarget as HTMLElement | null) : origin
  selectedKnowledge.value = item
  sourceKnowledge.value = actions.value.includes('source.read') ? item : null
}

async function closeSources() {
  if (sourceLocked.value) return
  const prevId = selectedKnowledge.value?.id
  selectedKnowledge.value = null
  sourceKnowledge.value = null
  await nextTick()
  if (sourceTrigger?.isConnected) {
    sourceTrigger.focus()
    return
  }
  const cardBtn = prevId
    ? document.querySelector<HTMLButtonElement>(`button[data-knowledge-id="${prevId}"]`)
    : null
  if (cardBtn && !cardBtn.disabled) cardBtn.focus()
  else focusHeading()
}

async function refreshWorkspace() {
  const selected = selectedKnowledge.value
  await load()
  if (
    !selected ||
    !active ||
    !canRead.value ||
    selectedKnowledge.value?.id !== selected.id ||
    items.value.some((item) => item.id === selected.id)
  )
    return
  const epoch = requestEpoch
  const actor = owner.value
  try {
    const result = await api.request<KnowledgeBase>(`/knowledge-bases/${selected.id}`, {
      schema: 'KnowledgeBase',
      ...(selected.workspaceId ? { workspaceId: selected.workspaceId } : {}),
    })
    if (
      !active ||
      epoch !== requestEpoch ||
      actor !== owner.value ||
      !canRead.value ||
      selectedKnowledge.value?.id !== selected.id
    )
      return
    if (result.data.id !== selected.id || result.data.workspaceId !== selected.workspaceId)
      throw new Error(translate('knowledge.detail.knowledgeReceiptMismatch'))
    selectedKnowledge.value = result.data
    sourceKnowledge.value = actions.value.includes('source.read') ? result.data : null
  } catch (failure) {
    if (!active || epoch !== requestEpoch || actor !== owner.value) return
    if (isAccessDenied(failure)) {
      selectedKnowledge.value = null
      sourceKnowledge.value = null
      sourceLocked.value = false
    }
    error.value =
      failure instanceof Error
        ? failure.message
        : translate('knowledge.detail.knowledgeRefreshFailed')
  }
}

const emptyState = computed<EmptyStateContent>(() => {
  if (checkingAuthorization.value)
    return { title: translate('templates.checkingAccess'), visual: 'loading' }
  if (authorizationFailed.value)
    return { title: translate('knowledge.permissionFailed'), visual: 'error' }
  if (!canRead.value) return { title: translate('knowledge.readDenied'), visual: 'locked' }
  if (busy.value) return { title: translate('knowledge.loading'), visual: 'loading' }
  if (listError.value) return { title: translate('knowledge.readFailed'), visual: 'error' }
  if (query.value) return { title: translate('knowledge.noMatch'), visual: 'no-match' }
  return {
    title: translate('knowledge.empty'),
    description: translate(canCreate.value ? 'knowledge.emptyStart' : 'knowledge.emptyReadOnly'),
    visual: 'tray',
  }
})

async function changeScope() {
  scopeEpoch++
  checkingAuthorization.value = false
  authorizationFailed.value = false
  clearPrivateState()
  teamActions.value = []
  query.value = ''
  queryDraft.value = ''
  error.value = ''
  restart()
  if (workspaceId.value) await refreshCurrentScope()
}

async function refreshCurrentScope() {
  const generation = ++scopeEpoch
  const actor = owner.value
  const workspaceIdAtRequest = workspaceId.value
  const current = () =>
    active &&
    generation === scopeEpoch &&
    actor === owner.value &&
    workspaceIdAtRequest === workspaceId.value
  authorizationFailed.value = false
  if (workspaceIdAtRequest) {
    checkingAuthorization.value = true
    try {
      const workspace = (
        await api.request<Workspace>(`/workspaces/${workspaceIdAtRequest}`, {
          workspaceId: workspaceIdAtRequest,
          schema: 'Workspace',
        })
      ).data
      if (!current()) return
      teamActions.value = workspace.actions
    } catch (failure) {
      if (!current()) return
      teamActions.value = []
      authorizationFailed.value = true
      error.value =
        failure instanceof Error
          ? failure.message
          : translate('knowledge.detail.teamPermissionsFailed')
      return
    } finally {
      if (current()) checkingAuthorization.value = false
    }
  }
  if (current()) await load()
}

function search() {
  if (busy.value || !canRead.value || scopeLocked.value) return
  query.value = queryDraft.value.trim()
  resetPage()
}

function clearSearch() {
  if (busy.value || !canRead.value || scopeLocked.value) return
  queryDraft.value = ''
  document.getElementById(searchId)?.focus()
  search()
}

function open(id: string | null, event: Event) {
  openFromMenu(id, event.currentTarget as HTMLElement)
}

function openFromMenu(id: string | null, source: HTMLElement | null) {
  trigger = source
  editingId.value = id
  editorOpen.value = true
  notice.value = ''
}

async function close() {
  editorOpen.value = false
  await nextTick()
  trigger?.focus()
}

async function changed() {
  notice.value = translate('knowledge.detail.knowledgeSaved')
  await refreshWorkspace()
}

onActivated(() => {
  active = true
  if (!syncWorkspaceScope()) void refreshCurrentScope()
})

onDeactivated(() => {
  active = false
  requestEpoch++
  scopeEpoch++
  checkingAuthorization.value = false
})

onBeforeUnmount(() => {
  clearTimeout(noticeTimer)
  active = false
  requestEpoch++
  scopeEpoch++
})
</script>
