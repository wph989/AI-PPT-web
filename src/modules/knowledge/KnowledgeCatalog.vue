<template>
  <WorkspacePage
    title-id="knowledge-title"
    scene="knowledge"
    :detail="!!sourceKnowledge"
    :title="translate('knowledge.title')"
    :description="session.me ? translate('knowledge.description') : undefined"
    :aria-labelledby="sourceKnowledge ? 'sources-title' : 'knowledge-title'"
    :aria-busy="busy || checkingAuthorization"
    :inert="checkingAuthorization"
  >
    <template v-if="session.me" #actions>
      <Button
        :aria-label="`＋ ${translate('knowledge.create')}`"
        :disabled="!!createReason"
        :title="createReason || translate('knowledge.create')"
        @click="open(null, $event)"
      >
        <Plus class="size-4" aria-hidden="true" />{{ translate('knowledge.create') }}
      </Button>
    </template>
    <EmptyState
      v-if="!session.me"
      class="rounded-2xl border border-border bg-card py-14 shadow-[var(--shadow-card)]"
      :title="baseTranslate('guest.knowledgeTitle')"
      :description="baseTranslate('guest.knowledgeDescription')"
    >
      <template #icon>
        <BookOpen class="size-8 text-primary" aria-hidden="true" />
      </template>
      <template #actions>
        <Button
          @click="
            emit('requestLogin', {
              trigger: $event.currentTarget as HTMLElement,
              intentSummary: baseTranslate('guest.knowledgeDescription'),
              preservedTopic: '',
            })
          "
        >
          {{ baseTranslate('guest.knowledgeLoginButton') }}
        </Button>
        <Button variant="outline" @click="emit('ssoLogin')">
          {{ baseTranslate('guest.ssoLogin') }}
        </Button>
      </template>
    </EmptyState>
    <div v-else v-show="!sourceKnowledge" ref="catalogRoot" class="space-y-5">
      <form role="search" class="workspace-toolbar" @submit.prevent="search">
        <label :for="scopeId" class="sr-only">{{ translate('knowledge.scope') }}</label>
        <Select
          :id="scopeId"
          v-model="scope"
          :options="scopeOptions"
          :disabled="busy || editorOpen || !!sourceKnowledge"
          class="w-48 sm:w-52"
          @change="changeScope"
        />
        <LoadMoreButton
          v-if="session.workspaceCursor"
          :disabled="session.busy || editorOpen || !!sourceKnowledge"
          @click="session.moreWorkspaces"
        >
          {{ translate('knowledge.loadTeams') }}
        </LoadMoreButton>
        <Button v-if="authorizationFailed" variant="outline" size="sm" @click="refreshCurrentScope">
          {{ translate('knowledge.recheckAccess') }}
        </Button>
        <label :for="searchId" class="sr-only">{{ translate('knowledge.search') }}</label>
        <SearchField
          :id="searchId"
          v-model="queryDraft"
          :clear-label="translate('knowledge.clearSearch')"
          :disabled="editorOpen || !!sourceKnowledge || !canRead"
          :readonly="busy"
          maxlength="200"
          :placeholder="translate('knowledge.searchPlaceholder')"
          :submit-label="translate('knowledge.searchAction')"
          @clear="clearSearch"
        />
        <Button
          v-if="!queryDraft && query"
          variant="ghost"
          :disabled="busy || editorOpen"
          @click="clearSearch"
        >
          {{ translate('knowledge.clearSearch') }}
        </Button>
        <span
          v-if="canRead && !busy && !listError && (items.length || total === 0)"
          class="text-sm tabular-nums text-muted-foreground"
          aria-live="polite"
        >
          {{
            total === null
              ? translate('knowledge.pageCount', { count: items.length })
              : translate('knowledge.totalCount', { count: total })
          }}
        </span>
        <Button
          class="ml-auto"
          variant="ghost"
          :disabled="busy || !canRead || editorOpen"
          @click="load()"
        >
          <AppIcon name="refresh" />
          {{ translate('knowledge.refresh') }}
        </Button>
        <ToggleGroup
          :model-value="layout"
          :items="layoutOptions"
          :label="translate('knowledge.displayMode')"
          @update:model-value="changeLayout"
        >
          <template #item="{ item }">
            <AppIcon :name="item.value === 'list' ? 'list' : 'grid'" />
            <span>{{ item.label }}</span>
          </template>
        </ToggleGroup>
      </form>
      <p
        v-if="canRead && (!canCreate || !actions.includes('source.read'))"
        class="text-supporting text-muted-foreground"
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
      <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
      <div
        v-if="renderedLayout === 'cards' && items.length"
        class="catalog-cards grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-5"
      >
        <Card
          v-for="item in items"
          :key="item.id"
          :data-motion-id="item.id"
          class="resource-card flex flex-col overflow-hidden rounded-xl transition-colors duration-[180ms] ease-[var(--ease-apple)] hover:border-primary/40"
        >
          <div class="resource-card-body flex flex-1 flex-col p-4">
            <div class="mb-3.5 flex items-center justify-between">
              <span
                class="inline-flex size-11 items-center justify-center rounded-xl bg-[var(--paper-mint)] text-[#216b69]"
                ><BookOpen class="size-6" aria-hidden="true"
              /></span>
              <Badge :tone="item.visibility === 'private' ? 'neutral' : 'brand'">
                {{
                  translate(
                    item.visibility === 'private' ? 'knowledge.personal' : 'knowledge.teamShared'
                  )
                }}
              </Badge>
            </div>
            <h2 class="min-h-[2.75rem]">
              <button
                type="button"
                class="line-clamp-2 text-left text-base font-semibold leading-snug text-foreground hover:text-primary disabled:text-muted-foreground disabled:cursor-not-allowed cursor-pointer"
                :title="item.name"
                :disabled="editorOpen || !!sourceKnowledge || !actions.includes('source.read')"
                @click="openSources(item, $event)"
              >
                {{ item.name }}
              </button>
            </h2>
            <p
              v-if="item.description"
              class="mt-2 line-clamp-3 whitespace-pre-wrap break-words text-body text-[var(--text-secondary)]"
            >
              {{ item.description }}
            </p>
            <p class="mt-auto pt-4 text-supporting text-muted-foreground tabular-nums">
              {{
                item.documentCount === 0
                  ? translate('knowledge.detail.noDocuments')
                  : translate('knowledge.documentsEnabled')
                      .replace('{count}', String(item.documentCount))
                      .replace('{enabled}', String(item.enabledDocumentCount ?? '…'))
              }}
            </p>
            <div class="mt-3.5 flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <Button
                v-if="canCompose"
                size="sm"
                :disabled="!!composeReason(item)"
                :title="composeReason(item) || undefined"
                @click="compose(item)"
                >{{ translate('knowledge.compose') }}</Button
              >
              <Button
                variant="secondary"
                size="sm"
                :disabled="editorOpen || !!sourceKnowledge || !actions.includes('source.read')"
                :title="
                  actions.includes('source.read')
                    ? translate('knowledge.viewSources')
                    : translate('knowledge.needSourceRead')
                "
                @click="openSources(item, $event)"
              >
                {{ translate('knowledge.viewSources') }}
              </Button>
              <DropdownMenu
                :label="translate('knowledge.moreActions', { name: item.name })"
                :items="[
                  {
                    key: 'edit',
                    label: translate(manages(item) ? 'knowledge.edit' : 'knowledge.view'),
                    disabled: editorOpen || !!sourceKnowledge,
                  },
                  {
                    key: 'delete',
                    label: translate('knowledge.delete'),
                    danger: true,
                    title:
                      manages(item) && managesSources(item)
                        ? undefined
                        : translate('knowledge.needDeleteAccess'),
                    disabled:
                      editorOpen || !!sourceKnowledge || !manages(item) || !managesSources(item),
                  },
                ]"
                @select="
                  (key, trigger) =>
                    key === 'edit'
                      ? openFromMenu(item.id, trigger)
                      : openDeleteFromMenu(item, trigger)
                "
              />
            </div>
          </div>
        </Card>
      </div>
      <div v-if="renderedLayout === 'list' || !items.length">
        <Table
          v-if="renderedLayout === 'list' && items.length"
          :label="translate('knowledge.title')"
        >
          <TableHeader>
            <TableRow>
              <TableHead class="min-w-[200px]">{{ translate('knowledge.nameColumn') }}</TableHead>
              <TableHead class="min-w-[180px]">{{
                translate('knowledge.descriptionColumn')
              }}</TableHead>
              <TableHead class="min-w-[140px]">{{
                translate('knowledge.documentsColumn')
              }}</TableHead>
              <TableHead class="min-w-[120px]">{{ translate('knowledge.scopeColumn') }}</TableHead>
              <TableHead class="min-w-[240px]">{{ translate('knowledge.actions') }}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow
              v-for="item in items"
              :key="item.id"
              :data-motion-id="item.id"
              :data-selected="(editorOpen && editingId === item.id) || undefined"
            >
              <TableCell class="max-w-80">
                <div class="flex min-w-0 items-center gap-3">
                  <span
                    class="grid size-9 shrink-0 place-items-center rounded-lg bg-[var(--paper-mint)] text-[#216b69]"
                  >
                    <BookOpen class="size-5" aria-hidden="true" />
                  </span>
                  <button
                    type="button"
                    class="line-clamp-2 min-w-0 break-words text-left font-medium text-foreground hover:text-primary disabled:text-muted-foreground disabled:cursor-not-allowed cursor-pointer"
                    :title="item.name"
                    :disabled="editorOpen || !!sourceKnowledge || !actions.includes('source.read')"
                    @click="openSources(item, $event)"
                  >
                    {{ item.name }}
                  </button>
                </div>
              </TableCell>
              <TableCell class="max-w-96 break-words text-muted-foreground">
                <span class="line-clamp-2" :title="item.description || undefined">
                  {{ item.description || translate('knowledge.noDescription') }}
                </span>
              </TableCell>
              <TableCell class="whitespace-nowrap">
                <span class="font-medium">{{
                  translate('knowledge.documents').replace('{count}', String(item.documentCount))
                }}</span>
                <small class="block text-xs text-muted-foreground">
                  {{
                    item.enabledDocumentCount === null || item.enabledDocumentCount === undefined
                      ? translate('knowledge.enabledCountPending')
                      : translate('knowledge.enabledCount').replace(
                          '{count}',
                          String(item.enabledDocumentCount)
                        )
                  }}
                </small>
              </TableCell>
              <TableCell class="whitespace-nowrap">
                <Badge :tone="item.visibility === 'private' ? 'neutral' : 'brand'">
                  {{
                    translate(
                      item.visibility === 'private' ? 'knowledge.personal' : 'knowledge.teamShared'
                    )
                  }}
                </Badge>
              </TableCell>
              <TableCell class="whitespace-nowrap">
                <div class="flex flex-wrap items-center gap-1.5">
                  <Button
                    v-if="canCompose"
                    size="sm"
                    :disabled="!!composeReason(item)"
                    :title="composeReason(item) || undefined"
                    @click="compose(item)"
                    >{{ translate('knowledge.compose') }}</Button
                  >
                  <Button
                    variant="outline"
                    size="sm"
                    :disabled="editorOpen || !!sourceKnowledge || !actions.includes('source.read')"
                    :title="
                      actions.includes('source.read')
                        ? translate('knowledge.viewSources')
                        : translate('knowledge.needSourceRead')
                    "
                    @click="openSources(item, $event)"
                  >
                    {{ translate('knowledge.viewSources') }}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    :disabled="editorOpen || !!sourceKnowledge"
                    @click="open(item.id, $event)"
                  >
                    {{ translate(manages(item) ? 'knowledge.edit' : 'knowledge.view') }}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    class="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    :disabled="
                      editorOpen || !!sourceKnowledge || !manages(item) || !managesSources(item)
                    "
                    :title="
                      manages(item) && managesSources(item)
                        ? translate('knowledge.delete')
                        : translate('knowledge.needDeleteAccess')
                    "
                    @click="openDelete(item, $event)"
                  >
                    {{ translate('knowledge.delete') }}
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <EmptyState v-if="!items.length" v-bind="emptyState" role="status" class="catalog-empty">
          <template v-if="emptyState.visual === 'no-match'" #actions>
            <Button variant="outline" :disabled="editorOpen" @click="clearSearch">{{
              translate('knowledge.showAll')
            }}</Button>
          </template>
          <template v-else-if="emptyState.visual === 'tray' && canCreate" #actions>
            <Button
              variant="outline"
              :disabled="!!createReason"
              :title="createReason || undefined"
              @click="open(null, $event)"
            >
              <Plus class="size-4" aria-hidden="true" />{{ translate('knowledge.firstCreate') }}
            </Button>
          </template>
        </EmptyState>
      </div>
      <CursorPager
        id="knowledge-page-size"
        :page="pageIndex + 1"
        :count="items.length"
        :total="total"
        v-model:size="limit"
        :has-next="!!nextCursor"
        :disabled="busy || editorOpen || !!sourceKnowledge"
        @previous="previous"
        @next="next"
        @size="resetPage"
      />
    </div>
    <Alert
      v-if="
        pendingDeletions.length &&
        actions.includes('knowledge.manage') &&
        actions.includes('source.manage')
      "
      tone="warning"
      class="mt-5 space-y-2"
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
    <KnowledgeDeleteDialog
      v-if="deleting"
      :knowledge="deleting"
      :can-manage="manages(deleting) && managesSources(deleting)"
      :can-read-task="actions.includes('task.read')"
      @close="closeDelete"
      @changed="deletionChanged"
    />
    <div v-if="sourceKnowledge" class="min-w-0">
      <SourceDocuments
        :key="sourceKnowledge.id"
        standalone
        :knowledge="sourceKnowledge"
        :actions="actions"
        :can-manage="managesSources(sourceKnowledge)"
        @close="closeSources"
        @changed="refreshWorkspace"
        @locked="sourceLocked = $event"
      >
        <template #settings>
          <Button
            variant="outline"
            size="sm"
            :disabled="sourceLocked || editorOpen"
            @click="open(sourceKnowledge.id, $event)"
          >
            {{
              translate(manages(sourceKnowledge) ? 'knowledge.settings' : 'knowledge.viewSettings')
            }}
          </Button>
        </template>
      </SourceDocuments>
    </div>
    <KnowledgeEditor
      v-if="editorOpen"
      :knowledge-id="editingId"
      :workspace-id="workspaceId"
      :actions="actions"
      @close="close"
      @changed="changed"
    />
  </WorkspacePage>
