<template>
  <section class="min-w-0 space-y-5" aria-labelledby="sources-title" @keydown.esc.stop="close">
    <div class="space-y-4">
      <header class="source-workspace-heading flex flex-wrap items-start justify-between gap-4">
        <div class="min-w-0 flex-1 break-words">
          <component
            :is="standalone ? 'h1' : 'h2'"
            id="sources-title"
            ref="heading"
            tabindex="-1"
            class="text-xl font-semibold tracking-tight text-foreground focus:outline-none"
          >
            {{ knowledge.name }} · 资料
          </component>
          <p class="mt-1 text-sm text-muted-foreground">
            {{ knowledge.description || '原件与解析版本独立保留，新版失败继续使用旧有效版。' }}
          </p>
        </div>
        <div class="flex shrink-0 flex-wrap items-center gap-2">
          <slot name="settings" />
          <Button
            variant="outline"
            size="sm"
            :disabled="!!lockCause"
            :title="lockCause ? `暂时不能返回知识库：${lockCause.text}。` : undefined"
            @click="close"
          >
            返回知识库
          </Button>
        </div>
      </header>
      <nav aria-label="知识库工作区">
        <Tabs v-model="activeTab" :items="workspaceTabItems" aria-label="知识库工作区" />
      </nav>
    </div>
    <Card class="source-workspace-content min-w-0 space-y-5 p-6">
      <Alert v-if="lockCause?.tab && lockCause.tab !== activeTab" tone="warning" role="status">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <span>{{ lockCause.text }}，处理之前不能返回知识库，也不能操作文档列表。</span>
          <Button variant="outline" size="sm" @click="activeTab = lockCause?.tab || activeTab">
            前往“{{ lockCause.label }}”页签处理
          </Button>
        </div>
      </Alert>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <section v-if="activeTab === 'overview'" class="space-y-4" aria-label="当前知识库总览">
        <h2 class="text-base font-semibold text-foreground">库总览</h2>
        <p class="text-sm text-foreground">{{ knowledge.description || '暂无知识库说明。' }}</p>
        <dl class="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div class="rounded-xl border border-border bg-secondary p-4">
            <dt class="text-xs text-muted-foreground">文档</dt>
            <dd class="mt-2 text-xl font-semibold text-foreground">
              {{ knowledge.documentCount }} 份
            </dd>
          </div>
          <div class="rounded-xl border border-border bg-secondary p-4">
            <dt class="text-xs text-muted-foreground">已启用文档</dt>
            <dd class="mt-2 text-xl font-semibold text-foreground">
              {{ knowledge.enabledDocumentCount ?? '待统计' }}
            </dd>
          </div>
          <div class="rounded-xl border border-border bg-secondary p-4">
            <dt class="text-xs text-muted-foreground">共享范围</dt>
            <dd class="mt-2 text-xl font-semibold text-foreground">
              {{ knowledge.visibility === 'private' ? '个人' : '团队共享' }}
            </dd>
          </div>
        </dl>
        <p class="text-xs text-muted-foreground">
          原件与解析版本独立保留，新版处理失败时继续使用旧有效版本。
        </p>
      </section>
      <div v-show="activeTab === 'documents'" class="space-y-3">
        <header class="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 class="text-base font-semibold text-foreground">文档</h2>
            <p class="mt-1 text-sm text-muted-foreground">管理文档，查看处理状态与引用版本。</p>
          </div>
          <Button
            aria-haspopup="dialog"
            size="sm"
            :disabled="!!addBlock"
            :title="addBlock || undefined"
            @click="openUpload($event)"
          >
            ＋ 添加文档
          </Button>
        </header>
        <Alert v-if="canRead && uploadRestriction" tone="info" role="status">
          {{ uploadRestriction }}
        </Alert>
        <Alert v-if="upload.recoveryError" tone="warning" role="alert">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <span>{{ upload.recoveryError }}</span>
            <Button
              variant="outline"
              size="sm"
              :disabled="upload.recovering"
              @click="upload.recover()"
            >
              重新读取上传记录
            </Button>
          </div>
        </Alert>
      </div>
      <!-- 上传窗口关着时，它的结果和待核对的请求留在页面上，任何页签都能看到并处理。 -->
      <template v-if="!upload.open">
        <Alert v-if="upload.error" tone="error">{{ upload.error }}</Alert>
        <p v-if="upload.notice" class="text-sm text-muted-foreground" role="status">
          {{ upload.notice }}
        </p>
        <SourceUploadUnknown
          v-if="upload.unknown"
          :upload="upload"
          :restriction="uploadRestriction"
        />
      </template>
      <SourceDocumentList
        v-show="activeTab === 'documents'"
        ref="documents"
        :knowledge="knowledge"
        :actions="actions"
        :can-read="canRead"
        :read-denied="readDenied"
        :can-manage-sources="canBatchManage"
        :can-upload="canManage"
        :replace-block="replaceBlock"
        :lock-reason="outsideLock"
        @locked="listLock = $event"
        @changed="emit('changed')"
        @loaded="loaded"
        @failed="failed"
        @replace="replace"
        @versions="showVersions"
        @renamed="renamed"
      />
      <SourceVersions
        v-if="versionSource"
        v-show="activeTab === 'details'"
        :key="versionSource.id"
        :source="versionSource"
        :workspace-id="knowledge.workspaceId"
        :can-read="canRead"
        :can-download="canDownload"
        :can-manage="canBatchManage"
        @close="closeVersions"
        @changed="
          () => {
            void documents?.reload()
            emit('changed')
          }
        "
        @failed="versionsFailed"
      />
      <EmptyState
        v-else-if="activeTab === 'details'"
        title="请从文档列表选择“查看版本”，查看原件、处理结果及解析片段。"
      >
        <template #actions>
          <Button variant="outline" @click="activeTab = 'documents'">选择文档</Button>
        </template>
      </EmptyState>
      <div v-show="activeTab === 'search'">
        <KnowledgeSearchTrial
          v-if="!readDenied"
          :knowledge="knowledge"
          :actions="actions"
          :shown="activeTab === 'search'"
          @locked="searchLocked = $event"
        />
      </div>
      <div v-show="activeTab === 'indexes'">
        <KnowledgeIndexes
          v-if="!readDenied"
          :knowledge="knowledge"
          :can-manage="canManageIndex"
          :shown="activeTab === 'indexes'"
          @locked="indexLocked = $event"
        />
      </div>
      <section v-if="activeTab === 'policy'" class="space-y-3" aria-label="权限与数据策略">
        <h3 class="text-base font-semibold text-foreground">权限与数据策略</h3>
        <p class="text-sm text-foreground">
          {{
            knowledge.visibility === 'private'
              ? '个人知识库，仅当前账号可访问。'
              : '团队共享知识库，按当前团队授权访问。'
          }}
        </p>
        <p class="text-sm text-foreground">
          资料管理：{{ canBatchManage ? '可管理' : '只读或未授权' }}；原件下载：{{
            canDownload ? '已授权' : '未授权'
          }}。
        </p>
        <p class="text-xs text-muted-foreground">
          资料停用后不参与新检索；历史文稿保留固定引用版本。删除先确认引用影响，原件在后台清理。
        </p>
        <div>
          <slot name="settings" />
        </div>
      </section>
      <SourceUploadDialog
        v-if="upload.open"
        :upload="upload"
        :trigger="uploadTrigger"
        :restriction="uploadRestriction"
        :can-read-task="actions.includes('task.read')"
      />
    </Card>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { KnowledgeBase, SourceDocument } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Tabs from '@/components/ui/Tabs.vue'
