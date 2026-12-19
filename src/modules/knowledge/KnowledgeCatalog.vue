<template>
  <section
    class="knowledge-studio flex min-h-[calc(100dvh-16px)] flex-col bg-background"
    aria-labelledby="knowledge-title"
    :aria-busy="busy || checkingAuthorization"
    :inert="checkingAuthorization || undefined"
  >
    <!-- 访客态：单屏精炼 RAG 价值说明与登录入口（零旧版营销水词） -->
    <div v-if="!session.me" class="mx-auto w-full max-w-4xl px-6 py-12 xl:py-16 space-y-8">
      <div class="rounded-2xl border border-border bg-card p-8 xl:p-10 space-y-6">
        <div class="space-y-3">
          <div
            class="inline-flex size-11 items-center justify-center rounded-xl border border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)]"
          >
            <BookOpenCheck class="size-5" aria-hidden="true" />
          </div>
          <h1
            id="knowledge-title"
            class="text-2xl font-semibold tracking-[-0.02em] text-foreground"
          >
            {{ translate('knowledge.guestTitle') }}
          </h1>
          <p class="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {{ translate('knowledge.guestSubtitle') }}
          </p>
        </div>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div class="rounded-xl border border-border/80 bg-secondary/45 p-4 space-y-1.5">
            <strong class="block text-sm font-semibold text-foreground">
              {{ translate('knowledge.guestStep1Title') }}
            </strong>
            <p class="m-0 text-xs leading-relaxed text-muted-foreground">
              {{ translate('knowledge.guestStep1Desc') }}
            </p>
          </div>
          <div class="rounded-xl border border-border/80 bg-secondary/45 p-4 space-y-1.5">
            <strong class="block text-sm font-semibold text-foreground">
              {{ translate('knowledge.guestStep2Title') }}
            </strong>
            <p class="m-0 text-xs leading-relaxed text-muted-foreground">
              {{ translate('knowledge.guestStep2Desc') }}
            </p>
          </div>
          <div class="rounded-xl border border-border/80 bg-secondary/45 p-4 space-y-1.5">
            <strong class="block text-sm font-semibold text-foreground">
              {{ translate('knowledge.guestStep3Title') }}
            </strong>
            <p class="m-0 text-xs leading-relaxed text-muted-foreground">
              {{ translate('knowledge.guestStep3Desc') }}
            </p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-3 pt-1">
          <Button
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
          <Button variant="outline" @click="emit('ssoLogin')">
            {{ translate('login.organization') }}
          </Button>
        </div>
      </div>
    </div>

    <!-- 登录态：Dify 风格左目录 + 右详情主从式知识库工作台 -->
    <div v-else class="flex flex-1 min-h-0 flex-col lg:flex-row">
      <!-- 左侧知识库主目录栏（288px） -->
      <aside
        class="flex w-full shrink-0 flex-col border-b border-border bg-[var(--surface-panel)] lg:w-[288px] xl:w-[308px] lg:border-b-0 lg:border-r"
        :aria-label="translate('knowledge.title')"
      >
        <div class="flex items-center justify-between gap-2 border-b border-border px-4 py-3.5">
          <div class="flex min-w-0 items-center gap-2">
            <h1
              id="knowledge-title"
              tabindex="-1"
              class="m-0 truncate text-[15px] font-semibold tracking-[-0.015em] text-foreground focus:outline-none"
            >
              {{ translate('knowledge.title') }}
            </h1>
            <span
              v-if="canRead && !busy && !listError && (items.length || total === 0)"
              class="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground"
              aria-live="polite"
            >
              {{ total === null ? items.length : total }}
            </span>
          </div>

          <Button
            size="xs"
            :aria-label="`＋ ${translate('knowledge.create')}`"
            :disabled="!!createReason"
            :title="createReason || translate('knowledge.create')"
            @click="open(null, $event)"
          >
            <Plus class="size-3.5" aria-hidden="true" />
            <span>{{ translate('knowledge.create') }}</span>
          </Button>
        </div>

        <!-- 范围与搜索栏 -->
        <form role="search" class="space-y-2.5 border-b border-border p-3" @submit.prevent="search">
          <div class="flex items-center gap-1.5">
            <label :for="scopeId" class="sr-only">{{ translate('knowledge.scope') }}</label>
            <Select
              :id="scopeId"
              v-model="scope"
              :options="scopeOptions"
              size="sm"
              :disabled="busy || editorOpen || sourceLocked"
              class="flex-1 min-w-0"
              @change="onManualScopeChange"
            />
            <Button
              variant="ghost"
              size="icon-sm"
              :disabled="busy || !canRead || scopeLocked"
              :aria-label="translate('knowledge.refresh')"
              :title="translate('knowledge.refresh')"
              @click="load()"
            >
              <RefreshCw class="size-3.5" aria-hidden="true" />
            </Button>
          </div>

          <div v-if="session.workspaceCursor || authorizationFailed" class="flex flex-wrap gap-1.5">
            <LoadMoreButton
              v-if="session.workspaceCursor"
              :disabled="session.busy || editorOpen || sourceLocked"
              @click="session.moreWorkspaces"
            >
              {{ translate('knowledge.loadTeams') }}
            </LoadMoreButton>
            <Button
              v-if="authorizationFailed"
              variant="outline"
              size="xs"
              @click="refreshCurrentScope"
            >
              {{ translate('knowledge.recheckAccess') }}
            </Button>
          </div>

          <label :for="searchId" class="sr-only">{{ translate('knowledge.search') }}</label>
          <SearchField
            :id="searchId"
            v-model="queryDraft"
            class="w-full max-w-none"
            :clear-label="translate('knowledge.clearSearch')"
            :disabled="scopeLocked || !canRead"
            :title="sourceLocked ? translate('knowledge.switchLocked') : undefined"
            :readonly="busy"
            maxlength="200"
            :placeholder="translate('knowledge.searchPlaceholder')"
            :submit-label="translate('knowledge.searchAction')"
            @clear="clearSearch"
          />
          <Button
            v-if="!queryDraft && query"
            variant="ghost"
            size="xs"
            class="w-full"
            :disabled="busy || scopeLocked"
            @click="clearSearch"
          >
            {{ translate('knowledge.clearSearch') }}
          </Button>
        </form>

        <!-- 知识库目录列表 -->
        <div class="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-1.5">
          <div
            v-for="item in items"
            :key="item.id"
            :class="
              cn(
                'group relative flex items-start justify-between gap-2 rounded-xl border p-3 transition-colors',
                selectedKnowledge?.id === item.id
                  ? 'border-[var(--status-brand-border)] bg-[var(--status-brand-bg)]/75 shadow-[0_1px_2px_rgba(20,20,19,0.04)]'
                  : 'border-border/70 bg-card hover:border-border hover:bg-secondary/50'
              )
            "
          >
            <button
              type="button"
              :data-knowledge-id="item.id"
              class="flex min-w-0 flex-1 items-start gap-2.5 text-left disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              :disabled="editorOpen || (sourceLocked && selectedKnowledge?.id !== item.id)"
              :title="
                sourceLocked && selectedKnowledge?.id !== item.id
                  ? translate('knowledge.switchLocked')
                  : item.name
              "
              @click="openSources(item, $event)"
            >
              <span
                :class="
                  cn(
                    'mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg border',
                    selectedKnowledge?.id === item.id
                      ? 'border-[var(--status-brand-border)] bg-card text-[var(--status-brand-fg)]'
                      : 'border-border bg-secondary text-muted-foreground'
                  )
                "
              >
                <BookOpen class="size-4" aria-hidden="true" />
              </span>
              <span class="min-w-0 flex-1 space-y-1">
                <span class="line-clamp-1 block text-[13.5px] font-semibold text-foreground">
                  {{ item.name }}
                </span>
                <span class="block text-xs text-muted-foreground tabular-nums">
                  {{
                    item.documentCount === 0
                      ? translate('knowledge.detail.noDocuments')
                      : translate('knowledge.documentsEnabled')
                          .replace('{count}', String(item.documentCount))
                          .replace('{enabled}', String(item.enabledDocumentCount ?? '…'))
                  }}
                </span>
              </span>
            </button>

            <DropdownMenu
              :label="translate('knowledge.moreActions', { name: item.name })"
              :items="[
                {
                  key: 'edit',
                  label: translate(manages(item) ? 'knowledge.edit' : 'knowledge.view'),
                  disabled: editorOpen || sourceLocked,
                },
                {
                  key: 'delete',
                  label: translate('knowledge.delete'),
                  danger: true,
                  title:
                    manages(item) && managesSources(item)
                      ? undefined
                      : translate('knowledge.needDeleteAccess'),
                  disabled: editorOpen || sourceLocked || !manages(item) || !managesSources(item),
                },
              ]"
              @select="
                (key, menuTrigger) =>
                  key === 'edit'
                    ? openFromMenu(item.id, menuTrigger)
                    : openDeleteFromMenu(item, menuTrigger)
              "
            />
          </div>
        </div>

        <!-- 分页底栏 -->
        <div
          v-if="items.length || pageIndex > 0"
          class="border-t border-border bg-card/70 px-3 py-2"
        >
          <CursorPager
            id="knowledge-page-size"
            :page="pageIndex + 1"
            :count="items.length"
            :total="total"
            v-model:size="limit"
            :has-next="!!nextCursor"
            :disabled="busy || editorOpen || sourceLocked"
            @previous="previous"
            @next="next"
            @size="resetPage"
          />
        </div>
      </aside>

      <!-- 右侧知识库详情与流水线主工作区 -->
      <div class="flex-1 min-w-0 p-6 xl:p-8 space-y-5">
        <p
          v-if="canRead && (!canCreate || !actions.includes('source.read'))"
          class="text-xs text-muted-foreground"
          role="status"
        >
          <span v-if="!canCreate">{{ translate('knowledge.createAccess') }}</span>
          <span v-if="!actions.includes('source.read')">{{
            translate('knowledge.readSourceAccess')
          }}</span>
        </p>

        <Alert v-if="listError" tone="error">
          {{ listError }}{{ items.length ? translate('knowledge.snapshot') : '' }}
        </Alert>
        <Alert v-if="error" tone="error">{{ error }}</Alert>
        <p v-if="notice" class="text-sm text-[var(--status-success-fg)]" role="status">
          {{ notice }}
        </p>

        <Alert
          v-if="
            pendingDeletions.length &&
            actions.includes('knowledge.manage') &&
            actions.includes('source.manage')
          "
          tone="warning"
          class="space-y-2"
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

        <SourceDocuments
          v-if="sourceKnowledge"
          :key="sourceKnowledge.id"
          standalone
          master-detail
          :knowledge="sourceKnowledge"
          :actions="actions"
          :can-manage="managesSources(sourceKnowledge)"
          @close="closeSources"
          @changed="refreshWorkspace"
          @locked="sourceLocked = $event"
        >
          <template #compose>
            <Button
              v-if="canCompose"
              variant="teal"
              size="sm"
              :disabled="!!composeReason(sourceKnowledge)"
              :title="composeReason(sourceKnowledge) || undefined"
              @click="compose(sourceKnowledge)"
            >
              <Sparkles class="size-3.5" aria-hidden="true" />
              <span>{{ translate('knowledge.compose') }}</span>
            </Button>
          </template>
          <template #settings>
            <Button
              variant="outline"
              size="sm"
              :disabled="sourceLocked || editorOpen"
              @click="open(sourceKnowledge.id, $event)"
            >
              {{
                translate(
                  manages(sourceKnowledge) ? 'knowledge.settings' : 'knowledge.viewSettings'
                )
              }}
            </Button>
          </template>
        </SourceDocuments>

        <!-- 具备知识库读取/管理权限但缺少原件读取权限时的详情概览卡 -->
        <section
          v-else-if="selectedKnowledge"
          class="rounded-2xl border border-border bg-card p-6 space-y-5"
          :aria-label="selectedKnowledge.name"
        >
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="min-w-0 flex-1 space-y-2">
              <div class="flex flex-wrap items-center gap-2.5">
                <h2 class="m-0 text-lg font-semibold tracking-[-0.015em] text-foreground">
                  {{ selectedKnowledge.name }}
                </h2>
                <Badge
                  :tone="selectedKnowledge.visibility === 'private' ? 'neutral' : 'brand'"
                  effect="soft"
                >
                  {{
                    selectedKnowledge.visibility === 'private'
                      ? translate('knowledge.personal')
                      : translate('knowledge.teamShared')
                  }}
                </Badge>
              </div>
              <p class="m-0 text-sm leading-relaxed text-muted-foreground">
                {{ selectedKnowledge.description || translate('knowledge.noDescription') }}
              </p>
            </div>

            <div class="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                :disabled="editorOpen"
                @click="open(selectedKnowledge.id, $event)"
              >
                {{ translate(manages(selectedKnowledge) ? 'knowledge.edit' : 'knowledge.view') }}
              </Button>
              <Button
                variant="outline"
                size="sm"
                :disabled="
                  editorOpen || !manages(selectedKnowledge) || !managesSources(selectedKnowledge)
                "
                :title="
                  manages(selectedKnowledge) && managesSources(selectedKnowledge)
                    ? undefined
                    : translate('knowledge.needDeleteAccess')
                "
                @click="openDelete(selectedKnowledge, $event)"
              >
                {{ translate('knowledge.delete') }}
              </Button>
            </div>
          </div>

          <div
            class="flex flex-wrap items-center gap-4 border-t border-border/80 pt-4 text-xs text-muted-foreground tabular-nums"
          >
            <span>
              {{
                selectedKnowledge.documentCount === 0
                  ? translate('knowledge.detail.noDocuments')
                  : translate('knowledge.documentsEnabled')
                      .replace('{count}', String(selectedKnowledge.documentCount))
                      .replace('{enabled}', String(selectedKnowledge.enabledDocumentCount ?? '…'))
              }}
            </span>
            <span aria-hidden="true">·</span>
            <span>{{ translate('knowledge.needSourceRead') }}</span>
          </div>
        </section>

        <!-- 无选中知识库或空目录态 -->
        <div v-else class="py-8">
          <EmptyState v-bind="emptyState" role="status" class="catalog-empty">
            <template v-if="emptyState.visual === 'no-match'" #actions>
              <Button variant="outline" :disabled="editorOpen" @click="clearSearch">
                {{ translate('knowledge.showAll') }}
              </Button>
            </template>
            <template v-else-if="emptyState.visual === 'tray' && canCreate" #actions>
              <Button
                :disabled="!!createReason"
                :title="createReason || undefined"
                @click="open(null, $event)"
              >
                <Plus class="size-4" aria-hidden="true" />
                <span>{{ translate('knowledge.firstCreate') }}</span>
              </Button>
            </template>
          </EmptyState>
        </div>
      </div>
    </div>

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
import { BookOpen, BookOpenCheck, Plus, RefreshCw, Sparkles } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import DropdownMenu from '@/components/ui/DropdownMenu.vue'
import EmptyState, { type EmptyStateContent } from '@/components/ui/EmptyState.vue'
import SearchField from '@/components/ui/SearchField.vue'
import Select from '@/components/ui/Select.vue'
import { cn } from '@/lib/utils'
import LoadMoreButton from '../ui/LoadMoreButton.vue'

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
import type { KnowledgeBase, KnowledgeList, Workspace } from '@aippt/protocol/types'
import { useLocale } from './messages'
import { api, isAccessDenied } from '../shared/api'
import { managesResource } from '../shared/team-admin'
import { useSession } from '../identity/session'
import { useCursorList } from '../shared/cursor-list'
import { useWorkspaceScope } from '../shell/workspace-scope'
import KnowledgeEditor from './KnowledgeEditor.vue'
import CursorPager from '../ui/CursorPager.vue'
import SourceDocuments from './SourceDocuments.vue'
import KnowledgeDeleteDialog from './KnowledgeDeleteDialog.vue'
import { pendingKnowledgeDeletions } from './knowledge-command-recovery'
import {
  readTopicCreation,
  readWorkbenchDraft,
  saveWorkbenchDraft,
} from '../workbench/topic-creation-recovery'

