<template>
  <div class="flex min-w-0 flex-1 items-center gap-0.5">
    <button
      type="button"
      class="agent-control"
      :disabled="locked || files.length >= 20"
      :title="isEn ? 'Attach files' : '添加附件'"
      :aria-label="isEn ? 'Attach files' : '添加附件'"
      @click="open('attachments')"
    >
      <Paperclip class="size-[17px]" aria-hidden="true" />
    </button>
    <!-- 输入框可能位于欢迎页中央。给触发器和边距预留空间，避免菜单高度反复改变弹出方向。 -->
    <Popover
      v-model:open="toolsOpen"
      class="flex max-h-[min(600px,calc(50dvh_-_40px))] flex-col overflow-y-auto overscroll-contain w-[352px] p-2"
      @update:open="onCatalogOpened"
    >
      <template #trigger>
        <button
          type="button"
          class="agent-control"
          :disabled="locked"
          :aria-label="isEn ? 'Select tools' : '选择工具'"
          :title="isEn ? 'Select tools' : '选择工具'"
          :class="customTools && 'bg-secondary'"
        >
          <SlidersHorizontal class="size-4 shrink-0" aria-hidden="true" />
          <span>{{
            customTools && !selected.size
              ? isEn
                ? 'Chat only'
                : '纯对话'
              : isEn
                ? 'Tools'
                : '工具'
          }}</span>
          <span v-if="customTools && selected.size" class="text-xs tabular-nums">{{
            selected.size
          }}</span>
        </button>
      </template>
      <div class="flex items-center justify-between gap-2 px-2 pb-1 pt-1.5">
        <h3 class="text-sm font-semibold">{{ isEn ? 'Conversation tools' : '对话工具' }}</h3>
        <button
          type="button"
          class="cursor-pointer text-xs font-medium text-blue-700 hover:underline dark:text-blue-300"
          @click="restore"
        >
          {{ isEn ? 'Reset' : '恢复默认' }}
        </button>
      </div>
      <p v-if="catalogError" role="alert" class="p-2 text-xs leading-5 text-destructive">
        {{ catalogError }}
      </p>
      <div
        v-if="missing.length"
        class="mx-1 mb-1 rounded-lg bg-secondary p-2 text-xs leading-5"
        role="alert"
      >
        <p>
          {{ isEn ? 'Some selected tools are unavailable.' : '部分已选工具在当前空间不可用。' }}
        </p>
        <p class="max-h-16 overflow-auto text-muted-foreground [overflow-wrap:anywhere]">
          {{ missing.join(isEn ? ', ' : '、') }}
        </p>
        <Button size="xs" variant="outline" class="mt-1" @click="removeMissing">{{
          isEn ? 'Remove unavailable tools' : '移除不可用工具'
        }}</Button>
      </div>
      <p v-if="loading" role="status" class="p-3 text-xs">{{ isEn ? 'Loading…' : '正在读取…' }}</p>
      <div
        v-else
        class="min-h-12 max-h-[min(480px,60vh)] overflow-y-auto overscroll-contain [scrollbar-width:thin]"
      >
        <section
          v-for="section in toolSections"
          :key="section.title"
          :aria-label="section.title"
          class="not-first:mt-1"
        >
          <h4 class="px-2 pt-1 pb-0.5 text-xs font-medium text-muted-foreground">
            {{ section.title }}
          </h4>
          <label
            v-for="item in section.tools"
            :key="item.id"
            class="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg p-2 hover:bg-secondary"
          >
            <component
              :is="icons[item.id] ?? Wrench"
              class="size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1">
              <span class="block text-[13px] font-medium"
                >{{ item.label
                }}<span v-if="item.skill" class="ml-2 text-xs text-muted-foreground">{{
                  item.skill
                }}</span></span
              >
              <span class="block pt-0.5 text-xs leading-5 text-muted-foreground">{{
                item.description
              }}</span>
            </span>
            <input
              type="checkbox"
              class="size-4 shrink-0 cursor-pointer accent-blue-700 dark:accent-blue-400"
              :aria-label="item.label"
              :checked="selected.has(item.id)"
              :disabled="!!files.length && item.id === 'attachments'"
              @change="toggle(item.id)"
            />
          </label>
        </section>
        <button
          v-if="showSearchSettings"
          type="button"
          class="flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-lg p-2 text-left text-[13px] text-blue-700 hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring dark:text-blue-300"
          @click="settings('policies')"
        >
          <Globe class="size-4 shrink-0" aria-hidden="true" />
          {{ isEn ? 'Web search settings' : '联网搜索设置' }}
        </button>
      </div>
      <div
        class="mt-1 flex shrink-0 items-center justify-between gap-2 border-t border-border px-1 pt-2"
      >
        <Button
          size="xs"
          variant="ghost"
          :disabled="!!files.length"
          @click="options = { ...options, toolIds: [] }"
          >{{ isEn ? 'Disable all' : '关闭全部工具' }}</Button
        >
        <Button v-if="catalogError" size="xs" variant="outline" @click="reload">{{
          isEn ? 'Retry' : '重试'
        }}</Button>
        <Button v-else size="xs" variant="outline" @click="toolsOpen = false">{{
          isEn ? 'Done' : '完成'
        }}</Button>
      </div>
    </Popover>
    <button
      v-if="!inEditor && available('presentation') && (!welcome || selected.has('presentation'))"
      type="button"
      class="agent-control shrink-0"
      :aria-label="isEn ? 'Presentation tools' : 'PPT 制作工具'"
      :aria-pressed="selected.has('presentation')"
      :disabled="locked"
      :title="
        selected.has('presentation')
          ? isEn
            ? 'Turn off presentation tools'
            : '关闭 PPT 制作工具'
          : isEn
            ? 'Enable presentation tools for this chat'
            : '为这段对话启用 PPT 制作工具'
      "
      @click="toggle('presentation')"
    >
      <Presentation class="size-4" aria-hidden="true" />
      <span>PPT</span>
      <X v-if="selected.has('presentation')" class="size-3.5" aria-hidden="true" />
    </button>
    <button
      v-if="webGroup && !inEditor"
      type="button"
      class="agent-control shrink-0"
      :aria-label="isEn ? 'Web search for this message' : '本次联网搜索'"
      :aria-pressed="selected.has('web_search')"
      :disabled="locked"
      :title="webGroup.description"
      @click="toggle('web_search')"
    >
      <Globe class="size-4" aria-hidden="true" />
      <span v-if="!compact">{{
        selected.has('web_search') ? (isEn ? 'Web on' : '本次联网') : isEn ? 'Web' : '联网'
      }}</span>
      <X v-if="selected.has('web_search')" class="size-3.5" aria-hidden="true" />
    </button>
    <button
      type="button"
      class="agent-control"
      :aria-label="isEn ? 'Manage memory' : '管理记忆'"
      :title="isEn ? 'Manage memory' : '管理记忆'"
      @click="open('memory')"
    >
      <Brain v-if="!memoryOff" class="size-[17px] shrink-0" aria-hidden="true" />
      <BrainCircuit v-else class="size-[17px] shrink-0 text-muted-foreground" aria-hidden="true" />
      <span v-if="!compact">{{
        memoryOff ? (isEn ? 'Memory off' : '记忆已关') : isEn ? 'Memory' : '记忆'
      }}</span>
    </button>
    <Popover
      v-model:open="modelOpen"
      align="end"
      class="flex max-h-[min(600px,calc(50dvh_-_40px))] flex-col overflow-y-auto overscroll-contain w-72 p-2"
      @update:open="onCatalogOpened"
    >
      <template #trigger>
        <button
          type="button"
          class="agent-control ml-auto min-w-0"
          :disabled="locked"
          :aria-label="(isEn ? 'Select model, ' : '选择模型，') + modelName"
          :title="modelName"
        >
          <span class="truncate" :class="compact ? 'max-w-24' : 'max-w-56'">{{
            modelName
          }}</span><ChevronDown class="size-3.5 shrink-0" aria-hidden="true" />
        </button>
      </template>
      <h3 class="px-2 py-1.5 text-[13px] font-semibold">{{ isEn ? 'Model' : '对话模型' }}</h3>
      <p v-if="busy" class="px-2 py-1 text-xs text-muted-foreground">
        {{ isEn ? 'Switch after this reply.' : '本轮回复结束后可以切换模型。' }}
      </p>
      <p v-if="catalogError" class="p-2 text-xs text-destructive">{{ catalogError }}</p>
      <p v-if="imageMismatch" role="alert" class="px-2 py-1 text-[13px] leading-5">
        {{
          !models[0]?.imageInput
            ? canManage
              ? isEn
                ? 'No vision model is configured. Add one in model settings or remove the image.'
                : '当前对话未配置可读图的模型。请先添加可读图的模型，或移除图片。'
              : isEn
                ? 'Ask your administrator to add a vision model or remove the image.'
                : '当前对话未配置可读图的模型。请联系管理员添加，或移除图片。'
            : isEn
              ? 'Choose a model with image input or remove the image.'
              : '请选择支持读图的模型，或移除图片。'
        }}
      </p>
      <p v-else-if="unavailable" role="alert" class="px-2 py-1 text-[13px] text-muted-foreground">
        {{
          catalog.models.length
            ? isEn
              ? 'Choose another model to continue.'
              : '原模型已不可用，请重新选择。'
            : isEn
              ? 'No model is available for this workspace.'
              : '当前空间暂无可用的对话模型。'
        }}
      </p>
      <div class="min-h-10 max-h-[46vh] overflow-y-auto [scrollbar-width:thin]">
        <button
          v-for="option in models"
          :key="option.id"
          type="button"
          class="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-lg p-2 text-left text-[13px] enabled:hover:bg-secondary disabled:cursor-default disabled:text-muted-foreground"
          :disabled="busy || (hasImages && !option.imageInput)"
          :aria-pressed="(options.modelId ?? '') === option.id"
          @click="setModel(option.id)"
        >
          <span class="min-w-0 [overflow-wrap:anywhere]"
            >{{ option.name
            }}<span v-if="option.imageInput" class="ml-1.5 text-xs text-muted-foreground">{{
              isEn ? 'Vision' : '可读图'
            }}</span
            ><span v-if="option.provider" class="mt-0.5 block text-xs text-muted-foreground">{{
              option.provider
            }}</span></span
          >
          <Check
            v-if="(options.modelId ?? '') === option.id"
            class="size-4 shrink-0"
            aria-hidden="true"
          />
        </button>
      </div>
      <Button
        v-if="canRead && !loading"
        variant="ghost"
        class="mt-1 w-full"
        size="sm"
        @click="settings('defaults')"
        >{{
          canManage
            ? isEn
              ? 'Model settings'
              : '配置对话模型'
            : isEn
              ? 'View chat models'
              : '查看对话模型'
        }}</Button
      >
    </Popover>
    <MemoryDialog
      v-if="panel === 'memory'"
      v-model="options"
      :target="target"
      :is-en="isEn"
      :busy="busy"
      :suggestion="suggestion"
      @close="panel = null"
      @synced="emit('synced', $event)"
    />
    <AttachmentDialog
      ref="attachmentDialog"
      v-if="panel === 'attachments'"
      :files="files"
      :is-en="isEn"
      :workspace-id="workspaceId"
      @close="panel = null"
      @add="add"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch, type Component } from 'vue'
