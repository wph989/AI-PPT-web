<template>
  <section
    class="attachment-picker space-y-3"
    :aria-label="selectedLibraries ? '创作资料' : '本次消息附件'"
  >
    <div v-show="!managingSources" class="space-y-3">
      <div class="space-y-1">
        <h3 class="text-sm font-semibold text-foreground">
          {{ selectedLibraries ? '创作资料' : '本次消息附件' }}
        </h3>
        <p class="text-xs text-muted-foreground leading-relaxed">
          {{
            selectedLibraries
              ? '整库使用当前有效资料，单独选择版本可固定原件。'
              : '选择确切的原件版本。'
          }}上传资料复用知识库的解析流程，解析完成后再附加。
        </p>
      </div>

      <ul v-if="canRead && modelValue.length" class="space-y-1.5 text-xs">
        <li
          v-for="item in modelValue"
          :key="item.assetId"
          class="flex items-center justify-between gap-2 rounded-lg border border-border bg-secondary/40 px-2.5 py-1.5"
        >
          <span class="truncate"
            >{{ item.title }} · {{ item.filename }} · 版本 {{ item.version }}</span
          >
          <Button variant="ghost" size="sm" :disabled="disabled" @click="remove(item.assetId)"
            >移除附件</Button
          >
        </li>
      </ul>

      <ul
        v-if="canRead && selectedLibraries?.length"
        aria-label="已选整库范围"
        class="space-y-1.5 text-xs"
      >
        <li
          v-for="item in selectedLibraries"
          :key="item.id"
          class="flex items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/50 px-2.5 py-1.5"
        >
          <span class="truncate">{{ item.name }} · 整个知识库</span>
          <Button
            variant="ghost"
            size="sm"
            :disabled="disabled"
            @click="
              emit(
                'update:selectedLibraries',
                selectedLibraries.filter((entry) => entry.id !== item.id)
              )
            "
          >
            移除知识库
          </Button>
        </li>
      </ul>

      <Button
        v-if="!initiallyOpen"
        variant="outline"
        size="sm"
        :disabled="disabled || !canRead || uploadLocked"
        @click="toggle"
      >
        {{ opened ? '收起附件选择' : '选择或上传附件' }}
      </Button>

      <div v-if="opened" class="space-y-3 pt-1">
        <div class="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            :disabled="busy || disabled || !canRead || uploadLocked"
            @click="loadLibraries(false)"
          >
            刷新知识库
          </Button>
          <Button
            v-if="selectedLibraries && actions.includes('knowledge.create')"
            variant="outline"
            size="sm"
            :disabled="disabled || busy || uploadLocked"
            @click="openKnowledge"
          >
            新建个人知识库
          </Button>
        </div>

        <p v-if="!busy && !error && !libraries.length" class="text-xs text-muted-foreground">
          还没有可选择的个人知识库，可新建后上传资料。
        </p>

        <div class="grid gap-1.5">
          <label :for="librarySelectId" class="text-xs font-medium text-foreground">知识库</label>
          <Select
            :id="librarySelectId"
            :model-value="libraryId || undefined"
            :options="libraryOptions"
            placeholder="请选择知识库"
            size="sm"
            class="w-full"
            :disabled="busy || disabled || uploadLocked"
            @update:model-value="updateLibrary"
          />
        </div>

        <LoadMoreButton
          v-if="libraryCursor"
          :disabled="busy || disabled || uploadLocked"
          @click="loadLibraries(true)"
        >
          加载更多知识库
        </LoadMoreButton>

        <template v-if="library">
          <Checkbox
            v-if="selectedLibraries"
            class="library-scope"
            :model-value="librarySelected"
            :disabled="libraryScopeDisabled"
            @update:model-value="toggleLibrary"
          >
            使用整个知识库：{{ library.name }}
          </Checkbox>

          <div class="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              :disabled="disabled || busy"
              @click="loadSources(false)"
            >
              刷新解析状态
            </Button>
            <Button
              v-if="canManage"
              variant="outline"
              size="sm"
              :disabled="disabled || uploadLocked"
              @click="openUpload"
            >
              上传与管理资料
            </Button>
          </div>

          <ul class="space-y-1.5 text-xs">
            <li
              v-for="item in sources"
              :key="item.id"
              class="flex items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-2"
            >
              <span class="truncate">{{ item.title }} · {{ sourceNames[item.status] }}</span>
              <Button
                variant="outline"
                size="sm"
                :disabled="
                  disabled || busy || item.status !== 'available' || item.enabled === false
                "
                :title="
                  item.status !== 'available' || item.enabled === false
                    ? '资料可用并已启用后才能选择版本'
                    : undefined
                "
                @click="loadVersions(item)"
              >
                选择原件版本
              </Button>
            </li>
          </ul>
          <LoadMoreButton
            v-if="sourceCursor"
            :disabled="disabled || busy"
            @click="loadSources(true)"
          >
            加载更多资料
          </LoadMoreButton>
          <p v-if="!sources.length && !busy" class="text-xs text-muted-foreground">
            暂无资料，可先上传并完成解析。
          </p>
        </template>

        <div
          v-if="versionSource"
          class="rounded-xl border border-border bg-secondary/35 p-3 space-y-2"
        >
          <h4 class="text-xs font-semibold text-foreground">
            {{ versionSource.title }} · 原件版本
          </h4>
          <ul class="space-y-1.5 text-xs">
            <li
              v-for="item in versions"
              :key="item.id"
              class="flex items-center justify-between gap-2"
            >
              <span class="truncate">
                版本 {{ item.version }} · {{ item.assetName }} ·
                {{ item.state === 'ready' ? '解析完成' : '尚不可附加' }}
              </span>
              <Button
                variant="outline"
                size="sm"
                :disabled="disabled || busy || !!attachReason(item)"
                :title="attachReason(item) || undefined"
                @click="select(item)"
              >
                附加此版本
              </Button>
            </li>
          </ul>
          <LoadMoreButton
            v-if="versionCursor"
            :disabled="disabled || busy"
            @click="loadVersions(versionSource, true)"
          >
            加载更多版本
          </LoadMoreButton>
        </div>

        <p v-if="error" class="text-xs text-destructive" role="alert">{{ error }}</p>
        <p v-if="busy" role="status" class="text-xs text-muted-foreground">正在读取附件…</p>
      </div>
    </div>
    <SourceDocuments
      v-if="uploadOpen && library && !disabled"
      :key="library.id"
      :knowledge="library"
      :actions="actions"
      :can-manage="canManage"
      @close="closeUpload"
      @changed="loadSources(false)"
      @locked="uploadLocked = $event"
    />
    <KnowledgeEditor
      v-if="knowledgeOpen"
      :knowledge-id="null"
      :workspace-id="null"
      :actions="actions"
      @close="closeKnowledge"
      @changed="knowledgeChanged = true"
    />
  </section>
