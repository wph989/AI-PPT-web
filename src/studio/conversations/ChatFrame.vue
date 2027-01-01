<template>
  <div class="flex min-h-0 min-w-0 flex-1 bg-card">
    <aside
      v-if="!embedded && showLibrary"
      class="flex min-h-0 shrink-0 flex-col bg-[color-mix(in_srgb,var(--foreground)_3.5%,var(--card))] px-3 py-3"
      :class="query.trim() ? 'w-[clamp(360px,26vw,410px)]' : 'w-[clamp(258px,18.5vw,308px)]'"
      :aria-label="isEn ? 'Chat library' : '对话历史'"
    >
      <div class="flex min-h-10 items-center justify-between gap-2 pl-2">
        <button
          type="button"
          class="flex cursor-pointer items-center gap-2 rounded-lg py-1 text-[16px] font-semibold"
          :aria-label="isEn ? 'PageCraft home' : '页序主页'"
          @click="store.navigate('home')"
        >
          <span
            class="grid size-7 place-items-center rounded-[10px] bg-linear-to-br from-blue-600 to-indigo-600 text-white"
            ><Layers class="size-4"
          /></span>
          {{ isEn ? 'PageCraft' : '页序' }}
        </button>
        <button
          type="button"
          class="icon"
          :aria-label="isEn ? 'Hide history' : '收起对话历史'"
          :title="isEn ? 'Hide history' : '收起对话历史'"
          @click="showLibrary = false"
        >
          <PanelLeftClose class="size-[17px]" />
        </button>
      </div>
      <button
        type="button"
        class="mt-3 flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl bg-card px-3.5 text-[14px] font-medium text-foreground shadow-xs ring-1 ring-foreground/8 transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        aria-keyshortcuts="Control+Shift+O"
        :title="isEn ? 'New chat (Ctrl+Shift+O)' : '新对话（Ctrl+Shift+O）'"
        @click="newChat(project)"
      >
        <SquarePen class="size-4 shrink-0" aria-hidden="true" />{{ isEn ? 'New chat' : '新对话' }}
      </button>
      <div
        class="my-2 flex min-h-10 items-center gap-2.5 rounded-xl border border-transparent px-3 text-muted-foreground hover:bg-secondary focus-within:border-border focus-within:bg-card"
      >
        <Search class="size-4 shrink-0" aria-hidden="true" />
        <input
          ref="search"
          v-model="query"
          aria-keyshortcuts="Control+/ Control+K"
          :title="isEn ? 'Search chats (Ctrl+K)' : '搜索对话（Ctrl+K）'"
          type="search"
          maxlength="100"
          class="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
          :aria-label="isEn ? 'Search chats' : '搜索对话'"
          :placeholder="
            archived
              ? isEn
                ? 'Search archived chats'
                : '搜索已归档对话'
              : isEn
                ? 'Search chats'
                : '搜索对话'
          "
          @keydown="searchKeys"
        />
        <kbd v-if="!query" class="shrink-0 text-[11px] text-muted-foreground" aria-hidden="true"
          >Ctrl K</kbd
        >
      </div>
      <div
        ref="library"
        class="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]"
      >
        <template v-if="!query.trim() && !archived">
          <div class="flex items-center justify-between px-2 pt-1">
            <h3 class="section-title">{{ isEn ? 'Projects' : '项目' }}</h3>
            <button
              type="button"
              class="icon"
              :aria-label="isEn ? 'New project' : '新建项目'"
              :title="isEn ? 'New project' : '新建项目'"
              @click="begin('create')"
            >
              <FolderPlus class="size-[17px]" />
            </button>
          </div>
          <div v-if="projectError" class="p-2 text-xs leading-5 text-destructive" role="alert">
            {{ projectError
            }}<button type="button" class="ml-2 cursor-pointer underline" @click="readProjects">
              {{ isEn ? 'Retry' : '重试' }}
            </button>
          </div>
          <button
            v-if="!projects.length && !projectError"
            type="button"
            class="row w-full gap-2.5 pl-2.5 text-muted-foreground hover:text-foreground"
            @click="begin('create')"
          >
            <Folder class="size-4 shrink-0" />{{ isEn ? 'Create a project' : '创建第一个项目' }}
          </button>
          <div
            v-else-if="projects.length"
            class="max-h-[26vh] overflow-y-auto [scrollbar-width:thin]"
          >
            <div
              v-for="item in projects"
              :key="item.id"
              class="row group"
              :class="item.id === project && 'selected'"
            >
              <button
                type="button"
                :title="item.name"
                :aria-pressed="item.id === project"
                class="row-link"
                @click="newChat(item.id)"
              >
                <FolderOpen v-if="item.id === project" class="size-4 shrink-0" /><Folder
                  v-else
                  class="size-4 shrink-0"
                />
                <span class="truncate">{{ item.name }}</span>
              </button>
              <RecordActions
                :record="item"
                :is-en="isEn"
                @rename="begin('rename', item)"
                @remove="begin('remove', item)"
              />
            </div>
          </div>
        </template>
        <div
          v-if="archived || project || query.trim() || !chats.length"
          class="flex min-h-8 items-center justify-between gap-2 px-2"
          :class="!archived && !query.trim() && 'mt-4'"
        >
          <h3 class="section-title min-w-0 truncate" aria-live="polite">
            {{
              query.trim() || archived
                ? resultHeading
                : project
                  ? isEn
                    ? 'Project chats'
                    : '项目对话'
                  : isEn
                    ? 'Recent chats'
                    : '最近对话'
            }}
          </h3>
          <button
            v-if="project && (query.trim() || archived)"
            type="button"
            class="shrink-0 cursor-pointer rounded px-1 text-xs text-blue-700 hover:underline dark:text-blue-300"
            @click="searchAll = !searchAll"
          >
            {{ searchAll ? (isEn ? 'This project' : '仅本项目') : isEn ? 'All chats' : '全部对话' }}
          </button>
          <button
            v-else-if="project"
            type="button"
            class="cursor-pointer rounded px-1 text-xs text-blue-700 hover:underline dark:text-blue-300"
            @click="newChat(null)"
          >
            {{ isEn ? 'All chats' : '全部对话' }}
          </button>
        </div>
        <p
          v-if="excerptsUnavailable"
          role="status"
          class="px-2 py-1.5 text-xs text-muted-foreground"
        >
          {{ isEn ? 'Excerpts unavailable.' : '暂时无法读取匹配片段。' }}
          <button type="button" class="cursor-pointer underline" @click="refresh()">
            {{ isEn ? 'Retry' : '重试' }}
          </button>
        </p>
        <div v-if="libraryError" class="p-2 text-xs leading-5 text-destructive" role="alert">
          {{ libraryError
          }}<button type="button" class="ml-2 cursor-pointer underline" @click="refresh()">
            {{ isEn ? 'Retry' : '重试' }}
          </button>
        </div>
        <p v-else-if="!chats.length" class="px-2 py-3 text-[13px] leading-5 text-muted-foreground">
          {{
            searching
              ? isEn
                ? 'Loading…'
                : '正在读取…'
              : query.trim()
                ? isEn
                  ? 'No matches'
                  : '没有找到相关对话'
                : archived
                  ? isEn
                    ? 'No archived chats'
                    : '暂无已归档对话'
                  : isEn
                    ? 'No conversations yet'
                    : '暂无对话'
          }}
        </p>
        <template v-for="group in groups" :key="group.key">
          <h3 v-if="group.title" class="section-title mt-4 flex min-h-8 items-center px-2">
            {{ group.title }}
          </h3>
          <div
            v-for="item in group.items"
            :key="item.id"
            class="row group"
            :class="item.id === store.state.chatId && 'selected'"
          >
            <button
              type="button"
              :title="item.title"
              class="row-link"
              :data-chat-id="item.id"
              :data-chat-result="query.trim() ? item.id : undefined"
              :aria-label="query.trim() ? item.title : undefined"
              :aria-description="resultDescription(item)"
              :aria-current="item.id === store.state.chatId ? 'page' : undefined"
              @click="openResult(item)"
              @keydown="resultKeys"
            >
              <Pin
                v-if="item.pinned"
                class="size-3.5 shrink-0 text-blue-700 dark:text-blue-300"
                :aria-label="isEn ? 'Pinned' : '已置顶'"
              />
              <Presentation
                v-else-if="item.deckId"
                class="size-4 shrink-0"
                :aria-label="isEn ? 'Slides' : '文稿'"
              />
              <ChatSearchResult
                v-if="query.trim()"
                :chat="item"
                :message="matches.get(item.id)?.hit"
                :reply="matches.get(item.id)?.reply"
                :project="item.projectId ? projectNames.get(item.projectId) : undefined"
                :term="query"
                :is-en="isEn"
              />
              <span v-else class="truncate">{{ item.title }}</span>
              <span
                v-if="activity.has(item.id)"
                class="ml-auto flex shrink-0 items-center gap-1 text-[11px] font-medium"
                :class="
                  activity.get(item.id) === 'failed'
                    ? 'text-destructive'
                    : 'text-blue-700 dark:text-blue-300'
                "
                role="status"
              >
                <CircleAlert
                  v-if="activity.get(item.id) === 'failed'"
                  class="size-3.5"
                  aria-hidden="true"
                />
                <CheckCheck
                  v-else-if="activity.get(item.id) === 'done'"
                  class="size-3.5"
                  aria-hidden="true"
                />
                {{ backgroundLabel(item.id) }}
              </span>
              <time
                v-else-if="!query.trim() && times.has(item.id) && !item.activeTaskIds.length"
                :datetime="item.updatedAt"
                class="ml-auto shrink-0 text-[11px] font-normal text-muted-foreground tabular-nums"
                aria-hidden="true"
                >{{ times.get(item.id) }}</time
              >
              <LoaderCircle
                v-else-if="item.activeTaskIds.length"
                class="ml-auto size-3.5 shrink-0 motion-safe:animate-spin"
                :aria-label="isEn ? 'Running' : '正在运行'"
              />
            </button>
            <RecordActions
              :record="item"
              :archived="archived"
              :is-en="isEn"
              @move="begin('move', item)"
              @archive="changeArchive(item)"
              @pin="change({ action: 'pin', id: item.id, record: item })"
              @rename="begin('rename', item)"
              @remove="begin('remove', item)"
            />
          </div>
        </template>
        <Button
          v-if="cursor"
          variant="ghost"
          size="sm"
          class="mt-1 w-full"
          :disabled="searching || readingExcerpts"
          @click="refresh(cursor)"
          >{{ isEn ? 'Load more' : '加载更多' }}</Button
        >
      </div>
      <div
        v-if="lastArchive"
        class="mt-2 flex items-center gap-1 rounded-xl border border-border bg-card py-1 pr-1 pl-3 text-[13px]"
      >
        <span role="status" class="min-w-0 flex-1 truncate" :title="lastArchive.title">
          {{
            archived
              ? isEn
                ? 'Chat restored'
                : '已恢复对话'
              : isEn
                ? 'Chat archived'
                : '已归档对话'
          }}
          <span class="sr-only">{{ lastArchive.title }}</span>
        </span>
        <button
          ref="undo"
          type="button"
          class="min-h-8 cursor-pointer rounded-md px-1.5 font-medium text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-wait dark:text-blue-300"
          :disabled="saving"
          @click="changeArchive(lastArchive, true)"
        >
          {{ isEn ? 'Undo' : '撤销' }}
        </button>
        <button
          type="button"
          class="icon"
          :aria-label="isEn ? 'Dismiss' : '关闭提示'"
          @click="dismissArchive"
        >
          <X class="size-4" />
        </button>
      </div>
      <button
        ref="archiveToggle"
        type="button"
        class="row mt-2 w-full gap-2.5 pl-2.5 text-muted-foreground hover:text-foreground"
        :class="archived && 'selected'"
        @click="toggleArchive"
      >
        <ArrowLeft v-if="archived" class="size-[17px] shrink-0" /><Archive
          v-else
          class="size-[17px] shrink-0"
        />
        {{
          archived
            ? isEn
              ? 'Back to history'
              : '返回对话历史'
            : isEn
              ? 'Archived chats'
              : '已归档'
        }}
      </button>
      <button
        type="button"
        class="row w-full gap-2.5 pl-2.5 text-muted-foreground hover:text-foreground"
        @click="emit('memory')"
      >
        <Brain class="size-[17px] shrink-0" />{{ isEn ? 'Manage memory' : '管理记忆' }}
      </button>
      <button
        type="button"
        class="row w-full gap-2.5 pl-2.5 text-muted-foreground hover:text-foreground"
        @click="store.navigate('home')"
      >
        <LayoutGrid class="size-4 shrink-0" />{{ isEn ? 'Studio' : '工作台' }}
      </button>
    </aside>
    <div class="flex min-w-0 flex-1 flex-col">
      <header v-if="!embedded" class="flex min-h-15 items-center gap-2 px-5">
        <button
          v-if="!showLibrary"
          type="button"
          class="icon relative"
          :aria-label="isEn ? 'Show history' : '展开对话历史'"
          :aria-description="updates || undefined"
          :title="updates || (isEn ? 'Show history' : '展开对话历史')"
          @click="showLibrary = true"
        >
          <PanelLeftOpen class="size-[18px]" />
          <span
            v-if="updateCount"
            aria-hidden="true"
            class="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground"
            >{{ updateCount }}</span
          >
        </button>
        <button
          v-if="!showLibrary"
          type="button"
          class="icon"
          :aria-label="isEn ? 'New chat' : '新对话'"
          @click="newChat(project)"
        >
          <SquarePen class="size-[18px]" />
        </button>
        <template v-if="selectedProject">
          <button
            type="button"
            class="flex max-w-60 cursor-pointer items-center gap-2 truncate rounded-lg px-2 py-1.5 text-sm text-muted-foreground hover:bg-secondary"
            @click="newChat(selectedProject.id)"
          >
            <Folder class="size-4 shrink-0" aria-hidden="true" /><span class="truncate">{{
              selectedProject.name
            }}</span>
          </button>
          <ChevronRight class="size-4 shrink-0 text-muted-foreground" />
        </template>
        <h2 class="min-w-0 truncate text-sm font-medium">
          {{ activeTitle || chat?.title || deckTitle || (isEn ? 'New chat' : '新对话') }}
        </h2>
        <span class="ml-auto" />
        <button
          v-if="canFind"
          type="button"
          class="icon"
          aria-keyshortcuts="Control+Shift+F"
          :aria-label="isEn ? 'Find in chat' : '在对话中查找'"
          :title="isEn ? 'Find in chat (Ctrl+Shift+F)' : '在对话中查找（Ctrl+Shift+F）'"
          @click="emit('find')"
        >
          <Search class="size-4" aria-hidden="true" />
        </button>
        <Button v-if="!session.me" size="sm" @click="login">{{ isEn ? 'Sign in' : '登录' }}</Button>
        <button
          v-else-if="chat"
          type="button"
          class="icon"
          :title="isEn ? 'Rename chat' : '重命名对话'"
          :aria-label="isEn ? 'Rename chat' : '重命名对话'"
          @click="begin('rename', chats.find((c) => c.id === chat?.id) ?? chat)"
        >
          <Pencil class="size-4" />
        </button>
        <slot name="actions" />
      </header>
      <slot />
    </div>
    <Dialog
      v-if="edit"
      :title="dialogTitle"
      show-close
      :close-disabled="saving"
      @dismiss="edit = undefined"
    >
      <form class="space-y-5" @submit.prevent="change(edit)">
        <div v-if="edit.action === 'remove'" class="space-y-3 text-sm leading-6">
          <p class="font-medium [overflow-wrap:anywhere]">{{ name }}</p>
          <p>{{ removalDescription }}</p>
        </div>
        <div v-else-if="edit.action === 'move'" class="space-y-3 text-[13px]">
          <p class="font-medium [overflow-wrap:anywhere]">{{ name }}</p>
          <p class="leading-5 text-muted-foreground">
            {{
              isEn
                ? 'Messages stay in the chat. Future replies can use the destination project’s memories. Memories stay in their original project.'
                : '对话记录会保留。后续回复可使用目标项目的记忆，原项目记忆留在原处。'
            }}
          </p>
          <fieldset class="max-h-[40vh] space-y-1 overflow-y-auto overscroll-contain">
            <legend class="sr-only">{{ isEn ? 'Destination' : '目标项目' }}</legend>
            <label
              v-for="item in [{ id: '', name: isEn ? 'No project' : '不归入项目' }, ...projects]"
              :key="item.id"
              class="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 hover:bg-secondary has-checked:bg-secondary"
            >
              <input
                type="radio"
                v-model="destination"
                name="project"
                :value="item.id"
                :disabled="saving"
                class="size-4 shrink-0 accent-blue-700 dark:accent-blue-400"
              />
              <span class="min-w-0 [overflow-wrap:anywhere]">{{ item.name }}</span>
            </label>
          </fieldset>
          <p v-if="!projects.length" class="text-muted-foreground">
            {{ isEn ? 'Create a project from the sidebar first.' : '请先在侧栏新建项目。' }}
          </p>
        </div>
        <label v-else class="block space-y-2 text-[13px] font-medium">
          <span>{{
            isChatEdit ? (isEn ? 'Chat name' : '对话名称') : isEn ? 'Project name' : '项目名称'
          }}</span>
          <input
            ref="nameInput"
            v-model="name"
            :maxlength="isChatEdit ? 120 : 80"
            :readonly="saving"
            class="block h-10 w-full rounded-xl border border-border bg-transparent px-3 text-sm outline-none focus:border-ring"
          />
          <span
            v-if="edit.action === 'create'"
            class="block font-normal leading-5 text-muted-foreground"
            >{{
              isEn
                ? 'Conversations in this project can share project memories.'
                : '项目内的对话可以共用项目记忆。'
            }}</span
          >
        </label>
        <p v-if="failure" role="alert" class="text-sm text-destructive">{{ failure }}</p>
        <div class="flex justify-end gap-2">
          <Button type="button" variant="ghost" :disabled="saving" @click="edit = undefined">{{
            isEn ? 'Cancel' : '取消'
          }}</Button>
          <Button
            type="submit"
            :loading="saving"
            :disabled="edit.action === 'move' ? !canMove : !name.trim()"
            :variant="edit.action === 'remove' ? 'destructive' : 'default'"
            >{{
              edit.action === 'remove'
                ? isEn
                  ? 'Delete'
                  : '确认删除'
                : edit.action === 'move'
                  ? isEn
                    ? 'Move'
                    : '移动'
                  : edit.action === 'create'
                    ? isEn
                      ? 'Create'
                      : '创建'
                    : isEn
                      ? 'Save'
                      : '保存'
            }}</Button
          >
        </div>
      </form>
    </Dialog>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, nextTick, watch, onBeforeUnmount, onMounted } from 'vue'
