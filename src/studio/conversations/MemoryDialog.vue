<template>
  <Dialog
    :title="isEn ? 'Manage memory' : '管理记忆'"
    show-close
    :close-disabled="saving"
    @escape-key-down="clearSearch"
    @dismiss="requestClose(true)"
  >
    <div class="space-y-4 text-sm">
      <fieldset class="grid gap-2">
        <legend class="mb-2 text-[13px] font-medium">
          {{ isEn ? 'Use in this conversation' : '本对话使用的记忆' }}
        </legend>
        <div class="flex flex-wrap gap-1 rounded-xl bg-secondary/70 p-1">
          <button
            v-for="mode in modes"
            :key="mode.id"
            type="button"
            class="min-h-8 flex-1 cursor-pointer rounded-lg px-2 text-[13px] text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs hover:text-foreground disabled:cursor-default"
            :disabled="busy"
            :aria-pressed="selectedMode === mode.id"
            @click="options = { ...options, memory: mode.id }"
          >
            {{ mode.label }}
          </button>
        </div>
        <p class="text-xs leading-5 text-muted-foreground">
          {{
            busy
              ? isEn
                ? 'You can change this after the reply finishes.'
                : '本轮回复结束后可切换记忆范围。'
              : isEn
                ? 'The assistant can use relevant enabled memories from this scope.'
                : '助手可参考所选范围内已启用、与提问相关的记忆。'
          }}
        </p>
      </fieldset>
      <div class="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <div
          role="group"
          :aria-label="isEn ? 'Manage by scope' : '按范围管理'"
          class="flex min-w-0 flex-wrap gap-x-4 gap-y-2"
        >
          <button
            v-for="tab in tabs"
            :key="tab.id"
            type="button"
            :aria-pressed="scope === tab.id"
            class="max-w-60 cursor-pointer truncate text-muted-foreground hover:text-foreground aria-pressed:font-semibold aria-pressed:text-foreground"
            :disabled="saving || !!editing?.item || !!discard"
            :title="tab.label"
            @click="select(tab.id)"
          >
            {{ tab.label }}
          </button>
        </div>
        <Button
          v-if="!editing"
          variant="outline"
          size="sm"
          :disabled="!!failure || loading"
          @click="edit()"
          ><Plus class="size-4" />{{ isEn ? 'Add' : '添加记忆' }}</Button
        >
      </div>
      <p class="text-xs leading-5 text-muted-foreground">
        {{
          scope === 'user'
            ? isEn
              ? 'Personal memories can be used across conversations.'
              : '个人记忆可跨对话使用，例如常用语言或写作偏好。'
            : isEn
              ? 'Only conversations in this project can use these notes.'
              : '项目记忆只用于当前项目，例如目标读者或术语约定。'
        }}
      </p>
      <p
        v-if="editing && !included"
        role="status"
        class="rounded-lg bg-secondary px-3 py-2 text-xs leading-5"
      >
        {{
          isEn
            ? 'This conversation will not use this memory with its current settings.'
            : '本对话当前未使用此范围，保存后也会保持原设置。'
        }}
      </p>
      <form v-if="editing" class="space-y-2" @submit.prevent="save">
        <textarea
          ref="input"
          v-model="text"
          autofocus
          :maxlength="500"
          rows="3"
          :aria-label="isEn ? 'Memory content' : '记忆内容'"
          :readonly="saving || !!discard"
          :placeholder="
            scope === 'user'
              ? isEn
                ? 'I prefer short answers.'
                : '例如，默认用中文回复，先给结论。'
              : isEn
                ? 'This report is for the finance team.'
                : '例如，本项目面向财务团队，金额单位为万元。'
          "
          class="w-full resize-y rounded-xl border border-border bg-card px-3 py-2 leading-6 outline-none focus:border-ring"
        />
        <div v-if="discard" class="flex flex-wrap items-center justify-end gap-2" role="alert">
          <span class="mr-auto text-[13px]">{{
            isEn ? 'Discard unsaved changes?' : '放弃未保存的修改？'
          }}</span>
          <Button type="button" size="sm" variant="ghost" @click="continueEditing">{{
            isEn ? 'Keep editing' : '继续编辑'
          }}</Button>
          <Button type="button" size="sm" variant="destructive-outline" @click="abandon">{{
            isEn ? 'Discard' : '放弃修改'
          }}</Button>
        </div>
        <div
          v-else-if="conflict"
          class="space-y-2 rounded-lg bg-secondary/60 p-3 text-[13px]"
          role="alert"
        >
          <p class="font-medium">
            {{
              conflict === 'deleted'
                ? isEn
                  ? 'This memory was deleted elsewhere.'
                  : '这条记忆已在其他窗口删除。'
                : isEn
                  ? 'This memory changed elsewhere. The latest version is below.'
                  : '其他窗口修改了这条记忆，下面是最新内容。'
            }}
          </p>
          <p
            v-if="conflict !== 'deleted'"
            class="max-h-28 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere]"
          >
            {{ conflict.content }}
          </p>
          <div class="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" @click="requestClose(false)">{{
              isEn ? 'Cancel' : '取消'
            }}</Button>
            <Button type="button" size="sm" @click="resolveConflict">{{
              conflict === 'deleted'
                ? isEn
                  ? 'Edit as new'
                  : '作为新记忆编辑'
                : isEn
                  ? 'Review my edit'
                  : '基于新版继续编辑'
            }}</Button>
          </div>
        </div>
        <div v-else class="flex items-center justify-end gap-2">
          <span class="mr-auto text-xs text-muted-foreground tabular-nums"
            >{{ text.length }} / 500</span
          >
          <Button
            size="sm"
            type="button"
            variant="ghost"
            :disabled="saving"
            @click="requestClose(false)"
            >{{ isEn ? 'Cancel' : '取消' }}</Button
          >
          <Button
            size="sm"
            type="submit"
            :disabled="saving || loading || !text.trim() || text.length > 500 || !!duplicate"
            >{{ isEn ? 'Save memory' : '保存记忆' }}</Button
          >
        </div>
        <p v-if="duplicate" role="status" class="text-[13px] text-muted-foreground">
          {{
            duplicate.enabled
              ? isEn
                ? 'Already saved here'
                : '此范围内已有这条记忆'
              : isEn
                ? 'Already saved and paused'
                : '这条记忆已保存，当前已暂停'
          }}
        </p>
      </form>
      <div v-else-if="entries.length" class="flex items-center gap-3">
        <label
          class="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border px-2.5 focus-within:border-ring"
        >
          <Search class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            v-model="query"
            type="search"
            :aria-label="isEn ? 'Search memories' : '搜索记忆'"
            :placeholder="isEn ? 'Search memories' : '搜索记忆'"
            class="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
          />
        </label>
        <span class="shrink-0 text-xs text-muted-foreground tabular-nums" role="status">
          {{
            query.trim()
              ? isEn
                ? current.length + ' found'
                : '找到 ' + current.length + ' 条'
              : isEn
                ? activeCount + ' of ' + entries.length + ' active'
                : '已启用 ' + activeCount + ' / ' + entries.length
          }}
        </span>
      </div>
      <div
        v-if="failure"
        role="alert"
        class="flex items-center justify-between gap-2 text-sm text-destructive"
      >
        <span>{{ failure }}</span><Button variant="outline" size="sm" @click="load">{{
          isEn ? 'Refresh' : '重新加载'
        }}</Button>
      </div>
      <div v-if="loading" role="status" class="py-5 text-center text-muted-foreground">
        {{ isEn ? 'Loading…' : '正在读取记忆…' }}
      </div>
      <ul
        v-else-if="!editing && current.length"
        class="max-h-[34vh] divide-y divide-border overflow-y-auto overscroll-contain"
      >
        <li v-for="item in current" :key="item.id" class="flex items-start gap-2 py-3">
          <div class="min-w-0 flex-1">
            <p
              class="whitespace-pre-wrap [overflow-wrap:anywhere]"
              :class="!item.enabled ? 'text-muted-foreground' : ''"
            >
              {{ item.content }}
            </p>
            <p v-if="!item.enabled" class="mt-1 text-xs text-muted-foreground">
              {{ isEn ? 'Paused' : '已暂停' }}
            </p>
          </div>
          <template v-if="removing === item.id">
            <Button size="xs" variant="ghost" :disabled="saving" @click="removing = ''">{{
              isEn ? 'Keep' : '保留'
            }}</Button>
            <Button
              size="xs"
              variant="outline"
              class="text-destructive"
              :disabled="saving"
              @click="change(item, null)"
              >{{ isEn ? 'Confirm delete' : '确认删除' }}</Button
            >
          </template>
          <template v-else>
            <Button
              size="xs"
              variant="ghost"
              :disabled="saving"
              @click="change(item, { enabled: !item.enabled })"
              >{{ item.enabled ? (isEn ? 'Pause' : '暂停') : isEn ? 'Enable' : '启用' }}</Button
            >
            <Button
              size="icon-sm"
              variant="ghost"
              :aria-label="isEn ? 'Edit memory' : '编辑记忆'"
              :disabled="saving"
              @click="edit(item)"
              ><Pencil class="size-3.5"
            /></Button>
            <Button
              size="icon-sm"
              variant="ghost"
              :aria-label="isEn ? 'Delete memory' : '删除记忆'"
              :disabled="saving"
              @click="removing = item.id"
              ><Trash2 class="size-3.5"
            /></Button>
          </template>
        </li>
      </ul>
      <p v-else-if="!editing && !failure" class="py-6 text-center text-muted-foreground">
        {{
          query.trim()
            ? isEn
              ? 'No matching memories'
              : '没有匹配的记忆'
            : isEn
              ? 'No memories yet'
              : '还没有保存记忆'
        }}
      </p>
      <p v-if="notice" role="status" class="text-xs text-muted-foreground">{{ notice }}</p>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Plus, Pencil, Trash2, Search } from '@lucide/vue'
