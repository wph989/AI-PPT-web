<template>
  <section class="source-panel" aria-labelledby="sources-title" @keydown.esc.stop="close">
    <div class="source-workspace-heading">
      <header class="source-heading">
        <div>
          <h2 id="sources-title" ref="heading" tabindex="-1">{{ knowledge.name }} · 资料</h2>
          <p class="muted">
            {{ knowledge.description || '原件与解析版本独立保留，新版失败继续使用旧有效版。' }}
          </p>
        </div>
        <div class="source-actions">
          <slot name="settings" /><button :disabled="listLocked" @click="close">返回知识库</button>
        </div>
      </header>
      <nav class="knowledge-tabs" aria-label="知识库工作区">
        <button
          v-for="tab in workspaceTabs"
          :key="tab.key"
          :aria-pressed="activeTab === tab.key"
          @click="activeTab = tab.key"
        >
          {{ tab.label }}
        </button>
      </nav>
    </div>
    <div class="source-workspace-content">
      <section
        v-if="activeTab === 'overview'"
        class="knowledge-summary"
        aria-label="当前知识库总览"
      >
        <h2>库总览</h2>
        <p>{{ knowledge.description || '暂无知识库说明。' }}</p>
        <dl>
          <div class="source-heading-copy">
            <dt>文档</dt>
            <dd>{{ knowledge.documentCount }} 份</dd>
          </div>
          <div>
            <dt>已启用文档</dt>
            <dd>{{ knowledge.enabledDocumentCount ?? '待统计' }}</dd>
          </div>
          <div>
            <dt>共享范围</dt>
            <dd>{{ knowledge.visibility === 'private' ? '个人' : '团队共享' }}</dd>
          </div>
        </dl>
        <p class="muted">原件与解析版本独立保留，新版处理失败时继续使用旧有效版本。</p>
        <div class="source-actions">
          <button @click="activeTab = 'documents'">管理文档</button
          ><button @click="activeTab = 'indexes'">查看索引与模型</button>
        </div>
      </section>
      <div v-show="activeTab === 'documents'">
        <header class="source-heading document-heading">
          <div>
            <h2>文档</h2>
            <p class="muted">管理文档，查看处理状态与引用版本。</p>
          </div>
          <button
            :aria-expanded="uploadOpen"
            aria-controls="source-upload-form"
            :disabled="!canManage || (listLocked && !unknown)"
            :title="
              !canManage
                ? uploadRestriction
                : listLocked && !unknown
                  ? '当前上传或批量操作完成后才能添加文档'
                  : '添加文档'
            "
            @click="openUpload($event)"
          >
            {{ uploadOpen ? '收起添加文档' : '＋ 添加文档' }}
          </button>
        </header>
        <p v-if="canRead && uploadRestriction" class="design-notice" role="status">
          {{ uploadRestriction }}
        </p>
        <dialog
          ref="uploadDialog"
          id="source-upload-form"
          class="source-upload-dialog resource-dialog"
          aria-labelledby="source-upload-title"
          :aria-busy="busy"
          @cancel.prevent="closeUpload"
        >
          <header class="source-heading">
            <div>
              <h2 id="source-upload-title" ref="uploadHeading" tabindex="-1">
                {{ replacing ? '替换资料原件' : '添加文档' }}
              </h2>
              <p class="muted">
                {{
                  replacing
                    ? `为“${replacing.title}”创建新版本，历史引用保持。`
                    : '上传原件后由后台解析，传输完成尚未可检索。'
                }}
              </p>
            </div>
            <button :disabled="busy" @click="closeUpload">关闭上传</button>
          </header>
          <form class="source-upload" @submit.prevent="upload">
            <label
              >资料标题<input
                v-model="title"
                maxlength="200"
                required
                :disabled="busy || unknown || !canManage"
            /></label>
            <label
              >原件文件<input
                ref="fileInput"
                type="file"
                accept=".txt,.md,.markdown,.docx,.pptx,.pdf"
                :multiple="!replacing"
                :disabled="busy || unknown || !canManage"
                @change="selectFile"
            /></label>
            <p class="muted">
              支持TXT、Markdown、PDF、DOCX和PPTX结构解析。OCR按当前解析配置执行，低置信度内容保留待复核标识。
              一次最多100份，每份非空且不超过256MiB；服务端会按当前配置继续校验大小和格式。
            </p>
            <button
              class="primary"
              :disabled="busy || unknown || !canManage || !file || !title.trim()"
            >
              {{ replacing ? '上传新的原件版本' : '上传资料' }}
            </button>
            <button v-if="replacing" type="button" :disabled="busy || unknown" @click="reset">
              取消替换
            </button>
            <p v-if="phase" role="status">{{ phase }}</p>
            <ul v-if="uploadQueue.length" aria-label="逐文件上传结果">
              <li v-for="entry in uploadQueue" :key="entry.id">
                {{ entry.file.name }} · {{ entry.message }}
                <TaskLink
                  v-if="entry.taskId"
                  :task-id="entry.taskId"
                  :can-read="actions.includes('task.read')"
                />
                <button
                  v-if="entry.status === 'failed'"
                  type="button"
                  :disabled="busy || unknown"
                  @click="retryFile(entry)"
                >
                  重试该文件
                </button>
              </li>
            </ul>
            <progress
              v-if="busy && uploadTotal"
              :value="uploaded"
              :max="uploadTotal"
              aria-label="上传进度"
            ></progress>
          </form>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
          <p v-if="unknown" class="design-notice">
            上次请求结果尚未确认。保留原请求身份核对后，再开始新的上传。
            <button :disabled="busy || !canManage" @click="reconcile">核对上次请求</button>
            <button v-if="canDiscard" :disabled="busy || !canManage" @click="discardUpload">
              结束本次上传
            </button>
          </p>
        </dialog>
      </div>
      <p v-if="error && !uploadOpen" class="error" role="alert">{{ error }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="unknown && !uploadOpen" class="design-notice">
        上次请求结果尚未确认。保留原请求身份核对后，再开始新的上传。<button
          :disabled="busy"
          @click="reconcile"
        >
          核对上次请求
        </button>
        <button v-if="canDiscard" :disabled="busy" @click="discardUpload">结束本次上传</button>
      </p>
      <div v-show="activeTab === 'documents'">
        <form class="resource-toolbar" @submit.prevent="search">
          <label
            >搜索资料<input
              v-model="queryDraft"
              :disabled="listLocked"
              maxlength="200"
              placeholder="按资料名称搜索"
          /></label>
          <label
            >资料状态<select v-model="stateDraft" aria-label="资料状态" :disabled="listLocked">
              <option value="">全部状态</option>
              <option v-for="(name, value) in filterStateNames" :key="value" :value="value">
                {{ name }}
              </option>
            </select></label
          >
          <label
            >文件类型<select v-model="fileTypeDraft" aria-label="文件类型" :disabled="listLocked">
              <option value="">全部类型</option>
              <option
                v-for="type in ['pdf', 'docx', 'pptx', 'txt', 'md']"
                :key="type"
                :value="type"
              >
                {{ type.toUpperCase() }}
              </option>
            </select></label
          >
          <button
            :disabled="listLocked || !canRead"
            :title="canRead ? '查询资料' : '需要资料读取权限才能查询资料'"
          >
            查询资料</button
          ><button
            type="button"
            :disabled="listLocked || !canRead"
            :title="canRead ? '刷新资料' : '需要资料读取权限才能刷新资料'"
            @click="load()"
          >
            刷新资料</button
          ><button
            v-if="queryDraft || stateDraft || fileTypeDraft || query || state || fileType"
            type="button"
            :disabled="listLocked"
            @click="clearFilters"
          >
            清除筛选</button
          ><span class="muted">{{ items.length }} 份已加载资料</span>
        </form>
        <table class="design-table source-document-table">
          <colgroup>
            <col v-if="canBatchManage" style="width: 40px" />
            <col style="width: 24%" />
            <col style="width: 96px" />
            <col style="width: 120px" />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th v-if="canBatchManage">
                <input
                  type="checkbox"
                  aria-label="选择本页全部资料"
                  :checked="allSelected"
                  :indeterminate="selectedIds.length > 0 && !allSelected"
                  :disabled="listLocked || !selectable.length"
                  @change="selectPage"
                />
              </th>
              <th>资料</th>
              <th>状态</th>
              <th>版本</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in items" :key="item.id">
              <td v-if="canBatchManage">
                <input
                  v-model="selectedIds"
                  type="checkbox"
                  :value="item.id"
                  :aria-label="`选择资料：${item.title}`"
                  :disabled="listLocked || item.status === 'deleting'"
                />
              </td>
              <td>
                <span class="source-file-type">{{ item.fileType?.toUpperCase() ?? '文件' }}</span>
                <strong>{{ item.title }}</strong
                ><small>{{ item.assetName }}</small
                ><small v-if="item.failureCode" class="error"
                  >{{ item.failureCode }} ·
                  {{ item.currentVersionId ? '旧有效版保留' : '未生成有效版' }}</small
                >
              </td>
              <td>
                <span class="design-pill" :class="{ failed: item.status === 'failed' }">{{
                  stateNames[item.status]
                }}</span>
                <small v-if="item.pendingVersionId"
                  >新版{{ item.activeTaskId ? '正在处理' : '处理失败' }}</small
                >
              </td>
              <td>
                <span>{{ item.currentVersionId ? '有有效版本' : '尚无有效版本' }}</span>
              </td>
              <!-- 保留单元格的表格布局，由内部容器换行，避免操作列底边与同一行错位。 -->
              <td>
                <div class="source-actions">
                  <TaskLink
                    v-if="item.activeTaskId"
                    :task-id="item.activeTaskId"
                    :can-read="actions.includes('task.read')"
                  />
                  <button :disabled="listLocked" @click="showVersions(item, $event)">
                    查看版本
                  </button>
                  <button
                    :disabled="listLocked || !canBatchManage || item.status === 'deleting'"
                    :title="canBatchManage ? undefined : '需要资料管理权限'"
                    @click="rename(item, $event)"
                  >
                    重命名</button
                  ><button
                    :disabled="
                      listLocked || !canManage || !!item.activeTaskId || item.status === 'deleting'
                    "
                    :title="
                      !canManage
                        ? uploadRestriction
                        : item.activeTaskId
                          ? '当前资料仍有处理任务，完成后才能替换原件'
                          : item.status === 'deleting'
                            ? '资料删除处理中'
                            : '替换原件'
                    "
                    @click="replace(item, $event)"
                  >
                    替换原件</button
                  ><button
                    :disabled="listLocked || !canBatchManage || item.status === 'deleting'"
                    :title="
                      !canBatchManage
                        ? '需要资料管理权限才能切换状态'
                        : item.status === 'deleting'
                          ? '资料删除处理中'
                          : '启用或停用资料'
                    "
                    @click="toggle(item)"
                  >
                    {{ item.enabled === false ? '启用' : '停用' }}
                  </button>
                  <button
                    v-if="item.failureCode || item.status === 'failed'"
                    :disabled="listLocked || !canBatchManage || !actions.includes('task.control')"
                    :title="
                      !canBatchManage
                        ? '需要资料管理权限才能重试解析'
                        : !actions.includes('task.control')
                          ? '需要任务控制权限才能重试解析'
                          : '重试失败解析'
                    "
                    @click="rowAction(item, 'retry_failed')"
                  >
                    重试解析
                  </button>
                  <button
                    :disabled="listLocked || !canBatchManage || item.status === 'deleting'"
                    :title="
                      canBatchManage ? '先确认资料与引用影响，再受理删除' : '需要资料管理权限'
                    "
                    @click="rowAction(item, 'delete')"
                  >
                    删除
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        <SourceRenamePanel
          v-if="renaming"
          :key="renaming.id"
          :source="renaming"
          :workspace-id="knowledge.workspaceId"
          @close="closeRename"
          @changed="renamed"
          @denied="renameDenied"
        />
        <SourceBatchPanel
          ref="batchPanel"
          v-if="canBatchManage"
          :knowledge="knowledge"
          :selected="selectedSources"
          :can-manage="canBatchManage"
          :can-retry="actions.includes('task.control')"
          :can-read-task="actions.includes('task.read')"
          :disabled="busy || unknown || reading || !!renaming"
          @locked="batchLocked = $event"
          @completed="batchCompleted"
        />
        <p v-if="!items.length" class="design-empty" role="status">
          {{
            !canRead
              ? '当前没有读取资料的权限。'
              : reading
                ? '正在读取资料…'
                : readFailed
                  ? '资料读取失败。'
                  : query || state || fileType
                    ? '没有匹配的资料，请调整查询。'
                    : canManage
                      ? '暂无资料，上传原件后开始整理。'
                      : '当前知识库暂无资料。'
          }}
        </p>
        <div class="design-pager">
          <span
            >{{ total === null ? '总数待统计' : `共 ${total} 份资料` }} · 第
            {{ pageHistory.length + 1 }} 页</span
          >
          <label
            >每页资料<select v-model.number="limit" :disabled="listLocked" @change="refresh">
              <option :value="10">10</option>
              <option :value="20">20</option>
              <option :value="50">50</option>
            </select></label
          >
          <button :disabled="listLocked || !pageHistory.length" @click="previousPage">
            上一页
          </button>
          <button :disabled="listLocked || !cursor" @click="nextPage">下一页</button>
        </div>
      </div>
      <section
        v-show="activeTab === 'details'"
        v-if="versionSource"
        class="source-versions"
        aria-labelledby="versions-title"
      >
        <header class="source-heading">
          <h3 id="versions-title" ref="versionsHeading" tabindex="-1">
            {{ versionSource.title }} · 原件版本
          </h3>
          <button @click="closeVersions">关闭版本列表</button>
        </header>
        <p v-if="versionLoading" role="status">正在读取原件版本…</p>
        <p v-if="versionError" class="error" role="alert">{{ versionError }}</p>
        <p v-if="!versionLoading && !versionError && !versions.length" class="design-empty">
          此资料暂无原件版本。
        </p>
        <button :disabled="versionLoading || !canRead" @click="reloadVersions">重新读取版本</button>
        <p v-if="canRead && !canDownload" class="design-notice" role="status">
          当前账号可查看版本与就绪版本的解析片段，下载原件和解析产物需要资产下载权限。
        </p>
        <table class="design-table">
          <colgroup>
            <col style="width: 30%" />
            <col style="width: 28%" />
            <col style="width: 42%" />
          </colgroup>
          <thead>
            <tr>
              <th>版本/原件</th>
              <th>处理结果</th>
              <th>文件</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="version in versions" :key="version.id">
              <td>
                第 {{ version.version }} 版<small>{{ version.assetName }}</small>
              </td>
              <td>
                {{ versionStateNames[version.state] }}{{ version.active ? ' · 当前有效版' : ''
                }}<small v-if="version.failure" class="error">{{ version.failure.code }}</small
                ><small v-for="warning in version.parserSnapshot?.warnings" :key="warning">{{
                  warning
                }}</small>
              </td>
              <td>
                <div class="source-actions">
                  <button
                    :disabled="busy || !canDownload"
                    :title="canDownload ? '下载原件' : '需要原件下载权限'"
                    @click="download(version.assetId)"
                  >
                    下载原件</button
                  ><button
                    :disabled="busy || !canDownload || !version.parseArtifactAssetId"
                    :title="
                      !canDownload
                        ? '需要解析产物下载权限'
                        : version.parseArtifactAssetId
                          ? '下载解析产物'
                          : '当前版本没有解析产物'
                    "
                    @click="download(version.parseArtifactAssetId!)"
                  >
                    下载解析产物
                  </button>
                  <button
                    :disabled="busy || !canRead || version.state !== 'ready'"
                    :title="
                      !canRead
                        ? '需要资料读取权限才能预览'
                        : version.state === 'ready'
                          ? '预览解析片段'
                          : '当前版本尚未就绪'
                    "
                    @click="openPreview(version, $event)"
                  >
                    预览解析片段
                  </button>
                </div>
                <small v-if="!version.parseArtifactAssetId">此版本暂无可下载的解析产物。</small>
              </td>
            </tr>
          </tbody>
        </table>
        <button :disabled="versionLoading || !versionCursor" @click="moreVersions">
          加载更多版本
        </button>
      </section>
      <SourceChunkPreview
        v-if="previewVersion && versionSource && activeTab === 'details'"
        :key="previewVersion.id"
        :source-id="versionSource.id"
        :version="previewVersion"
        :workspace-id="knowledge.workspaceId"
        @close="closePreview"
        @denied="previewDenied"
      />
      <p v-if="activeTab === 'details' && !versionSource" class="design-empty">
        请从文档列表选择“查看版本”，查看原件、处理结果及解析片段。
        <button type="button" @click="activeTab = 'documents'">选择文档</button>
      </p>
      <div v-show="activeTab === 'search'">
        <KnowledgeSearchTrial
          v-if="!readDenied"
          :knowledge="knowledge"
          :actions="actions"
          @locked="searchLocked = $event"
        />
      </div>
      <div v-show="activeTab === 'indexes'">
        <KnowledgeIndexes
          v-if="!readDenied"
          :knowledge="knowledge"
          :can-manage="canManageIndex"
          @locked="indexLocked = $event"
        />
      </div>
      <section v-if="activeTab === 'policy'" class="knowledge-policy" aria-label="权限与数据策略">
        <h3>权限与数据策略</h3>
        <p>
          {{
            knowledge.visibility === 'private'
              ? '个人知识库，仅当前账号可访问。'
              : '团队共享知识库，按当前团队授权访问。'
          }}
        </p>
        <p>
          资料管理：{{ canBatchManage ? '可管理' : '只读或未授权' }}；原件下载：{{
            canDownload ? '已授权' : '未授权'
          }}。
        </p>
        <p class="muted">
          资料停用后不参与新检索；历史文稿保留固定引用版本。删除先确认引用影响，原件在后台清理。
        </p>
        <slot name="settings" />
      </section>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type {
  DownloadTicket,
  KnowledgeBase,
  SourceDocument,
  SourceList,
  SourceVersion,
  SourceVersionList,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import { resumeSourceUpload, sourceDigest, type SourceUpload } from './source-upload'
import {
  readSourceUpload,
  removeSourceUpload,
  saveSourceUpload,
  SourceUploadConflictError,
} from './source-upload-recovery'
import KnowledgeIndexes from './KnowledgeIndexes.vue'
import SourceBatchPanel from './SourceBatchPanel.vue'
import SourceRenamePanel from './SourceRenamePanel.vue'
import TaskLink from '../tasks/TaskLink.vue'
import SourceChunkPreview from './SourceChunkPreview.vue'
import KnowledgeSearchTrial from './KnowledgeSearchTrial.vue'
const props = defineProps<{ knowledge: KnowledgeBase; actions: string[]; canManage: boolean }>()
const emit = defineEmits<{ close: []; changed: []; locked: [boolean] }>()
const activeTab = ref('documents')
// 隐藏上传区时保留同一表单实例，避免切分区丢失已选原件或未知请求。
const uploadOpen = ref(false)
const uploadDialog = ref<HTMLDialogElement>(),
  uploadHeading = ref<HTMLElement>()
let uploadTrigger: HTMLElement | null = null
function openUpload(event: Event) {
  uploadTrigger = event.currentTarget as HTMLElement
  uploadOpen.value = true
}
async function closeUpload() {
  if (busy.value) return
  uploadOpen.value = false
  await nextTick()
  if (uploadTrigger?.isConnected) uploadTrigger.focus()
  else heading.value?.focus()
}
watch(uploadOpen, async (open) => {
  await nextTick()
  if (open && active) {
    uploadDialog.value?.showModal()
    uploadHeading.value?.focus()
  } else uploadDialog.value?.close()
})
const workspaceTabs = [
  { key: 'overview', label: '库总览' },
  { key: 'documents', label: '文档' },
  { key: 'details', label: '文档详情' },
  { key: 'indexes', label: '索引与模型' },
  { key: 'search', label: '检索测试' },
  { key: 'policy', label: '权限与数据策略' },
]
const session = useSession()
const ownerId = session.me?.user.id ?? ''
const fileInput = ref<HTMLInputElement>()
type UploadEntry = {
  id: string
  file: File
  title: string
  status: 'pending' | 'uploading' | 'accepted' | 'failed' | 'unknown'
  message: string
  taskId?: string
}
const uploadQueue = ref<UploadEntry[]>([])
let queueEntry: UploadEntry | null = null
const canDiscard = ref(false)
// 上传、启停等操作与列表读取独立，操作失败不能把已读空列表误报为读取失败。
const reading = ref(false),
  readFailed = ref(false),
  readDenied = ref(false)
let active = true
let versionRequest = 0
let uploadState: SourceUpload | null = null
const valid = () => active && session.me?.user.id === ownerId && canManage.value
const items = ref<SourceDocument[]>([]),
  cursor = ref<string | null>(null),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  phase = ref(''),
  title = ref(''),
  file = ref<File | null>(null),
  unknown = ref(false),
  heading = ref<HTMLElement>(),
  replacing = ref<SourceDocument | null>(null),
  uploaded = ref(0),
  uploadTotal = ref(0)
const versionSource = ref<SourceDocument | null>(null),
  previewVersion = ref<SourceVersion | null>(null),
  versions = ref<SourceVersion[]>([]),
  versionCursor = ref<string | null>(null)
const versionLoading = ref(false),
  versionError = ref(''),
  versionsHeading = ref<HTMLElement>()
let versionTrigger: HTMLElement | null = null,
  previewTrigger: HTMLElement | null = null
const canRead = computed(
    () => session.me?.user.id === ownerId && props.actions.includes('source.read')
  ),
  canManage = computed(
    () =>
      canRead.value &&
      props.canManage &&
      ['source.manage', 'asset.create', 'asset.owner', 'asset.read'].every((a) =>
        props.actions.includes(a)
      )
  ),
  canDownload = computed(() => canRead.value && props.actions.includes('asset.download'))
const canManageIndex = computed(
  () =>
    props.actions.includes('knowledge.manage') &&
    props.actions.includes('source.read') &&
    props.actions.includes('asset.read') &&
    (props.knowledge.ownerId === session.me?.user.id ||
      (props.knowledge.visibility === 'workspace' &&
        [
          'workspace.read',
          'workspace.manage',
          'workspace.members.manage',
          'workspace.roles.assign',
        ].every((a) => props.actions.includes(a))))
)
const scope = computed(() =>
  props.knowledge.workspaceId ? { workspaceId: props.knowledge.workspaceId } : {}
)
const selectedIds = ref<string[]>([]),
  batchLocked = ref(false)
const query = ref(''),
  queryDraft = ref(''),
  limit = ref(10),
  total = ref<number | null>(null),
  pageCursor = ref<string | null>(null),
  pageHistory = ref<(string | null)[]>([]),
  renaming = ref<SourceDocument | null>(null),
  batchPanel = ref<InstanceType<typeof SourceBatchPanel>>()
const stateDraft = ref(''),
  fileTypeDraft = ref(''),
  state = ref(''),
  fileType = ref('')
let renameTrigger: HTMLElement | null = null
const searchLocked = ref(false),
  indexLocked = ref(false)
const listLocked = computed(
  () =>
    busy.value ||
    versionLoading.value ||
    reading.value ||
    unknown.value ||
    batchLocked.value ||
    !!renaming.value ||
    searchLocked.value ||
    indexLocked.value
)
// 分区切换不卸载上传和批量请求；切库则须等待原操作完成，避免丢失未确认请求。
watch(listLocked, (locked) => emit('locked', locked), { immediate: true, flush: 'sync' })
watch(
  () => [canRead.value, props.canManage, props.actions.includes('source.manage')],
  ([allowed, manages, managesSources]) => {
    // 只读资格可保留；销毁旧管理面板使在途响应失效，解除其工作区锁。
    if (!manages || !managesSources) {
      renaming.value = null
      selectedIds.value = []
      batchLocked.value = false
    }
    if (!allowed) {
      versionRequest++
      items.value = []
      versions.value = []
      versionSource.value = null
      previewVersion.value = null
      renaming.value = null
      selectedIds.value = []
      cursor.value = null
      total.value = null
      pageHistory.value = []
      reset()
      uploadQueue.value = []
      uploadOpen.value = false
      unknown.value = false
      readDenied.value = true
    }
  },
  { flush: 'sync' }
)
const selectable = computed(() => items.value.filter((item) => item.status !== 'deleting'))
const allSelected = computed(
  () =>
    !!selectable.value.length &&
    selectable.value.every((item) => selectedIds.value.includes(item.id))
)
function selectPage(event: Event) {
  selectedIds.value = (event.target as HTMLInputElement).checked
    ? selectable.value.map((item) => item.id)
    : []
}
function refresh() {
  // 条件变化时先清空整份快照；失败不能把旧第二页标成新条件第一页。
  items.value = []
  total.value = null
  cursor.value = null
  pageCursor.value = null
  pageHistory.value = []
  selectedIds.value = []
  void load()
}
function search() {
  if (listLocked.value || !canRead.value) return
  query.value = queryDraft.value.trim()
  state.value = stateDraft.value
  fileType.value = fileTypeDraft.value
  refresh()
}
function clearFilters() {
  queryDraft.value = ''
  stateDraft.value = ''
  fileTypeDraft.value = ''
  search()
}
async function nextPage() {
  if (listLocked.value || !cursor.value) return
  const previous = pageCursor.value
  if (await load(cursor.value)) {
    pageHistory.value.push(previous)
    selectedIds.value = []
  }
}
async function previousPage() {
  if (listLocked.value || !pageHistory.value.length) return
  if (await load(pageHistory.value[pageHistory.value.length - 1] ?? null)) {
    pageHistory.value.pop()
    selectedIds.value = []
  }
}
function rename(item: SourceDocument, event: Event) {
  if (listLocked.value || !canBatchManage.value) return
  renameTrigger = event.currentTarget as HTMLElement
  renaming.value = item
}
async function closeRename() {
  renaming.value = null
  await nextTick()
  renameTrigger?.focus()
}
async function renamed(item: SourceDocument) {
  items.value = items.value.map((value) => (value.id === item.id ? item : value))
  if (versionSource.value?.id === item.id) versionSource.value = item
  notice.value = '资料名称已保存。'
  await closeRename()
  emit('changed')
}
async function renameDenied() {
  await closeRename()
  await load()
}
async function rowAction(item: SourceDocument, action: 'delete' | 'retry_failed') {
  if (listLocked.value || !canBatchManage.value) return
  selectedIds.value = [item.id]
  await nextTick()
  await batchPanel.value?.choose(action)
}
const canBatchManage = computed(
  () => canRead.value && props.canManage && props.actions.includes('source.manage')
)
// 资料管理与资产上传是独立授权，不能让可重命名/启停的账号误以为缺少资料管理权限。
const uploadRestriction = computed(() =>
  !canBatchManage.value
    ? '当前知识库的资料为只读，添加、替换、重命名、启停和删除需要资料管理授权。'
    : !canManage.value
      ? '可重命名、启停和删除资料；添加或替换原件还需要资产上传、归属和读取权限。'
      : ''
)
const selectedSources = computed(() =>
  items.value.filter((item) => selectedIds.value.includes(item.id))
)
async function batchCompleted(failedIds: string[]) {
  selectedIds.value = failedIds
  await load()
  emit('changed')
}
const stateNames = {
  processing: '处理中',
  available: '可用',
  failed: '失败',
  disabled: '已停用',
  deleting: '删除中',
}
// 筛选状态来自公开契约；新版失败与旧有效版可用可以同时成立。
const filterStateNames = {
  ready: '可检索',
  processing: '处理中',
  failed: '解析失败',
  disabled: '已停用',
}
// 原件版本有独立处理阶段，不能直接显示内部状态码或套用资料可用状态。
const versionStateNames: Record<SourceVersion['state'], string> = {
  queued: '等待处理',
  parsing: '正在解析',
  ocr: '文字识别中',
  indexing: '正在建立索引',
  ready: '已就绪',
  failed: '处理失败',
  deleted: '已删除',
}
async function load(targetCursor: string | null = pageCursor.value): Promise<boolean> {
  if (reading.value) return false
  if (!canRead.value) {
    items.value = []
    cursor.value = null
    selectedIds.value = []
    return false
  }
  reading.value = true
  readFailed.value = false
  error.value = ''
  try {
    const params = new URLSearchParams({ limit: String(limit.value), query: query.value })
    if (state.value) params.set('state', state.value)
    if (fileType.value) params.set('fileType', fileType.value)
    if (targetCursor) params.set('cursor', targetCursor)
    const data = (
      await api.request<SourceList>(`/knowledge-bases/${props.knowledge.id}/documents?${params}`, {
        ...scope.value,
        schema: 'SourceList',
      })
    ).data
    if (!active || !canRead.value) return false
    readDenied.value = false
    items.value = data.items
    cursor.value = data.nextCursor
    pageCursor.value = targetCursor
    total.value = data.totalCount
    selectedIds.value = selectedIds.value.filter((id) => data.items.some((item) => item.id === id))
    return true
  } catch (failure) {
    if (!active || !canRead.value) return false
    readFailed.value = true
    handleError(failure)
    return false
  } finally {
    reading.value = false
  }
}
function handleError(failure: unknown) {
  if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
    versionRequest++
    readDenied.value = true
    readFailed.value = true
    items.value = []
    versions.value = []
    cursor.value = null
    versionCursor.value = null
    versionSource.value = null
    previewVersion.value = null
    selectedIds.value = []
    pageHistory.value = []
    total.value = null
  }
  error.value = failure instanceof Error ? failure.message : '资料操作失败'
}
function selectFile(event: Event) {
  const selected = Array.from((event.target as HTMLInputElement).files ?? [])
  if (selected.length > 100) {
    error.value = '一次最多选择100份资料，请减少文件数量。'
    file.value = null
    uploadQueue.value = []
    return
  }
  uploadQueue.value = selected.map((original) => ({
    id: crypto.randomUUID(),
    file: original,
    title: original.name.replace(/\.[^.]+$/, ''),
    status: 'pending',
    message: '等待上传',
  }))
  file.value = selected[0] ?? null
  if (file.value && !title.value) title.value = file.value.name.replace(/\.[^.]+$/, '')
}
function reset() {
  file.value = null
  title.value = ''
  replacing.value = null
  phase.value = ''
  uploaded.value = 0
  uploadTotal.value = 0
  uploadState = null
  canDiscard.value = false
  if (fileInput.value) fileInput.value.value = ''
}
function restoreUpload(saved: SourceUpload | null) {
  reset()
  uploadState = saved
  unknown.value = !!saved
  if (saved) {
    activeTab.value = 'documents'
    uploadOpen.value = true
    title.value = saved.title
    canDiscard.value = !saved.source || !!saved.sourceRejected
    phase.value = '已恢复原件与原请求，请核对上次请求继续。'
  }
}
async function handleUploadError(failure: unknown) {
  if (failure instanceof SourceUploadConflictError && valid()) {
    try {
      const saved = await readSourceUpload(ownerId, props.knowledge.id, props.knowledge.workspaceId)
      if (!valid()) return
      // 冲突后只展示最新请求，不自动接续其他页面的上传，也不再次覆盖它。
      restoreUpload(saved)
      notice.value = saved
        ? '其他页面已有上传或更新了进度。已恢复该请求，请先核对，再重新选择本次原件。'
        : '原上传记录已结束，请刷新资料核对结果。'
      return
    } catch (readFailure) {
      if (active) handleError(readFailure)
      return
    }
  }
  if (active) handleError(failure)
}
async function uploadFile() {
  if (!file.value || !valid() || unknown.value || busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const original = file.value
    if (!original.size || original.size > 268435456)
      throw new Error('请选择非空且不超过256MiB的原件。')
    const ext = original.name.split('.').pop()?.toLowerCase() ?? ''
    const mimes: Record<string, string> = {
      txt: 'text/plain',
      md: 'text/markdown',
      markdown: 'text/markdown',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      pdf: 'application/pdf',
    }
    if (!mimes[ext]) throw new Error('不支持的原件格式。')
    phase.value = '计算原件摘要…'
    const digest = await sourceDigest(original)
    if (!valid()) return
    uploadState = {
      ownerId,
      knowledgeId: props.knowledge.id,
      workspaceId: props.knowledge.workspaceId,
      blob: original,
      title: title.value.trim(),
      replacing: replacing.value
        ? { id: replacing.value.id, revision: replacing.value.revision }
        : null,
      input: {
        purpose: 'source',
        filename: original.name,
        mimeType: mimes[ext],
        sizeBytes: original.size,
        sha256: digest,
        visibility: props.knowledge.visibility,
        ...(props.knowledge.workspaceId ? { workspaceId: props.knowledge.workspaceId } : {}),
      },
      createKey: crypto.randomUUID(),
      completeKey: crypto.randomUUID(),
      sourceKey: crypto.randomUUID(),
    }
    await continueUpload()
  } catch (failure) {
    await handleUploadError(failure)
    if (
      uploadState &&
      canDiscard.value &&
      failure instanceof ApiError &&
      failure.status < 500 &&
      ![401, 403, 408, 429].includes(failure.status) &&
      valid()
    ) {
      await removeSourceUpload(uploadState, valid)
      unknown.value = false
      reset()
    }
    if (queueEntry) {
      queueEntry.status = unknown.value ? 'unknown' : 'failed'
      queueEntry.message = unknown.value ? '结果待核对，保留原请求' : error.value
    }
  } finally {
    busy.value = false
  }
}
async function upload() {
  if (busy.value || unknown.value || !valid()) return
  if (uploadQueue.value.length <= 1) {
    queueEntry = uploadQueue.value[0] ?? null
    if (queueEntry) queueEntry.title = title.value.trim()
    await uploadFile()
    return
  }
  // 每份原件仍走已有落盘/原键流程；未确认登记暂停队列，明确拒绝的文件不阻塞其他文件。
  for (const entry of uploadQueue.value.filter((value) => value.status === 'pending')) {
    queueEntry = entry
    file.value = entry.file
    title.value = entry.title
    entry.status = 'uploading'
    entry.message = '正在上传'
    await uploadFile()
    if (unknown.value || !valid()) break
  }
  queueEntry = null
}
async function retryFile(entry: UploadEntry) {
  entry.status = 'pending'
  file.value = entry.file
  title.value = entry.title
  queueEntry = entry
  await uploadFile()
  queueEntry = null
}
async function continueUpload() {
  const state = uploadState
  if (!state || !valid()) return
  unknown.value = true
  try {
    const result = await resumeSourceUpload(
      state,
      () => saveSourceUpload(state, valid),
      valid,
      (message, count) => {
        phase.value = message
        uploadTotal.value = state.blob.size
        uploaded.value = count ?? uploaded.value
      }
    )
    if (!valid()) return
    if (!result) {
      if (queueEntry) {
        queueEntry.status = 'unknown'
        queueEntry.message = '后台验证中，请核对原请求'
      }
      return
    }
    if (queueEntry) {
      queueEntry.status = 'accepted'
      queueEntry.message = '解析已受理'
      queueEntry.taskId = result.taskId
    }
    await removeSourceUpload(state, valid)
    if (!valid()) return
    unknown.value = false
    reset()
    // 多文件需继续展示逐项结果及关联任务，不能在首份受理后收起整个上传窗口。
    if (uploadQueue.value.length <= 1) uploadOpen.value = false
    notice.value = '资料解析已受理，刷新列表查看处理结果。'
    emit('changed')
    await load()
  } finally {
    // 已发出的资料登记可能成功，任何重放错误都不能释放其原请求身份。
    canDiscard.value = !!uploadState && (!uploadState.source || !!uploadState.sourceRejected)
  }
}
async function reconcile() {
  if (busy.value || !valid()) return
  busy.value = true
  error.value = ''
  try {
    queueEntry = uploadQueue.value.find((value) => value.status === 'unknown') ?? null
    await continueUpload()
  } catch (failure) {
    await handleUploadError(failure)
  } finally {
    busy.value = false
    queueEntry = null
  }
  if (!unknown.value && uploadQueue.value.some((value) => value.status === 'pending'))
    await upload()
}
async function discardUpload() {
  if (busy.value || !canDiscard.value || !uploadState || !valid()) return
  // 删除本地记录期间互斥核对操作，避免已结束上传又被并发接续登记成资料。
  busy.value = true
  try {
    await removeSourceUpload(uploadState, valid)
    if (!active) return
    unknown.value = false
    const entry = uploadQueue.value.find((value) => value.status === 'unknown')
    if (entry) {
      entry.status = 'failed'
      entry.message = '本次上传已结束，可重新准备'
    }
    reset()
    error.value = ''
  } catch (failure) {
    await handleUploadError(failure)
  } finally {
    busy.value = false
  }
  if (!unknown.value && uploadQueue.value.some((value) => value.status === 'pending'))
    await upload()
}
function replace(item: SourceDocument, event: Event) {
  if (listLocked.value || !canManage.value) return
  uploadTrigger = event.currentTarget as HTMLElement
  activeTab.value = 'documents'
  uploadOpen.value = true
  uploadQueue.value = []
  replacing.value = item
  title.value = item.title
  file.value = null
  notice.value = ''
  void nextTick(() => heading.value?.focus())
}
async function toggle(item: SourceDocument) {
  if (listLocked.value || !canBatchManage.value) return
  busy.value = true
  error.value = ''
  try {
    const current = await api.request<SourceDocument>(`/source-documents/${item.id}`, {
      ...scope.value,
      schema: 'SourceDocument',
    })
    if (!active || !canBatchManage.value) return
    if (
      current.data.id !== item.id ||
      current.data.knowledgeBaseId !== props.knowledge.id ||
      !current.etag
    )
      throw new Error('资料身份或修订信息不完整，请重新读取。')
    if (current.data.revision !== item.revision) throw new Error('资料已经更新，请刷新后核对。')
    try {
      await api.request<SourceDocument>(`/source-documents/${item.id}`, {
        ...scope.value,
        method: 'PATCH',
        body: { enabled: item.enabled === false },
        etag: current.etag ?? undefined,
        schema: 'SourceDocument',
      })
    } catch (failure) {
      if (failure instanceof ApiError) throw failure
      const actual = (
        await api.request<SourceDocument>(`/source-documents/${item.id}`, {
          ...scope.value,
          schema: 'SourceDocument',
        })
      ).data
      if (actual.enabled !== (item.enabled === false))
        throw new Error('启停请求结果尚未确认，请刷新资料核对状态。')
    }
    if (!active || !canBatchManage.value) return
    notice.value = item.enabled === false ? '资料已启用。' : '资料已停用，新检索不会选择该资料。'
    emit('changed')
    await load()
  } catch (failure) {
    handleError(failure)
  } finally {
    busy.value = false
  }
}
async function showVersions(item: SourceDocument, event: Event) {
  if (listLocked.value || !canRead.value) return
  versionTrigger = event.currentTarget as HTMLElement
  // 片段属于确切资料版本；切资料必须卸载旧预览，并隔离旧版本列表的迟到响应。
  versionRequest++
  previewVersion.value = null
  activeTab.value = 'details'
  versionSource.value = item
  versions.value = []
  versionCursor.value = null
  await nextTick()
  versionsHeading.value?.focus()
  await moreVersions()
}
async function closeVersions() {
  activeTab.value = 'documents'
  versionRequest++
  previewVersion.value = null
  versionSource.value = null
  versions.value = []
  versionCursor.value = null
  await nextTick()
  versionTrigger?.focus()
}
async function reloadVersions() {
  if (versionLoading.value) return
  versionRequest++
  versions.value = []
  versionCursor.value = null
  await moreVersions()
}
function openPreview(version: SourceVersion, event: Event) {
  previewTrigger = event.currentTarget as HTMLElement
  previewVersion.value = version
}
async function closePreview() {
  previewVersion.value = null
  await nextTick()
  previewTrigger?.focus()
}
function previewDenied() {
  handleError(
    new ApiError(403, 'PERMISSION_DENIED', '当前解析片段不可访问，请重新读取资料。', null)
  )
}
async function moreVersions() {
  if (!versionSource.value || versionLoading.value || !canRead.value) return
  const request = versionRequest,
    sourceId = versionSource.value.id
  versionLoading.value = true
  versionError.value = ''
  try {
    const params = new URLSearchParams({ limit: '20' })
    if (versionCursor.value) params.set('cursor', versionCursor.value)
    const data = (
      await api.request<SourceVersionList>(`/source-documents/${sourceId}/versions?${params}`, {
        ...scope.value,
        schema: 'SourceVersionList',
      })
    ).data
    if (
      !active ||
      !canRead.value ||
      request !== versionRequest ||
      versionSource.value?.id !== sourceId
    )
      return
    if (data.items.some((version) => version.sourceId !== sourceId))
      throw new Error('版本回执与当前资料不一致。')
    versions.value = [...versions.value, ...data.items]
    versionCursor.value = data.nextCursor
  } catch (failure) {
    if (active && canRead.value && request === versionRequest) {
      versionError.value = failure instanceof Error ? failure.message : '原件版本读取失败'
      if (failure instanceof ApiError && [401, 403, 404].includes(failure.status))
        handleError(failure)
    }
  } finally {
    versionLoading.value = false
  }
}
async function download(id: string) {
  if (busy.value || !canDownload.value) return
  busy.value = true
  try {
    const ticket = (
      await api.request<DownloadTicket>(`/assets/${id}/download`, {
        ...scope.value,
        schema: 'DownloadTicket',
      })
    ).data
    if (!active || !canDownload.value) return
    const target = new URL(ticket.url)
    if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password)
      throw new Error('下载入口无效')
    const link = document.createElement('a')
    link.href = ticket.url
    link.download = ticket.filename
    link.rel = 'noreferrer'
    link.click()
  } catch (failure) {
    handleError(failure)
  } finally {
    busy.value = false
  }
}
function close() {
  if (!listLocked.value) emit('close')
}
onMounted(async () => {
  busy.value = true
  try {
    const saved = canManage.value
      ? await readSourceUpload(ownerId, props.knowledge.id, props.knowledge.workspaceId)
      : null
    if (!active) return
    if (saved && valid()) restoreUpload(saved)
    await load()
    heading.value?.focus()
  } catch (failure) {
    if (active) handleError(failure)
  } finally {
    busy.value = false
  }
})
onBeforeUnmount(() => {
  active = false
  uploadDialog.value?.close()
  emit('locked', false)
})
</script>
<style scoped>
.source-panel {
  margin-top: 0;
  min-width: 0;
}
.source-workspace-heading,
.source-workspace-content {
  background: #fff;
  border: 1px solid #dbe3f1;
  border-radius: 10px;
  padding: 24px;
  min-width: 0;
}
.source-workspace-heading {
  margin-bottom: 16px;
}
.source-workspace-content > div {
  min-width: 0;
}
.knowledge-summary dl {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin: 24px 0;
}
.knowledge-summary dl > div {
  padding: 16px;
  border: 1px solid #e1e7ef;
  border-radius: 8px;
  background: #f7f9fc;
}
.knowledge-summary dt {
  font-size: 13px;
  color: #52647d;
}
.knowledge-summary dd {
  margin: 8px 0 0;
  font-size: 21px;
}
.knowledge-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 18px 0 0;
  padding-bottom: 14px;
  border-bottom: 1px solid #dbe3f1;
}
.knowledge-tabs button[aria-pressed='true'] {
  background: #3157d5;
  border-color: #3157d5;
  color: white;
}
.upload-disclosure {
  margin-bottom: 20px;
  border: 1px solid #dbe3f1;
  border-radius: 8px;
  padding: 14px 18px;
}
.document-heading {
  margin-bottom: 24px;
}
.document-heading h2 {
  margin: 0 0 10px;
}
.document-heading p {
  margin: 0;
}
.source-workspace-content > div > .resource-toolbar {
  flex-wrap: wrap;
}
.source-workspace-content > div > .resource-toolbar label {
  width: 180px;
  flex: 0 1 180px;
}
.source-panel :deep(.source-batch) {
  min-width: 0;
}
.source-heading {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: 24px;
}
.source-heading > div:first-child {
  min-width: 0;
  flex: 1;
  overflow-wrap: anywhere;
}
.source-heading > .source-actions {
  /* 长名称让正文换行，操作按钮保留完整文字与稳定的关闭入口。 */
  flex: 0 0 auto;
}
.source-upload {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 16px;
  padding: 20px 0;
  border-bottom: 1px solid #dbe3f1;
}
.source-upload label {
  display: grid;
  gap: 8px;
  width: min(360px, 40%);
}
.source-upload p {
  flex-basis: 100%;
  margin: 0;
}
.source-document-table {
  table-layout: fixed;
}
.source-document-table td,
.source-document-table th {
  overflow-wrap: anywhere;
}
.source-file-type {
  display: inline-block;
  padding: 2px 7px;
  margin-bottom: 8px;
  color: #3157d5;
  background: #eef3ff;
  border-radius: 4px;
  font-size: 13px;
}
.source-document-table td > strong {
  display: block;
}
.source-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.source-id {
  overflow-wrap: anywhere;
  max-width: 300px;
}
.source-panel input[type='checkbox'] {
  width: auto;
}
.source-versions {
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid #dbe3f1;
}
.source-versions table {
  /* 原件名和解析诊断可能是长连续文本，固定列宽避免把下载/预览入口挤出工作区。 */
  table-layout: fixed;
}
.source-versions td,
.source-versions th {
  overflow-wrap: anywhere;
}
</style>