</template>
<script setup lang="ts">
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Select from '@/components/ui/Select.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'

import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onMounted,
  nextTick,
  onActivated,
  onDeactivated,
  ref,
  useId,
  watch,
} from 'vue'
import type {
  KnowledgeBase,
  KnowledgeList,
  SourceDocument,
  SourceList,
  SourceVersion,
  SourceVersionList,
} from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import { useSession } from '../identity/session'
import type { ConversationAttachment } from './conversation-attachments'

const SourceDocuments = defineAsyncComponent(() => import('../knowledge/SourceDocuments.vue'))
const KnowledgeEditor = defineAsyncComponent(() => import('../knowledge/KnowledgeEditor.vue'))
const props = defineProps<{
  modelValue: ConversationAttachment[]
  disabled: boolean
  selectedLibraries?: { id: string; name: string }[]
  initiallyOpen?: boolean
}>()
const emit = defineEmits<{
  'update:modelValue': [ConversationAttachment[]]
  'update:selectedLibraries': [{ id: string; name: string }[]]
  locked: [boolean]
  managementOpen: [boolean]
}>()
const session = useSession(),
  ownerId = session.me?.user.id
const librarySelectId = useId()
const actions = computed(() => session.me?.personalActions ?? [])
const canRead = computed(
  () =>
    session.me?.user.id === ownerId &&
    ['knowledge.read', 'source.read', 'asset.read'].every((action) =>
      actions.value.includes(action)
    )
)
const canManage = computed(() =>
  ['source.manage', 'asset.create', 'asset.owner'].every((action) => actions.value.includes(action))
)
const opened = ref(false),
  uploadOpen = ref(false)
