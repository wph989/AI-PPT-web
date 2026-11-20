<template>
  <section class="attachment-picker" :aria-label="selectedLibraries ? '创作资料' : '本次消息附件'">
    <div v-show="!managingSources">
      <h3>{{ selectedLibraries ? '创作资料' : '本次消息附件' }}</h3>
      <p class="muted">
        {{
          selectedLibraries
            ? '整库使用当前有效资料，单独选择版本可固定原件。'
            : '选择确切的原件版本。'
        }}上传资料复用知识库的解析流程，解析完成后再附加。
      </p>
      <ul v-if="canRead && modelValue.length">
        <li v-for="item in modelValue" :key="item.assetId">
          {{ item.title }} · {{ item.filename }} · 版本 {{ item.version }}
          <ElButton native-type="button" :disabled="disabled" @click="remove(item.assetId)"
            >移除附件</ElButton
          >
        </li>
      </ul>
      <ul v-if="canRead && selectedLibraries?.length" aria-label="已选整库范围">
        <li v-for="item in selectedLibraries" :key="item.id">
          {{ item.name }} · 整个知识库
          <ElButton
            native-type="button"
            :disabled="disabled"
            @click="
              emit(
                'update:selectedLibraries',
                selectedLibraries.filter((entry) => entry.id !== item.id)
              )
            "
          >
            移除知识库
          </ElButton>
        </li>
      </ul>
      <ElButton
        v-if="!initiallyOpen"
        native-type="button"
        :disabled="disabled || !canRead || uploadLocked"
        @click="toggle"
      >
        {{ opened ? '收起附件选择' : '选择或上传附件' }}
      </ElButton>
      <div v-if="opened">
        <ElButton
          native-type="button"
          :disabled="busy || disabled || !canRead || uploadLocked"
          @click="loadLibraries(false)"
        >
          刷新知识库
        </ElButton>
        <ElButton
          v-if="selectedLibraries && actions.includes('knowledge.create')"
          native-type="button"
          :disabled="disabled || busy || uploadLocked"
          @click="openKnowledge"
        >
          新建个人知识库
        </ElButton>
        <p v-if="!busy && !error && !libraries.length" class="muted">
          还没有可选择的个人知识库，可新建后上传资料。
        </p>
        <label :for="librarySelectId">知识库</label>
        <select
          :id="librarySelectId"
          v-model="libraryId"
          :disabled="busy || disabled || uploadLocked"
          @change="changeLibrary"
        >
          <option value="">请选择知识库</option>
          <option v-for="item in libraries" :key="item.id" :value="item.id">{{ item.name }}</option>
        </select>
        <LoadMoreButton
          v-if="libraryCursor"
          native-type="button"
          :disabled="busy || disabled || uploadLocked"
          @click="loadLibraries(true)"
        >
          加载更多知识库
        </LoadMoreButton>
        <template v-if="library">
          <label v-if="selectedLibraries" class="library-scope">
            <input
              type="checkbox"
              :checked="selectedLibraries.some((item) => item.id === library!.id)"
              :disabled="
                disabled ||
                busy ||
                (selectedLibraries.length >= 100 &&
                  !selectedLibraries.some((item) => item.id === library!.id))
              "
              @change="selectLibrary"
            />使用整个知识库：{{ library.name }}
          </label>
          <ElButton native-type="button" :disabled="disabled || busy" @click="loadSources(false)">
            刷新解析状态
          </ElButton>
          <ElButton
            v-if="canManage"
            native-type="button"
            :disabled="disabled || uploadLocked"
            @click="openUpload"
          >
            上传与管理资料
          </ElButton>
          <ul>
            <li v-for="item in sources" :key="item.id">
              {{ item.title }} · {{ sourceNames[item.status] }}
              <ElButton
                native-type="button"
                :disabled="
                  disabled || busy || item.status !== 'available' || item.enabled === false
                "
                @click="loadVersions(item)"
              >
                选择原件版本
              </ElButton>
            </li>
          </ul>
          <LoadMoreButton
            v-if="sourceCursor"
            native-type="button"
            :disabled="disabled || busy"
            @click="loadSources(true)"
          >
            加载更多资料
          </LoadMoreButton>
          <p v-if="!sources.length && !busy" class="muted">暂无资料，可先上传并完成解析。</p>
        </template>
        <div v-if="versionSource">
          <h4>{{ versionSource.title }} · 原件版本</h4>
          <ul>
            <li v-for="item in versions" :key="item.id">
              版本 {{ item.version }} · {{ item.assetName }} ·
              {{ item.state === 'ready' ? '解析完成' : '尚不可附加' }}
              <ElButton
                native-type="button"
                :disabled="
                  disabled ||
                  busy ||
                  item.state !== 'ready' ||
                  (modelValue.length >= 20 &&
                    !(
                      selectedLibraries &&
                      modelValue.some((entry) => entry.sourceId === item.sourceId)
                    )) ||
                  modelValue.some((entry) => entry.assetId === item.assetId)
                "
                @click="select(item)"
              >
                附加此版本
              </ElButton>
            </li>
          </ul>
          <LoadMoreButton
            v-if="versionCursor"
            native-type="button"
            :disabled="disabled || busy"
            @click="loadVersions(versionSource, true)"
          >
            加载更多版本
          </LoadMoreButton>
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <p v-if="busy" role="status">正在读取附件…</p>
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
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { ElButton } from 'element-plus'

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
  busy = ref(false),
  error = ref(''),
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
const libraries = ref<KnowledgeBase[]>([]),
  libraryCursor = ref<string | null>(null),
  libraryId = ref('')