import { isAccessDenied } from '../shared/api'
import { managesResource } from '../shared/team-admin'
import { useSession } from '../identity/session'
import KnowledgeIndexes from './KnowledgeIndexes.vue'
import KnowledgeSearchTrial from './KnowledgeSearchTrial.vue'
import SourceDocumentList from './SourceDocumentList.vue'
import SourceUploadDialog from './SourceUploadDialog.vue'
import SourceUploadUnknown from './SourceUploadUnknown.vue'
import SourceVersions from './SourceVersions.vue'
import { useSourceUpload } from './use-source-upload'

// 一个知识库的资料工作区：决定权限、当前页签和整体占用状态，各页签的内容交给子组件。
// 同一工作区既用于独立目录，也嵌入会话附件，标题按所在层级呈现。
const props = defineProps<{
  knowledge: KnowledgeBase
  actions: string[]
  canManage: boolean
  standalone?: boolean
}>()
const emit = defineEmits<{ close: []; changed: []; locked: [boolean] }>()
const workspaceTabs = [
  { key: 'overview', label: '库总览' },
  { key: 'documents', label: '文档' },
  { key: 'details', label: '文档详情' },
  { key: 'indexes', label: '索引与模型' },
  { key: 'search', label: '检索测试' },
  { key: 'policy', label: '权限与数据策略' },
]
const workspaceTabItems = workspaceTabs.map((tab) => ({ value: tab.key, label: tab.label }))
const session = useSession()
const ownerId = session.me?.user.id ?? ''
const activeTab = ref('documents'),
  heading = ref<HTMLElement>(),
  documents = ref<InstanceType<typeof SourceDocumentList>>(),
  versionSource = ref<SourceDocument | null>(null),
  // 读取被拒之后，到下一次读取成功之前：依赖读取资格的检索和索引面板保持卸载。
  readDenied = ref(false),
  error = ref(''),
  listLock = ref(''),
  searchLocked = ref(false),
  indexLocked = ref(false)
const uploadTrigger = shallowRef<HTMLElement | null>(null)
let versionTrigger: HTMLElement | null = null
const canRead = computed(
    () => session.me?.user.id === ownerId && props.actions.includes('source.read')
  ),
  // 添加和替换原件除了资料管理，还需要资产的上传、归属和读取权限。
  canManage = computed(
    () =>
      canRead.value &&
      props.canManage &&
      ['source.manage', 'asset.create', 'asset.owner', 'asset.read'].every((action) =>
        props.actions.includes(action)
      )
  ),
  canBatchManage = computed(
    () => canRead.value && props.canManage && props.actions.includes('source.manage')
  ),
  canDownload = computed(() => canRead.value && props.actions.includes('asset.download'))