const knowledgeOpen = ref(false)
const uploadLocked = ref(false)
const managingSources = computed(() => !!props.selectedLibraries && uploadOpen.value)
watch(managingSources, (opened) => emit('managementOpen', opened))
// 父模态与切库入口遵循上传区的锁定状态，避免关闭外层绕过未知请求保护。
watch(
  () => uploadLocked.value || knowledgeOpen.value,
  (locked) => emit('locked', locked)
)
let knowledgeTrigger: HTMLElement | null = null
let uploadTrigger: HTMLElement | null = null
let knowledgeChanged = false
function openKnowledge(event: Event) {
  if (
    props.disabled ||
    uploadLocked.value ||
    !canRead.value ||
    !actions.value.includes('knowledge.create')
  )
    return
  knowledgeTrigger = event.currentTarget as HTMLElement
  knowledgeOpen.value = true
}
async function closeKnowledge() {
  knowledgeOpen.value = false
  // 创建后列表读取会暂时禁用触发按钮，等待刷新结束再恢复焦点。
  if (knowledgeChanged) {
    knowledgeChanged = false
    await loadLibraries(false)
  }
  await nextTick()
  knowledgeTrigger?.focus()
}
const libraryId = ref('')
const library = computed(() => libraries.value.find((item) => item.id === libraryId.value))
const libraryOptions = computed(() =>
  libraries.value.map((item) => ({ label: item.name, value: item.id }))
)
const librarySelected = computed(
  () => !!library.value && !!props.selectedLibraries?.some((item) => item.id === library.value!.id)
)
const libraryScopeDisabled = computed(
  () =>
    props.disabled ||
    busy.value ||
    ((props.selectedLibraries?.length ?? 0) >= 100 && !librarySelected.value)
)
const sourceNames: Record<SourceDocument['status'], string> = {
  processing: '解析中',
  available: '可用',
  failed: '解析失败',
  disabled: '已停用',
  deleting: '删除中',
}
let active = true
const readable = () => active && canRead.value
const page = (cursor: string | null) => {
  const query = new URLSearchParams({ limit: '50' })
  if (cursor) query.set('cursor', cursor)
  return query
}
const {
  items: libraries,
  nextCursor: libraryCursor,
  busy: librariesBusy,
  error: librariesError,
  reload: reloadLibraries,
  more: moreLibraries,
  clear: clearLibraries,
} = useAppendList<KnowledgeBase>({
  canRead: readable,
  read: async (cursor) => {
    const { data } = await api.request<KnowledgeList>(`/knowledge-bases?${page(cursor)}`, {
      schema: 'KnowledgeList',
    })
    // 消息没有团队上下文时只附加本人私有资料，避免把其他团队身份带入个人任务。
    return {
      ...data,
      items: data.items.filter(
        (item) => item.visibility === 'private' && item.workspaceId === null
      ),
    }
  },
  key: (item) => item.id,
  failureText: '附件读取失败。',
})
const {
  items: sources,
  nextCursor: sourceCursor,
  busy: sourcesBusy,
  error: sourcesError,
  reload: reloadSources,
  more: moreSources,
  clear: clearSources,
} = useAppendList<SourceDocument>({
  canRead: () => readable() && !!library.value,
  read: async (cursor) =>
    (
      await api.request<SourceList>(
        `/knowledge-bases/${library.value!.id}/documents?${page(cursor)}`,
        {
          schema: 'SourceList',
        }
      )
    ).data,
  key: (item) => item.id,
  failureText: '附件读取失败。',
})
const versionSource = ref<SourceDocument | null>(null)
const {
  items: versions,
  nextCursor: versionCursor,
  busy: versionsBusy,
  error: versionsError,
  reload: reloadVersions,
  more: moreVersions,
  clear: clearVersions,
} = useAppendList<SourceVersion>({
  canRead: () => readable() && !!versionSource.value,
  read: async (cursor) =>
    (
      await api.request<SourceVersionList>(
        `/source-documents/${versionSource.value!.id}/versions?${page(cursor)}`,
        { schema: 'SourceVersionList' }
      )
    ).data,
  key: (item) => item.id,
  failureText: '附件读取失败。',
})
// 三份列表逐级依附：任何一份在读时整块暂停操作，免得读到一半又切换了上一级。
const busy = computed(() => librariesBusy.value || sourcesBusy.value || versionsBusy.value)
const error = computed(() => librariesError.value || sourcesError.value || versionsError.value)
function openUpload(event: Event) {
  if (props.disabled || uploadLocked.value || !canManage.value) return
  uploadTrigger = event.currentTarget as HTMLElement
  uploadOpen.value = !uploadOpen.value
}
async function closeUpload() {
  if (uploadLocked.value) return
  uploadOpen.value = false
  await loadSources(false)
  await nextTick()
  uploadTrigger?.focus()
}
async function toggle() {
  if (props.disabled || uploadLocked.value || !canRead.value) return
  opened.value = !opened.value
  if (opened.value && !libraries.value.length) await loadLibraries(false)
}
async function loadLibraries(append = false) {
  if (!canRead.value || busy.value || uploadLocked.value) return
  await (append ? moreLibraries() : reloadLibraries())
}
function closeVersions() {
  versionSource.value = null
  clearVersions()
}
function updateLibrary(value: string | number) {
  libraryId.value = String(value ?? '')
  changeLibrary()
}
function changeLibrary() {
  if (uploadLocked.value) return
  closeVersions()
  clearSources()
  uploadOpen.value = false
  void reloadSources()
}
async function loadSources(append = false) {
  if (!library.value || !canRead.value || busy.value) return
  if (append) return moreSources()
  closeVersions()
  await reloadSources()
}
async function loadVersions(source: SourceDocument, append = false) {
  if (!canRead.value || busy.value) return
  if (append && versionSource.value?.id === source.id) return moreVersions()
  clearVersions()
  versionSource.value = source
  await reloadVersions()
}
/** 这个版本现在不能附加的原因；可以附加时为空。 */
function attachReason(version: SourceVersion) {
  if (props.modelValue.some((entry) => entry.assetId === version.assetId)) return '已附加此版本'
  if (version.state !== 'ready') return '原件尚未解析完成'
  // 整库范围里给已附加的资料换版本不占新名额。
  const replacing =
    !!props.selectedLibraries &&
    props.modelValue.some((entry) => entry.sourceId === version.sourceId)
  return props.modelValue.length >= 20 && !replacing ? '每条消息最多附加 20 个原件版本' : ''
}
function select(version: SourceVersion) {
  if (
    props.disabled ||
    !canRead.value ||
    !versionSource.value ||
    version.sourceId !== versionSource.value.id ||
    attachReason(version)
  )
    return
  emit('update:modelValue', [
    // 首页来源策略对同一资料只允许一个显式版本；重新选择版本时替换旧版本，不叠加冲突范围。
    ...props.modelValue.filter(
      (item) => !props.selectedLibraries || item.sourceId !== version.sourceId
    ),
    {
      assetId: version.assetId,
      sourceVersionId: version.id,
      sourceId: version.sourceId,
      title: versionSource.value.title,
      filename: version.assetName,
      version: version.version,
    },
  ])
}
function remove(assetId: string) {
  if (!props.disabled)
    emit(
      'update:modelValue',
      props.modelValue.filter((item) => item.assetId !== assetId)
    )
}
function toggleLibrary(checked: unknown) {
  if (props.disabled || !canRead.value || !library.value || !props.selectedLibraries) return
  const selected = props.selectedLibraries.filter((item) => item.id !== library.value!.id)
  if (checked === true && selected.length < 100)
    selected.push({ id: library.value.id, name: library.value.name })
  emit('update:selectedLibraries', selected)
}
onActivated(() => {
  active = true
})
onMounted(() => {
  if (props.initiallyOpen) {
    opened.value = true
    void loadLibraries(false)
  }
})
// 缓存停用期间不再发起读取；已读内容留着，回来时接着用。
onDeactivated(() => {
  active = false
})
onBeforeUnmount(() => {
  active = false
})
watch(canRead, (allowed) => {
  if (allowed) return
  opened.value = false
  uploadOpen.value = false
  closeVersions()
  clearSources()
  clearLibraries()
})
</script>
<style scoped>
.attachment-picker {
  margin-block: 16px;
  padding: 16px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
}
.attachment-picker h3 {
  margin-top: 0;
}
.attachment-picker li {
  margin-block: 10px;
  overflow-wrap: anywhere;
}
.attachment-picker :deep(.el-button) {
  margin: 4px;
}
.attachment-picker label[for] {
  display: block;
  margin: 16px 0 8px;
}
.library-scope {
  display: flex;
  align-items: center;
  margin: 16px 0;
}
</style>