const sources = ref<SourceDocument[]>([]),
  sourceCursor = ref<string | null>(null)
const versionSource = ref<SourceDocument | null>(null),
  versions = ref<SourceVersion[]>([]),
  versionCursor = ref<string | null>(null)
const library = computed(() => libraries.value.find((item) => item.id === libraryId.value))
const sourceNames: Record<SourceDocument['status'], string> = {
  processing: '解析中',
  available: '可用',
  failed: '解析失败',
  disabled: '已停用',
  deleting: '删除中',
}
let epoch = 0,
  active = true
const valid = (value: number) => active && value === epoch && canRead.value
function fail(value: unknown) {
  error.value = value instanceof Error ? value.message : '附件读取失败。'
}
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
  const current = ++epoch
  busy.value = true
  error.value = ''
  try {
    const query = new URLSearchParams({ limit: '50' })
    if (append && libraryCursor.value) query.set('cursor', libraryCursor.value)
    const { data } = await api.request<KnowledgeList>(`/knowledge-bases?${query}`, {
      schema: 'KnowledgeList',
    })
    if (!valid(current)) return
    // 消息没有团队上下文时只附加本人私有资料，避免把其他团队身份带入个人任务。
    const items = data.items.filter(
      (item) => item.visibility === 'private' && item.workspaceId === null
    )
    libraries.value = append ? [...libraries.value, ...items] : items
    libraryCursor.value = data.nextCursor
  } catch (value) {
    if (valid(current)) fail(value)
  } finally {
    if (valid(current)) busy.value = false
  }
}
function changeLibrary() {
  if (uploadLocked.value) return
  ++epoch
  busy.value = false
  sources.value = []
  sourceCursor.value = null
  versionSource.value = null
  versions.value = []
  uploadOpen.value = false
  void loadSources(false)
}
async function loadSources(append = false) {
  if (!library.value || !canRead.value || busy.value) return
  if (!append) {
    versionSource.value = null
    versions.value = []
    versionCursor.value = null
  }
  const current = ++epoch,
    id = library.value.id
  busy.value = true
  error.value = ''
  try {
    const query = new URLSearchParams({ limit: '50' })
    if (append && sourceCursor.value) query.set('cursor', sourceCursor.value)
    const { data } = await api.request<SourceList>(`/knowledge-bases/${id}/documents?${query}`, {
      schema: 'SourceList',
    })
    if (!valid(current)) return
    sources.value = append ? [...sources.value, ...data.items] : data.items
    sourceCursor.value = data.nextCursor
  } catch (value) {
    if (valid(current)) fail(value)
  } finally {
    if (valid(current)) busy.value = false
  }
}
async function loadVersions(source: SourceDocument, append = false) {
  if (!canRead.value || busy.value) return
  const current = ++epoch
  versionSource.value = source
  if (!append) versions.value = []
  busy.value = true
  error.value = ''
  try {
    const query = new URLSearchParams({ limit: '50' })
    if (append && versionCursor.value) query.set('cursor', versionCursor.value)
    const { data } = await api.request<SourceVersionList>(
      `/source-documents/${source.id}/versions?${query}`,
      { schema: 'SourceVersionList' }
    )
    if (!valid(current)) return
    versions.value = append ? [...versions.value, ...data.items] : data.items
    versionCursor.value = data.nextCursor
  } catch (value) {
    if (valid(current)) fail(value)
  } finally {
    if (valid(current)) busy.value = false
  }
}
function select(version: SourceVersion) {
  if (
    props.disabled ||
    !canRead.value ||
    !versionSource.value ||
    version.state !== 'ready' ||
    version.sourceId !== versionSource.value.id ||
    (props.modelValue.length >= 20 &&
      !(
        props.selectedLibraries &&
        props.modelValue.some((item) => item.sourceId === version.sourceId)
      )) ||
    props.modelValue.some((item) => item.assetId === version.assetId)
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
function selectLibrary(event: Event) {
  if (props.disabled || !canRead.value || !library.value || !props.selectedLibraries) return
  const selected = props.selectedLibraries.filter((item) => item.id !== library.value!.id)
  if ((event.target as HTMLInputElement).checked && selected.length < 100)
    selected.push({ id: library.value.id, name: library.value.name })
  emit('update:selectedLibraries', selected)
}
function deactivate() {
  active = false
  ++epoch
  busy.value = false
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
onDeactivated(deactivate)
onBeforeUnmount(deactivate)
watch(canRead, (allowed) => {
  if (allowed) return
  ++epoch
  busy.value = false
  opened.value = false
  uploadOpen.value = false
  libraries.value = []
  sources.value = []
  versions.value = []
  versionSource.value = null
})
</script>
<style scoped>
.attachment-picker {
  margin-block: 16px;
  padding: 16px;
  border: 1px solid #dce4ef;
  border-radius: 8px;
}
.attachment-picker h3 {
  margin-top: 0;
}
.attachment-picker li {
  margin-block: 10px;
  overflow-wrap: anywhere;
}
.attachment-picker button {
  margin: 4px;
}
.attachment-picker select {
  width: 100%;
}
.attachment-picker label[for] {
  display: block;
  margin: 16px 0 8px;
}
.library-scope {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 16px 0;
}
.library-scope input {
  width: auto;
}
</style>
