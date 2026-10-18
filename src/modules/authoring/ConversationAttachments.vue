<template>
  <section class="attachment-picker" aria-label="本次消息附件">
    <h3>本次消息附件</h3>
    <p class="muted">选择确切的原件版本。上传资料复用知识库的解析流程，解析完成后再附加。</p>
    <ul v-if="modelValue.length">
      <li v-for="item in modelValue" :key="item.assetId">
        {{ item.title }} · {{ item.filename }} · 版本 {{ item.version }}
        <button type="button" :disabled="disabled" @click="remove(item.assetId)">移除附件</button>
      </li>
    </ul>
    <button type="button" :disabled="disabled || !canRead" @click="toggle">
      {{ opened ? '收起附件选择' : '选择或上传附件' }}
    </button>
    <div v-if="opened">
      <label :for="librarySelectId">知识库</label>
      <select
        :id="librarySelectId"
        v-model="libraryId"
        :disabled="busy || disabled"
        @change="changeLibrary"
      >
        <option value="">请选择知识库</option>
        <option v-for="item in libraries" :key="item.id" :value="item.id">{{ item.name }}</option>
      </select>
      <button v-if="libraryCursor" type="button" :disabled="busy" @click="loadLibraries(true)">
        加载更多知识库
      </button>
      <template v-if="library">
        <button type="button" :disabled="disabled || busy" @click="loadSources(false)">
          刷新解析状态
        </button>
        <button
          v-if="canManage"
          type="button"
          :disabled="disabled"
          @click="uploadOpen = !uploadOpen"
        >
          上传与管理资料
        </button>
        <ul>
          <li v-for="item in sources" :key="item.id">
            {{ item.title }} · {{ sourceNames[item.status] }}
            <button
              type="button"
              :disabled="disabled || busy || item.status !== 'available' || item.enabled === false"
              @click="loadVersions(item)"
            >
              选择原件版本
            </button>
          </li>
        </ul>
        <button
          v-if="sourceCursor"
          type="button"
          :disabled="disabled || busy"
          @click="loadSources(true)"
        >
          加载更多资料
        </button>
        <p v-if="!sources.length && !busy" class="muted">暂无资料，可先上传并完成解析。</p>
      </template>
      <div v-if="versionSource">
        <h4>{{ versionSource.title }} · 原件版本</h4>
        <ul>
          <li v-for="item in versions" :key="item.id">
            版本 {{ item.version }} · {{ item.assetName }} ·
            {{ item.state === 'ready' ? '解析完成' : '尚不可附加' }}
            <button
              type="button"
              :disabled="
                disabled ||
                busy ||
                item.state !== 'ready' ||
                modelValue.length >= 20 ||
                modelValue.some((entry) => entry.assetId === item.assetId)
              "
              @click="select(item)"
            >
              附加此版本
            </button>
          </li>
        </ul>
        <button
          v-if="versionCursor"
          type="button"
          :disabled="disabled || busy"
          @click="loadVersions(versionSource, true)"
        >
          加载更多版本
        </button>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="busy" role="status">正在读取附件…</p>
      <SourceDocuments
        v-if="uploadOpen && library && !disabled"
        :key="library.id"
        :knowledge="library"
        :actions="actions"
        :can-manage="canManage"
        @close="closeUpload"
        @changed="loadSources(false)"
      />
    </div>
  </section>
</template>
<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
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
const props = defineProps<{ modelValue: ConversationAttachment[]; disabled: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [ConversationAttachment[]] }>()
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
function closeUpload() {
  uploadOpen.value = false
  void loadSources(false)
}
async function toggle() {
  opened.value = !opened.value
  if (opened.value && !libraries.value.length) await loadLibraries(false)
}
async function loadLibraries(append = false) {
  if (!canRead.value || busy.value) return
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
    props.modelValue.length >= 20 ||
    props.modelValue.some((item) => item.assetId === version.assetId)
  )
    return
  emit('update:modelValue', [
    ...props.modelValue,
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
function deactivate() {
  active = false
  ++epoch
  busy.value = false
}
onActivated(() => {
  active = true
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
</style>