import {
  Archive,
  ArrowLeft,
  Brain,
  CheckCheck,
  CircleAlert,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  Layers,
  LoaderCircle,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  Presentation,
  Search,
  SquarePen,
  X,
} from '@lucide/vue'
import Dialog from '@/components/ui/Dialog.vue'
import Button from '@/components/ui/Button.vue'
import { useSession } from '@/modules/identity/session'
import { useLocale } from '@/modules/i18n'
import { historyGroups, historyTimes } from '@/modules/conversations/history-groups'
import { useChatLibrary } from '@/modules/conversations/use-chat-library'
import type { AgentChat } from '@aippt/protocol/types'
import { useStudioStore } from '../state/studio-store'

import RecordActions from './RecordActions.vue'
import ChatSearchResult from './ChatSearchResult.vue'

const store = useStudioStore()
const session = useSession()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const props = defineProps<{
  chat?: AgentChat | null
  project: string | null
  embedded?: boolean
  canFind?: boolean
  deckTitle?: string
}>()
const emit = defineEmits<{
  changed: [chat: AgentChat]
  locate: [id: string, recent: boolean]
  newChat: [project: string | null]
  memory: []
  find: []
}>()
const project = computed(() => props.project)
const search = ref<HTMLInputElement>()
const archiveToggle = ref<HTMLButtonElement>()
const undo = ref<HTMLButtonElement>()
const library = ref<HTMLElement>()
const nameInput = ref<HTMLInputElement>()
const showLibrary = ref(true)
function login() {
  store.openLogin(
    isEn.value ? 'Sign in to send messages and save your chats.' : '登录后发送消息并保存对话。'
  )
}
const {
  chats,
  activity,
  projects,
  selectedProject,
  title: activeTitle,
  query,
  archived,
  lastArchive,
  searchAll,
  matches,
  readingExcerpts,
  excerptsUnavailable,
  ready,
  error: libraryError,
  projectError,
  loading: searching,
  saving,
  cursor,
  readProjects,
  refresh,
  edit,
  begin,
  change,
  name,
  destination,
  failure,
} = useChatLibrary(
  () => store.state.chatId,
  () => project.value,
  store.openChat,
  (updated) => emit('changed', updated),
  () => !props.embedded
)
const canMove = computed(() => {
  const item = edit.value?.record
  return item && 'projectId' in item && item.projectId !== (destination.value || null)
})