import type {
  AgentMemory,
  AgentMemoryList,
  AgentMemoryPatch,
  AgentOptions,
} from '@aippt/protocol/types'
import {
  memoryMode,
  type MemorySuggestion,
  type MemoryTarget,
} from '@/modules/conversations/options'
import { api, ApiError } from '@/modules/shared/api'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'

const props = defineProps<{
  target: MemoryTarget
  isEn: boolean
  busy: boolean
  suggestion?: MemorySuggestion
}>()
const emit = defineEmits<{ close: []; synced: [items: AgentMemory[]] }>()
const options = defineModel<AgentOptions>({ required: true })
const hasProject = computed(() => !!(props.target.deckId || props.target.projectId))
const projectName = ref('')
const scope = ref<AgentMemory['scope']>(props.suggestion?.scope ?? 'user')
const tabs = computed(() => [
  { id: 'user' as const, label: props.isEn ? 'Personal memory' : '个人记忆' },
  ...(hasProject.value
    ? [
        {
          id: 'project' as const,
          label:
            (props.isEn ? 'Project memory' : '项目记忆') +
            (projectName.value ? ' · ' + projectName.value : ''),
        },
      ]
    : []),
])
const modes = computed(() => [
  ...(hasProject.value ? [{ id: 'all' as const, label: props.isEn ? 'Both' : '全部' }] : []),
  { id: 'user' as const, label: props.isEn ? 'Personal' : '个人' },
  ...(hasProject.value ? [{ id: 'project' as const, label: props.isEn ? 'Project' : '项目' }] : []),
  { id: 'off' as const, label: props.isEn ? 'Off' : '关闭' },
])
const selectedMode = computed(() => memoryMode(options.value, hasProject.value))
const included = computed(() => selectedMode.value === 'all' || selectedMode.value === scope.value)
const items = ref<AgentMemory[]>([])
const entries = computed(() => items.value.filter((i) => i.scope === scope.value))
const activeCount = computed(() => entries.value.filter((item) => item.enabled).length)
const query = ref('')
// 记忆列表本来就按本人及当前项目加载，搜索在浏览器内完成，不外发检索词。
const current = computed(() => {
  const keywords = query.value.trim().toLowerCase().split(/\s+/u)
  return entries.value.filter((item) => {
    const content = item.content.toLowerCase()
    return keywords.every((word) => content.includes(word))
  })
})
const text = ref('')
const input = ref<HTMLTextAreaElement>()
const editing = ref<{ id: string; initial: string; item?: AgentMemory } | null>(null)
const duplicate = computed(
  () =>
    editing.value &&
    entries.value.find(
      (item) => item.id !== editing.value?.id && item.content === text.value.trim()
    )
)
const discard = ref<'close' | 'cancel' | null>(null)
const conflict = ref<AgentMemory | 'deleted'>()
const removing = ref('')
const saving = ref(false)
const loading = ref(false)
const failure = ref('')
const notice = ref('')
function select(next: AgentMemory['scope']) {
  if (editing.value?.item || saving.value || discard.value) return
  // 新增时切换保存目标保留原文。已有记忆的范围属于其身份，编辑时不能被切换。
  scope.value = next
  query.value = ''
  removing.value = ''
  notice.value = ''
}
function edit(item?: AgentMemory, initial = item?.content ?? '') {
  removing.value = ''
  notice.value = ''
  editing.value = { id: item?.id ?? crypto.randomUUID(), item, initial }
  text.value = initial
  void nextTick(() => input.value?.focus())
}
function clearSearch(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) {
    event.preventDefault()
    return
  }
  if (!query.value || editing.value) return
  event.preventDefault()
  event.stopPropagation()
  query.value = ''
}
function requestClose(close: boolean) {
  if (saving.value) return
  if (discard.value) return continueEditing()
  if (editing.value && text.value !== editing.value.initial) {
    discard.value = close ? 'close' : 'cancel'
    return
  }
  editing.value = null
  conflict.value = undefined
  if (close) emit('close')
}
function continueEditing() {
  discard.value = null
  void nextTick(() => input.value?.focus())
}
function abandon() {
  const close = discard.value === 'close'
  discard.value = null
  editing.value = null
  conflict.value = undefined
  if (close) emit('close')
}
function resolveConflict() {
  if (!conflict.value) return
  // 用户看过最新版本后才替换条件写入的修订号，保留编辑框内的原文继续核对。
  const item = conflict.value === 'deleted' ? undefined : conflict.value
  editing.value = { id: item?.id ?? crypto.randomUUID(), initial: item?.content ?? '', item }
  conflict.value = undefined
  void nextTick(() => input.value?.focus())
}
let revision = 0
let targetRevision = 0
async function load() {
  const request = ++revision
  failure.value = ''
  loading.value = true
  try {
    const query = new URLSearchParams({ ...props.target })
    const { data } = await api.request<AgentMemoryList>(
      '/agent/memories' + (query.size ? '?' + query : ''),
      { schema: 'AgentMemoryList' }
    )
    if (request !== revision) return
    items.value = data.items
    emit('synced', data.items)
    if (editing.value?.item) {
      const other = data.items.find((item) => item.id === editing.value?.id)
      if (other?.revision !== editing.value.item.revision) conflict.value = other ?? 'deleted'
    }
    projectName.value = data.projectName ?? ''
  } catch (e) {
    if (request === revision) failure.value = e instanceof Error ? e.message : '记忆读取失败。'
  } finally {
    if (request === revision) loading.value = false
  }
}
watch(
  [() => props.target.projectId, () => props.target.deckId],
  () => {
    targetRevision++
    items.value = []
    editing.value = null
    discard.value = null
    conflict.value = undefined
    projectName.value = ''
    saving.value = false
    select(props.suggestion?.scope ?? 'user')
    if (props.suggestion) edit(undefined, props.suggestion.content)
    void load()
  },
  { immediate: true }
)
async function save() {
  if (
    !editing.value ||
    conflict.value ||
    discard.value ||
    duplicate.value ||
    !text.value.trim() ||
    text.value.length > 500
  )
    return
  await change(editing.value.item, { content: text.value.trim() })
}
async function change(item: AgentMemory | undefined, body: AgentMemoryPatch | null) {
  if (saving.value || loading.value) return
  const request = targetRevision
  saving.value = true
  failure.value = ''
  notice.value = ''
  try {
    if (item) {
      await api.request('/agent/memories/' + item.id, {
        method: body ? 'PATCH' : 'DELETE',
        etag: '"' + item.revision + '"',
        ...(body ? { schema: 'AgentMemory', body } : {}),
      })
    } else if (editing.value && body?.content) {
      await api.request('/agent/memories', {
        method: 'POST',
        schema: 'AgentMemory',
        body: {
          id: editing.value.id,
          scope: scope.value,
          content: body.content,
          ...(scope.value === 'project' ? props.target : {}),
        },
      })
    }
    if (request !== targetRevision) return
    if (editing.value) query.value = ''
    if (!item || editing.value?.id === item.id) editing.value = null
    removing.value = ''
    notice.value = body ? (props.isEn ? 'Saved' : '已保存') : props.isEn ? 'Deleted' : '已删除'
    await load()
  } catch (e) {
    if (request !== targetRevision) return
    if (e instanceof ApiError && [404, 412].includes(e.status)) {
      removing.value = ''
      await load()
      if (request === targetRevision && !editing.value && !failure.value)
        notice.value = props.isEn
          ? 'Memories changed elsewhere. List refreshed.'
          : '其他窗口修改了记忆，列表已刷新。'
      return
    }
    failure.value = e instanceof Error ? e.message : '记忆保存失败。'
  } finally {
    if (request === targetRevision) saving.value = false
  }
}
</script>