const emit = defineEmits<{
  compose: []
  requestLogin: [
    payload: { trigger: HTMLElement | null; intentSummary: string; preservedTopic: string },
  ]
  ssoLogin: []
}>()

const session = useSession()
const { activeScope, setWorkspaceScope } = useWorkspaceScope()
const { translate } = useLocale()
const scopeId = useId(),
  searchId = useId()

const scopeOptions = computed(() => [
  { label: translate('knowledge.myLibraries'), value: 'personal' },
  ...session.workspaces.map((team) => ({ label: team.name, value: team.id })),
])

function openDeleteFromMenu(item: KnowledgeBase, source: HTMLElement) {
  trigger = source
  deleting.value = item
}

const sourceLocked = ref(false)
const scope = ref(activeScope.value || 'personal'),
  teamActions = ref<string[]>([]),
  checkingAuthorization = ref(false),
  authorizationFailed = ref(false),
  error = ref(''),
  notice = ref(''),
  query = ref(''),
  queryDraft = ref('')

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

const editorOpen = ref(false),
  editingId = ref<string | null>(null)
const selectedKnowledge = ref<KnowledgeBase | null>(null)
const sourceKnowledge = ref<KnowledgeBase | null>(null)
const deleting = ref<KnowledgeBase | null>(null),
  pendingDeletions = ref<KnowledgeBase[]>([])