const canManageIndex = computed(
  () =>
    props.actions.includes('knowledge.manage') &&
    props.actions.includes('source.read') &&
    props.actions.includes('asset.read') &&
    managesResource(props.knowledge, props.actions, session.me?.user.id)
)
// 资料管理与资产上传是独立授权，不能让可重命名/启停的账号误以为缺少资料管理权限。
const uploadRestriction = computed(() =>
  !canBatchManage.value
    ? '当前知识库的资料为只读，添加、替换、重命名、启停和删除需要资料管理授权。'
    : !canManage.value
      ? '可重命名、启停和删除资料；添加或替换原件还需要资产上传、归属和读取权限。'
      : ''
)
const upload = useSourceUpload({
  knowledge: () => props.knowledge,
  canManage: () => canManage.value,
  async accepted() {
    emit('changed')
    await documents.value?.reload()
  },
  failed,
})
// 工作区被占用的原因：有写入在进行或结果等待核对。要到别的页签才能处理的带上页签。
const lockCause = computed(() => {
  const held = (text: string, tab = '', label = '') => ({ text, tab, label })
  if (upload.unknown) return held('上次上传的结果还没有核对')
  if (upload.busy) return held('上传正在处理')
  if (listLock.value) return held(listLock.value, 'documents', '文档')
  if (indexLocked.value) return held('索引重建请求还没有确认结果', 'indexes', '索引与模型')
  return searchLocked.value ? held('检索请求还没有确认受理', 'search', '检索测试') : null
})
// 文档列表以外的占用原因；列表自己的写入由它自己掌握。
const outsideLock = computed(() =>
  lockCause.value && lockCause.value.tab !== 'documents' ? lockCause.value.text : ''
)
// 分区切换不卸载上传、批量和检索；切库则须等待原操作完成，避免丢失未确认请求。只读请求不占用工作区。
watch(
  () => !!lockCause.value,
  (locked) => emit('locked', locked),
  { immediate: true, flush: 'sync' }
)
const addBlock = computed(() => {
  if (!canManage.value) return uploadRestriction.value
  // 有待核对的上传时仍可打开窗口去核对。
  if (upload.unknown) return ''
  return (
    upload.startBlock() || (lockCause.value ? `${lockCause.value.text}，处理之后才能添加文档` : '')
  )
})
const replaceBlock = computed(() => {
  if (!canManage.value) return uploadRestriction.value
  return upload.unknown ? '请先核对上次上传的结果' : upload.startBlock()
})
const denied = (failure: unknown) => isAccessDenied(failure)
// 读取或写入被拒：立即收起依赖读取资格的内容，检索和索引面板一并卸载。
function failed(failure: unknown) {
  if (!denied(failure)) return
  readDenied.value = true
  versionSource.value = null
  documents.value?.clear()
}
function versionsFailed(failure: unknown) {
  if (!denied(failure)) return
  failed(failure)
  // 版本区已随撤权收起，原因留在工作区顶部。
  error.value = failure instanceof Error ? failure.message : '资料操作失败'
}
function loaded() {
  readDenied.value = false
  error.value = ''
}
watch(
  canRead,
  (allowed) => {
    if (allowed) return
    versionSource.value = null
    upload.revoke()
    readDenied.value = true
  },
  { flush: 'sync' }
)
function openUpload(event: Event) {
  uploadTrigger.value = event.currentTarget as HTMLElement
  upload.show()
}
function replace(item: SourceDocument, trigger: HTMLElement) {
  uploadTrigger.value = trigger
  upload.replace(item)
}
watch(
  () => upload.open,
  async (open) => {
    if (open) {
      activeTab.value = 'documents'
      return
    }
    // 打开窗口的那一行可能已被重读替换：焦点没有着落时交给工作区标题。
    await nextTick()
    if (document.activeElement === document.body) heading.value?.focus()
  }
)
function showVersions(item: SourceDocument, trigger: HTMLElement) {
  if (!canRead.value) return
  versionTrigger = trigger
  versionSource.value = item
  activeTab.value = 'details'
}
async function closeVersions() {
  activeTab.value = 'documents'
  versionSource.value = null
  await nextTick()
  if (versionTrigger?.isConnected) versionTrigger.focus()
  else heading.value?.focus()
}
function renamed(item: SourceDocument) {
  if (versionSource.value?.id === item.id) versionSource.value = item
}
function close(event?: Event) {
  // 上传和任务详情弹窗是本区块的后代：弹窗里的 Esc 只关闭弹窗本身，不连带关闭整个资料工作区。
  const dialog = event?.target instanceof Element ? event.target.closest('dialog[open]') : null
  if (dialog && (event!.currentTarget as Element).contains(dialog)) return
  if (!lockCause.value) emit('close')
}
onMounted(() => {
  heading.value?.focus()
  // 列表和本地上传记录各读各的：记录要核对整份原件，列表不必等它，也不因它读不出来而不读。
  void upload.recover()
})
onBeforeUnmount(() => emit('locked', false))
</script>