</template>
<script setup lang="ts">
import { BookOpen, Plus } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import DropdownMenu from '@/components/ui/DropdownMenu.vue'
import EmptyState, { type EmptyStateContent } from '@/components/ui/EmptyState.vue'
import SearchField from '@/components/ui/SearchField.vue'
import Select from '@/components/ui/Select.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import ToggleGroup from '@/components/ui/ToggleGroup.vue'
import WorkspacePage from '../ui/WorkspacePage.vue'
import AppIcon from '../ui/AppIcon.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { useResourceLayout } from '../ui/view-transition'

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
import { useLocale as useRootLocale } from '../i18n'
import { useLocale } from './messages'
import { api, isAccessDenied } from '../shared/api'
import { managesResource } from '../shared/team-admin'
import { useSession } from '../identity/session'
import { useCursorList } from '../shared/cursor-list'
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
const { translate } = useLocale()
const { translate: baseTranslate } = useRootLocale()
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
const catalogRoot = ref<HTMLElement>()
const { layout, renderedLayout, changeLayout } = useResourceLayout('list', catalogRoot)
const layoutOptions = computed(() => [
  { value: 'cards', label: translate('knowledge.cards') },
  { value: 'list', label: translate('knowledge.list') },
])
const scope = ref('personal'),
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
const sourceKnowledge = ref<KnowledgeBase | null>(null)
const deleting = ref<KnowledgeBase | null>(null),
  pendingDeletions = ref<KnowledgeBase[]>([])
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
  if (editorOpen.value || sourceKnowledge.value) return translate('knowledge.closeEditor')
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
  // 缓存页面停用期间不读取；回到页面时 onActivated 会重新核对授权再读。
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
      // 列表自己会清空；这里收起依附于这个范围的资料工作区、编辑和删除窗口。
      if (epoch === requestEpoch && isAccessDenied(failure)) clearPrivateState()
      throw failure
    }
  },
  get failureText() {
    return translate('knowledge.readFailed')
  },
  keepOnFailure: (failure) => !isAccessDenied(failure),
})
// 资料工作区显示的是列表里那一项：列表重读后换成最新的记录。
watch(items, (list) => {
  const selected = list.find((item) => item.id === sourceKnowledge.value?.id)
  if (selected) sourceKnowledge.value = selected
})
/** 撤下依附于当前账号和范围的工作区、窗口及待核对记录；列表由调用方另行重读或清空。 */
function clearPrivateState() {
  requestEpoch++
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
    scope.value = 'personal'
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
  if (
    sourceLocked.value ||
    editorOpen.value ||
    !canRead.value ||
    !actions.value.includes('source.read')
  )
    return
  // 工作区入口与设置弹窗入口分开保存，返回目录时不能聚焦已卸载的设置按钮。
  if (!sourceKnowledge.value) sourceTrigger = event.currentTarget as HTMLElement
  sourceKnowledge.value = item
}
async function closeSources() {
  if (sourceLocked.value) return
  sourceKnowledge.value = null
  sourceLocked.value = false
  await nextTick()
  if (sourceTrigger?.isConnected) sourceTrigger.focus()
  else focusHeading()
}
async function refreshWorkspace() {
  const selected = sourceKnowledge.value
  await load()
  // 搜索/分页可能不再包含当前库，设置保存后仍需单独核对当前工作区的权威信息。
  if (
    !selected ||
    !active ||
    !canRead.value ||
    sourceKnowledge.value?.id !== selected.id ||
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
      sourceKnowledge.value?.id !== selected.id
    )
      return
    if (result.data.id !== selected.id || result.data.workspaceId !== selected.workspaceId)
      throw new Error(translate('knowledge.detail.knowledgeReceiptMismatch'))
    sourceKnowledge.value = result.data
  } catch (failure) {
    if (!active || epoch !== requestEpoch || actor !== owner.value) return
    if (isAccessDenied(failure)) {
      sourceKnowledge.value = null
      sourceLocked.value = false
    }
    error.value =
      failure instanceof Error
        ? failure.message
        : translate('knowledge.detail.knowledgeRefreshFailed')
  }
}
// 团队权限正在核对或没有核对成功时，不能显示成“没有权限”。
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
    // 缓存目录可读不代表仍有管理权限。核对期间用inert暂停操作，保留原工作区及待核对请求。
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
      // 无法取得当前授权时不沿用旧管理员资格；持久化原请求仍可在授权恢复后核对。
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
  if (busy.value || !canRead.value || editorOpen.value) return
  query.value = queryDraft.value.trim()
  resetPage()
}
function clearSearch() {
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
  // 缓存返回时刷新授权和目录，正在核对的工作区实例继续保留。
  void refreshCurrentScope()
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