const scopeLocked = computed(() => sourceLocked.value || editorOpen.value || !!deleting.value)
defineExpose({ scopeLocked })
const workspaceId = computed(() => (scope.value === 'personal' ? null : scope.value))
const actions = computed(() =>
  workspaceId.value ? teamActions.value : (session.me?.personalActions ?? [])
)
const canRead = computed(() => actions.value.includes('knowledge.read')),
  canCreate = computed(() => actions.value.includes('knowledge.create'))
const createReason = computed(() => {
  if (!canCreate.value) return translate('knowledge.noCreatePermission')
  if (busy.value) return translate('knowledge.waitForRead')
  return editorOpen.value ? translate('knowledge.closeEditor') : ''
})
const focusHeading = () => document.getElementById('knowledge-title')?.focus()
let trigger: HTMLElement | null = null,
  sourceTrigger: HTMLElement | null = null,
  active = true,
  requestEpoch = 0,
  scopeEpoch = 0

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

// 在途查询可能在资料编辑开始后才返回，保留草稿直到解锁，再与最新目录对齐。
watch([items, sourceLocked], ([list, locked]) => {
  const matched = list.find((item) => item.id === selectedKnowledge.value?.id)
  if (!matched && locked) return
  const selected = matched ?? list[0] ?? null
  selectedKnowledge.value = selected
  sourceKnowledge.value = actions.value.includes('source.read') ? selected : null
})