const times = computed(() => historyTimes(chats.value))
const projectNames = computed(() => new Map(projects.value.map((item) => [item.id, item.name])))
const resultHeading = computed(() => {
  const scope = !searchAll.value && selectedProject.value?.name
  const label = archived.value
    ? (isEn.value ? 'Archived' : '已归档') + (scope ? ' · ' + scope : '')
    : scope || (isEn.value ? 'Search results' : '搜索结果')
  return searching.value && !chats.value.length
    ? label
    : label + ' · ' + chats.value.length + (cursor.value ? '+' : '')
})
watch([query, searchAll, archived], () => library.value?.scrollTo(0, 0))
const updateCount = computed(() => chats.value.filter((item) => activity.has(item.id)).length)
const updates = computed(() =>
  updateCount.value
    ? isEn.value
      ? 'Updated chats: ' + updateCount.value
      : updateCount.value + ' 个对话有更新'
    : ''
)
function backgroundLabel(id: string) {
  switch (activity.get(id)) {
    case 'done':
      return isEn.value ? 'Done' : '已完成'
    case 'failed':
      return isEn.value ? 'Failed' : '未完成'
    case 'confirm':
      return isEn.value ? 'Review' : '待确认'
    case 'paused':
      return isEn.value ? 'Paused' : '已暂停'
    default:
      return ''
  }
}
const groups = computed(() =>
  query.value.trim() || project.value
    ? [{ key: 'results', title: '', items: chats.value }]
    : historyGroups(chats.value, isEn.value)
)
const isChatEdit = computed(() => !!edit.value?.record && 'title' in edit.value.record)
const dialogTitle = computed(() => {
  if (edit.value?.action === 'move') return isEn.value ? 'Move chat' : '移动对话'
  if (edit.value?.action === 'create') return isEn.value ? 'New project' : '新建项目'
  if (edit.value?.action === 'remove')
    return isChatEdit.value
      ? isEn.value
        ? 'Delete chat?'
        : '删除对话？'
      : isEn.value
        ? 'Delete project?'
        : '删除项目？'
  return isChatEdit.value
    ? isEn.value
      ? 'Rename chat'
      : '重命名对话'
    : isEn.value
      ? 'Rename project'
      : '重命名项目'
})
const removalDescription = computed(() => {
  const record = edit.value?.record
  if (record && 'deckId' in record)
    return record.deckId
      ? isEn.value
        ? 'This removes the chat from history. Your presentation, messages and project memories will stay available.'
        : '将从历史栏移除该对话，保留文稿、文稿内的消息和项目记忆。'
      : isEn.value
        ? 'This permanently deletes this chat and its messages.'
        : '删除后无法恢复这段对话及其中的消息。'
  return isEn.value
    ? 'Remove all chats in this project first. Deleting a project deletes its memories.'
    : '请先移除项目中的对话。删除项目会同时删除它的项目记忆。'
})
watch(edit, (value) => {
  if (value)
    void nextTick(() => {
      nameInput.value?.focus()
      nameInput.value?.select()
    })
})
function newChat(project: string | null) {
  archived.value = false
  query.value = ''
  lastArchive.value = undefined
  emit('newChat', project)
}
function toggleArchive() {
  archived.value = !archived.value
  search.value?.focus()
}
function dismissArchive() {
  lastArchive.value = undefined
  archiveToggle.value?.focus()
}
async function changeArchive(item: AgentChat, undoing = false) {
  const target = undoing ? archived.value : !archived.value
  await change({ action: target ? 'archive' : 'restore', id: item.id, record: item })
  await nextTick()
  // 菜单触发器所在行已移走，给键盘用户一个可以立刻撤销的位置。等待期间已转到输入框时保留焦点。
  if (document.activeElement !== document.body) return
  const row = library.value?.querySelector<HTMLButtonElement>('[data-chat-id="' + item.id + '"]')
  ;(row ?? undo.value ?? archiveToggle.value)?.focus()
}
function resultDescription(item: AgentChat) {
  if (!query.value.trim()) return
  const match = matches.value.get(item.id)
  return [
    item.projectId && projectNames.value.get(item.projectId),
    match?.hit.text,
    match?.reply && (isEn.value ? 'Assistant, ' : '助手，') + match.reply.text,
  ]
    .filter(Boolean)
    .join(' · ')
}
function openResult(item: AgentChat) {
  const hit = matches.value.get(item.id)?.hit
  const text = query.value.trim()
  const titleMatch = item.title.toLowerCase().includes(text.toLowerCase())
  const term =
    hit || (!titleMatch && (excerptsUnavailable.value || readingExcerpts.value)) ? text : ''
  if (!item.deckId)
    emit(
      'locate',
      item.id,
      !term && (activity.get(item.id) === 'done' || !!item.activeTaskIds.length)
    )
  if (!item.deckId || item.deckId !== store.state.deckId || item.id !== store.state.chatId)
    store.openChat(item.id, item.projectId)
  store.state.chatSearch = term
    ? {
        chatId: item.id,
        deckId: item.deckId,
        query: term,
        ...(hit ? { matchId: hit.id } : {}),
      }
    : null
}
async function searchKeys(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    query.value = ''
    return
  }
  if (!query.value.trim() || event.repeat || !['Enter', 'ArrowUp', 'ArrowDown'].includes(event.key))
    return
  event.preventDefault()
  if (!(await ready()) || !chats.value[0] || document.activeElement !== search.value) return
  if (event.key === 'Enter') openResult(chats.value[0])
  else {
    await nextTick()
    const results = library.value?.querySelectorAll<HTMLElement>('[data-chat-result]')
    results?.[event.key === 'ArrowDown' ? 0 : results.length - 1]?.focus()
  }
}
function resultKeys(event: KeyboardEvent) {
  if (
    !query.value.trim() ||
    event.isComposing ||
    event.keyCode === 229 ||
    !['ArrowUp', 'ArrowDown', 'Escape'].includes(event.key)
  )
    return
  event.preventDefault()
  event.stopPropagation()
  if (event.key === 'Escape') {
    search.value?.focus()
    query.value = ''
    return
  }
  const results = Array.from(
    library.value?.querySelectorAll<HTMLElement>('[data-chat-result]') ?? []
  )
  const index = results.indexOf(event.currentTarget as HTMLElement)
  const next = results[index + (event.key === 'ArrowDown' ? 1 : -1)]
  ;(next ?? search.value)?.focus()
}
defineExpose({ refresh })
function shortcut(event: KeyboardEvent) {
  if (
    event.isComposing ||
    event.keyCode === 229 ||
    event.defaultPrevented ||
    event.altKey ||
    event.repeat ||
    !(event.ctrlKey || event.metaKey) ||
    // 画布用 v-show 保留关闭的工具窗，只有仍显示的模态框应当独占键盘。
    Array.from(document.querySelectorAll('[aria-modal=true]')).some((el) => el.checkVisibility())
  )
    return
  if (props.canFind && event.shiftKey && event.key.toLowerCase() === 'f') {
    event.preventDefault()
    event.stopPropagation()
    emit('find')
    return
  }
  if (props.embedded) return
  if (event.shiftKey && event.key.toLowerCase() === 'o') {
    event.preventDefault()
    newChat(project.value)
  }
  if (event.key === '/' || event.key.toLowerCase() === 'k') {
    event.preventDefault()
    showLibrary.value = true
    void nextTick(() => search.value?.focus())
  }
}
// 编辑器输入区会阻止冒泡，捕获阶段只处理声明过的会话快捷键。
onMounted(() => window.addEventListener('keydown', shortcut, true))
onBeforeUnmount(() => window.removeEventListener('keydown', shortcut, true))
</script>
<style scoped>
.row {
  display: flex;
  align-items: center;
  min-height: 38px;
  border-radius: 10px;
  padding-right: 4px;
  cursor: pointer;
  color: var(--foreground);
  font-size: 13.5px;
  text-align: left;
}
.row:hover,
.icon:hover {
  background: var(--secondary);
}
.row.selected {
  background: color-mix(in srgb, var(--foreground) 7%, transparent);
  font-weight: 550;
}
.row-link {
  display: flex;
  align-items: center;
  gap: 9px;
  flex: 1;
  min-width: 0;
  min-height: 38px;
  cursor: pointer;
  padding: 0 4px 0 10px;
  text-align: left;
  border-radius: 9px;
}
.section-title {
  font-size: 12px;
  font-weight: 500;
  color: var(--muted-foreground);
}
.icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: 9px;
  cursor: pointer;
  color: var(--muted-foreground);
}
.row:focus-visible,
.row-link:focus-visible,
.icon:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: -2px;
}
</style>