import type { AgentOptions, AgentMemory, AgentToolGroup } from '@aippt/protocol/types'
import {
  SlidersHorizontal,
  Paperclip,
  Brain,
  BrainCircuit,
  Calculator,
  Files,
  Clock,
  BookOpen,
  Presentation,
  Wrench,
  Check,
  ChevronDown,
  History,
  Globe,
  X,
} from '@lucide/vue'
import Popover from '@/components/ui/Popover.vue'
import Button from '@/components/ui/Button.vue'
import { toolLabel } from '@/modules/conversations/tool-labels'
import { isImageName } from '@/modules/conversations/files'
import { useSession } from '@/modules/identity/session'
import { useAiAccess } from '@/modules/settings/ai-access'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import {
  memoryMode,
  selectedTools,
  useAgentCatalog,
  type ChatFile,
  type MemoryTarget,
  type MemorySuggestion,
} from '@/modules/conversations/options'
import { useStudioStore } from '../state/studio-store'
import AttachmentDialog from './AttachmentDialog.vue'
import MemoryDialog from './MemoryDialog.vue'
const props = defineProps<{
  isEn: boolean
  busy: boolean
  locked: boolean
  compact: boolean
  welcome: boolean
  inEditor: boolean
  target: MemoryTarget
}>()
const emit = defineEmits<{ synced: [items: AgentMemory[]]; attached: [] }>()
const files = defineModel<ChatFile[]>('files', { required: true })
const options = defineModel<AgentOptions>({ required: true })
const {
  catalog,
  loading,
  error: catalogError,
  reload,
  workspaceId,
} = useAgentCatalog(props.inEditor ? 'deck' : 'chat')
const session = useSession()
const { currentWorkspace } = useWorkspaceScope()
const { canManage, canRead } = useAiAccess(
  () => (workspaceId.value ? currentWorkspace.value?.actions : session.me?.personalActions) ?? []
)
const store = useStudioStore()
const attachmentDialog = ref<InstanceType<typeof AttachmentDialog>>()
const panel = ref<'memory' | 'attachments' | null>(null)
const toolsOpen = ref(false)
const modelOpen = ref(false)
const suggestion = ref<MemorySuggestion>()
const memoryOff = computed(
  () => memoryMode(options.value, !!(props.target.projectId || props.target.deckId)) === 'off'
)
const selected = computed(() => selectedTools(options.value, catalog.value))
// 网页搜索已有独立状态，单独开启它时常规工具仍应显示默认状态。
const customTools = computed(() => {
  if (!options.value.toolIds) return false
  if (!selected.value.size || missing.value.length) return true
  return catalog.value.tools.some(
    (item) => item.id !== 'web_search' && selected.value.has(item.id) !== item.defaultEnabled
  )
})
const groups = computed(() => catalog.value.tools.map((item) => toolLabel(item, props.isEn)))
// 手动开启的扩展无需附带 Skill。编辑器预选的文稿 Skill 仍放在同一组，方便跨入口查找。
const isSpecialized = (item: AgentToolGroup) => !item.defaultEnabled || !!item.skill
const toolSections = computed(() =>
  [
    {
      title: props.isEn ? 'Specialized tasks' : '专项任务',
      tools: groups.value.filter(isSpecialized),
    },
    {
      title: props.isEn ? 'General tools' : '通用工具',
      tools: groups.value.filter((item) => !isSpecialized(item)),
    },
  ].filter((section) => section.tools.length)
)
const webGroup = computed(() => groups.value.find((item) => item.id === 'web_search'))
const showSearchSettings = computed(
  () =>
    !props.inEditor &&
    !webGroup.value &&
    !catalogError.value &&
    session.me?.platformActions.includes('runtime.read')
)
const missing = computed(() =>
  session.me && !loading.value && !catalogError.value
    ? (options.value.toolIds ?? []).filter((id) => !groups.value.some((group) => group.id === id))
    : []
)
function removeMissing() {
  // 显式保留原来启用且目前可用的工具，不能因权限变化顺带开启其他能力。
  options.value = {
    ...options.value,
    toolIds: [...selected.value].filter((id) => !missing.value.includes(id)),
  }
}
const icons: Record<string, Component> = {
  calculator: Calculator,
  work_files: Files,
  clock: Clock,
  memory: Brain,
  attachments: Paperclip,
  presentation: Presentation,
  evidence: BookOpen,
  history: History,
  web_search: Globe,
}
// 重发的附件属于原问题，不能依赖下一条草稿来决定哪些模型可用。
const requireVision = ref(false)
const hasImages = computed(
  () => requireVision.value || files.value.some((file) => isImageName(file.filename))
)
watch(modelOpen, (open) => {
  if (!open) requireVision.value = false
})
watch(
  () => props.locked,
  (locked) => {
    if (locked) toolsOpen.value = modelOpen.value = false
  }
)
const imageMismatch = computed(
  () =>
    !!session.me &&
    hasImages.value &&
    !catalog.value.models.some(
      (model) => (!options.value.modelId || model.id === options.value.modelId) && model.imageInput
    )
)
const models = computed(() => [
  {
    id: '',
    name: props.isEn ? 'Auto' : '自动选择',
    provider: '',
    imageInput: catalog.value.models.some((item) => item.imageInput),
  },
  ...catalog.value.models,
])
const unavailable = computed(
  () =>
    !!session.me &&
    !loading.value &&
    !catalogError.value &&
    (!catalog.value.models.length ||
      (!!options.value.modelId &&
        !catalog.value.models.some((m) => m.id === options.value.modelId)))
)
const modelName = computed(() =>
  unavailable.value
    ? props.isEn
      ? 'Choose model'
      : '选择模型'
    : (models.value.find((item) => item.id === (options.value.modelId ?? ''))?.name ??
      (props.isEn ? 'Select model' : '选择模型'))
)
function open(next: 'memory' | 'attachments', memory?: MemorySuggestion) {
  if (!session.me) {
    store.openLogin()
    return
  }
  suggestion.value = memory
  panel.value = next
}
function onCatalogOpened(opened: boolean) {
  if (!opened) return
  if (!session.me) {
    toolsOpen.value = false
    modelOpen.value = false
    store.openLogin()
  } else if (catalogError.value || unavailable.value) reload()
}
function settings(tab: 'defaults' | 'policies') {
  toolsOpen.value = false
  modelOpen.value = false
  store.openSettings(tab)
}
function restore() {
  const next = { ...options.value }
  delete next.toolIds
  options.value = next
}
function toggle(id: string) {
  const ids = new Set(selected.value)
  if (ids.has(id)) ids.delete(id)
  else ids.add(id)
  options.value = { ...options.value, toolIds: [...ids] }
}
function setModel(id: string) {
  const next = { ...options.value }
  if (id) next.modelId = id
  else delete next.modelId
  options.value = next
  modelOpen.value = false
}
function add(items: ChatFile[]) {
  if (options.value.toolIds && !selected.value.has('attachments')) toggle('attachments')
  files.value = [...files.value, ...items]
  emit('attached')
}
watch(
  [() => props.target.projectId, () => props.target.deckId, () => session.me?.user.id, workspaceId],
  () => {
    panel.value = null
    toolsOpen.value = false
    modelOpen.value = false
  }
)
async function attach(list: FileList | File[]) {
  if (props.locked || panel.value) return
  const files = Array.from(list)
  open('attachments')
  await nextTick()
  attachmentDialog.value?.upload(files)
}
function needsSelection(attachments = files.value) {
  if (
    session.me &&
    attachments.some((file) => isImageName(file.filename)) &&
    !models.value.find((item) => item.id === (options.value.modelId ?? ''))?.imageInput
  ) {
    requireVision.value = true
    modelOpen.value = true
    return true
  }
  if (missing.value.length) {
    toolsOpen.value = true
    return true
  }
  if (props.busy || !unavailable.value) return false
  modelOpen.value = true
  return true
}
watch(
  () => store.state.settingsOpen,
  (open, wasOpen) => {
    if (wasOpen && !open) reload()
  }
)
// 快捷入口取决于当前权限，开关取决于用户是否选择了该任务。
function available(id: string) {
  return catalog.value.tools.some((item) => item.id === id)
}
function enabled(id: string) {
  return selected.value.has(id) && available(id)
}
function enable(id: string) {
  if (props.locked || !available(id)) return false
  if (!selected.value.has(id)) toggle(id)
  return true
}
defineExpose({
  available,
  enable,
  enabled,
  add,
  memory: (memory?: MemorySuggestion) => open('memory', memory),
  attach,
  needsSelection,
})
</script>
<style scoped>
.agent-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 34px;
  min-width: 32px;
  padding: 0 8px;
  border-radius: 10px;
  color: var(--muted-foreground);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}
.agent-control:hover,
.agent-control[aria-expanded='true'] {
  background: var(--secondary);
  color: var(--foreground);
}
.agent-control:disabled {
  opacity: 0.55;
  cursor: default;
}
.agent-control[aria-pressed='true'] {
  color: var(--foreground);
  background: color-mix(in srgb, var(--primary) 14%, var(--background));
}
.agent-control:focus-visible {
  outline: 2px solid var(--ring);
}
</style>