// 缓存期间可能切换过空间，待原操作结束后再按最新范围重新授权。
function syncWorkspaceScope() {
  if (!active || scopeLocked.value || activeScope.value === scope.value) return false
  scope.value = activeScope.value
  void changeScope()
  return true
}
watch([activeScope, scopeLocked], syncWorkspaceScope)

function onManualScopeChange() {
  setWorkspaceScope(scope.value)
  void changeScope()
}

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
    } else if (!sourceKnowledge.value) {
      const target = selectedKnowledge.value ?? items.value[0] ?? null
      selectedKnowledge.value = target
      sourceKnowledge.value = target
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
  deleting.value = null
  readPendingDeletions()
  await nextTick()
  trigger?.focus()
}

async function deletionChanged() {
  readPendingDeletions()
  await load()
}

function openSources(item: KnowledgeBase, event: Event) {
  if (sourceLocked.value || editorOpen.value || !canRead.value) return
  sourceTrigger = event.currentTarget as HTMLElement
  selectedKnowledge.value = item
  sourceKnowledge.value = actions.value.includes('source.read') ? item : null
}

async function closeSources() {
  if (sourceLocked.value) return
  const prevId = selectedKnowledge.value?.id
  await nextTick()
  if (sourceTrigger?.isConnected) {
    sourceTrigger.focus()
    return
  }
  const railBtn = prevId
    ? document.querySelector<HTMLButtonElement>(`button[data-knowledge-id="${prevId}"]`)
    : null
  if (railBtn && !railBtn.disabled) railBtn.focus()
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
  const epoch = requestEpoch,
    actor = owner.value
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
  // 旧团队的请求已失效，切回个人空间时没有后续授权请求来解除 inert。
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
  const generation = ++scopeEpoch,
    actor = owner.value,
    workspaceIdAtRequest = workspaceId.value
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

function openFromMenu(id: string | null, source: HTMLElement) {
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
