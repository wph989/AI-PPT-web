<template>
  <section class="source-panel" aria-labelledby="sources-title" @keydown.esc.stop="close">
    <header class="source-heading">
      <div>
        <h2 id="sources-title" ref="heading" tabindex="-1">{{ knowledge.name }} · 资料</h2>
        <p class="muted">原件与解析版本独立保留，新版失败继续使用旧有效版。</p>
      </div>
      <button :disabled="busy || unknown" @click="close">返回知识库</button>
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
          type="file"
          accept=".txt,.md,.docx,.pptx,.pdf"
          :disabled="busy || unknown || !canManage"
          @change="selectFile"
      /></label>
      <p class="muted">
        支持TXT、Markdown、PDF、DOCX和PPTX结构解析。扫描型PDF暂不执行OCR，会保留待复核状态。
      </p>
      <button class="primary" :disabled="busy || unknown || !canManage || !file || !title.trim()">
        {{ replacing ? '上传新的原件版本' : '上传资料' }}
      </button>
      <button v-if="replacing" type="button" :disabled="busy || unknown" @click="reset">
        取消替换
      </button>
      <p v-if="phase" role="status">{{ phase }}</p>
      <progress
        v-if="busy && uploadTotal"
        :value="uploaded"
        :max="uploadTotal"
        aria-label="上传进度"
      ></progress>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="unknown" class="design-notice">
      上次请求结果尚未确认。保留原请求身份核对后，再开始新的上传。<button
        :disabled="busy"
        @click="reconcile"
      >
        核对上次请求
      </button>
    </p>
    <div class="resource-toolbar">
      <button :disabled="busy || !canRead" @click="load()">刷新资料</button
      ><span class="muted">{{ items.length }} 份已加载资料</span>
    </div>
    <table class="design-table">
      <thead>
        <tr>
          <th v-if="canBatchManage">选择</th>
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
              :disabled="busy || unknown || batchLocked || item.status === 'deleting'"
            />
          </td>
          <td>
            <strong>{{ item.title }}</strong
            ><small>{{ item.assetName }}</small
            ><small v-if="item.failureCode" class="error"
              >{{ item.failureCode }} ·
              {{ item.currentVersionId ? '旧有效版保留' : '未生成有效版' }}</small
            >
          </td>
          <td>
            {{ stateNames[item.status]
            }}<small v-if="item.pendingVersionId"
              >新版{{ item.activeTaskId ? '正在处理' : '处理失败' }}</small
            >
          </td>
          <td>
            <small class="source-id">{{ item.currentVersionId ?? '尚无有效版本' }}</small>
          </td>
          <td class="source-actions">
            <button :disabled="busy" @click="showVersions(item)">查看版本</button
            ><button
              :disabled="
                busy || unknown || !canManage || !!item.activeTaskId || item.status === 'deleting'
              "
              @click="replace(item)"
            >
              替换原件</button
            ><button
              :disabled="busy || unknown || !canManage || item.status === 'deleting'"
              @click="toggle(item)"
            >
              {{ item.enabled === false ? '启用' : '停用' }}
            </button>
          </td>
        </tr>
      </tbody>
    </table>
    <SourceBatchPanel
      v-if="canBatchManage"
      :knowledge="knowledge"
      :selected="selectedSources"
      :can-manage="canBatchManage"
      :can-retry="actions.includes('task.control')"
      :disabled="busy || unknown"
      @locked="batchLocked = $event"
      @completed="batchCompleted"
    />
    <p v-if="!items.length" class="design-empty" role="status">
      {{
        !canRead
          ? '当前没有读取资料的权限。'
          : busy
            ? '正在读取资料…'
            : error
              ? '资料读取失败。'
              : '暂无资料，上传原件后开始整理。'
      }}
    </p>
    <div class="design-pager">
      <button :disabled="busy || !cursor" @click="load(true)">加载更多资料</button>
    </div>
    <section v-if="versionSource" class="source-versions" aria-labelledby="versions-title">
      <header class="source-heading">
        <h3 id="versions-title">{{ versionSource.title }} · 原件版本</h3>
        <button @click="versionSource = null">关闭版本列表</button>
      </header>
      <table class="design-table">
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
              {{ version.state }}{{ version.active ? ' · 当前有效版' : ''
              }}<small v-if="version.failure" class="error">{{ version.failure.code }}</small
              ><small v-for="warning in version.parserSnapshot?.warnings" :key="warning">{{
                warning
              }}</small>
            </td>
            <td>
              <button :disabled="busy || !canDownload" @click="download(version.assetId)">
                下载原件</button
              ><button
                :disabled="busy || !canDownload || !version.parseArtifactAssetId"
                @click="download(version.parseArtifactAssetId!)"
              >
                下载解析产物
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <button :disabled="busy || !versionCursor" @click="moreVersions">加载更多版本</button>
    </section>
    <KnowledgeIndexes :knowledge="knowledge" :can-manage="canManage" />
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import type {
  Accepted,
  DownloadTicket,
  KnowledgeBase,
  SourceDocument,
  SourceInput,
  SourceList,
  SourceVersion,
  SourceVersionList,
  UploadInput,
  UploadSession,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import KnowledgeIndexes from './KnowledgeIndexes.vue'
import SourceBatchPanel from './SourceBatchPanel.vue'
const props = defineProps<{ knowledge: KnowledgeBase; actions: string[]; canManage: boolean }>()
const emit = defineEmits<{ close: []; changed: [] }>()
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
  versions = ref<SourceVersion[]>([]),
  versionCursor = ref<string | null>(null)
const canRead = computed(() => props.actions.includes('source.read')),
  canManage = computed(
    () =>
      props.canManage &&
      ['source.manage', 'asset.create', 'asset.owner', 'asset.read'].every((a) =>
        props.actions.includes(a)
      )
  ),
  canDownload = computed(() => props.actions.includes('asset.download'))
const scope = computed(() =>
  props.knowledge.workspaceId ? { workspaceId: props.knowledge.workspaceId } : {}
)
const selectedIds = ref<string[]>([]),
  batchLocked = ref(false)
const canBatchManage = computed(() => props.canManage && props.actions.includes('source.manage'))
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
let pending: {
  stage: 'create' | 'complete' | 'source'
  key: string
  path: string
  body: unknown
  schema: string
  etag?: string
} | null = null
let uploadId: string | null = null
let assetId: string | null = null
async function load(append = false) {
  if (!canRead.value) {
    items.value = []
    cursor.value = null
    return
  }
  error.value = ''
  try {
    const params = new URLSearchParams({ limit: '20' })
    if (append && cursor.value) params.set('cursor', cursor.value)
    const data = (
      await api.request<SourceList>(`/knowledge-bases/${props.knowledge.id}/documents?${params}`, {
        ...scope.value,
        schema: 'SourceList',
      })
    ).data
    items.value = append ? [...items.value, ...data.items] : data.items
    cursor.value = data.nextCursor
  } catch (failure) {
    handleError(failure)
  }
}
function handleError(failure: unknown) {
  if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
    items.value = []
    versions.value = []
    cursor.value = null
    versionCursor.value = null
  }
  error.value = failure instanceof Error ? failure.message : '资料操作失败'
}
function selectFile(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null
  if (file.value && !title.value) title.value = file.value.name.replace(/\.[^.]+$/, '')
}
function reset() {
  file.value = null
  title.value = ''
  replacing.value = null
  phase.value = ''
  uploaded.value = 0
  uploadTotal.value = 0
  uploadId = null
  assetId = null
}
function postPending() {
  if (!pending) throw new Error('请求身份缺失')
  return api.request<UploadSession | Accepted>(pending.path, {
    ...scope.value,
    method: 'POST',
    body: pending.body,
    idempotencyKey: pending.key,
    schema: pending.schema,
    ...(pending.etag ? { etag: pending.etag } : {}),
  })
}
async function upload() {
  if (!file.value || !canManage.value || unknown.value || busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    if (file.value.size > 268435456)
      throw new Error('原件超出当前页面256MiB上传限制，请缩小文件后重试。')
    phase.value = '计算原件摘要…'
    const bytes = await file.value.arrayBuffer()
    const digest = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      (byte) => byte.toString(16).padStart(2, '0')
    ).join('')
    const nameParts = file.value.name.split('.'),
      ext = nameParts[nameParts.length - 1]?.toLowerCase() ?? ''
    const mimes: Record<string, string> = {
      txt: 'text/plain',
      md: 'text/markdown',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      pdf: 'application/pdf',
    }
    if (!mimes[ext]) throw new Error('不支持的原件格式。')
    const input: UploadInput = {
      purpose: 'source',
      filename: file.value.name,
      mimeType: mimes[ext],
      sizeBytes: bytes.byteLength,
      sha256: digest,
      visibility: props.knowledge.visibility,
      ...(props.knowledge.workspaceId ? { workspaceId: props.knowledge.workspaceId } : {}),
    }
    pending = {
      stage: 'create',
      key: crypto.randomUUID(),
      path: '/uploads',
      body: input,
      schema: 'UploadSession',
    }
    const upload = (await postPending()).data as UploadSession
    uploadId = upload.id
    pending = null
    phase.value = '上传原件分片…'
    uploadTotal.value = bytes.byteLength
    uploaded.value = 0
    const parts: { partNumber: number; etag: string }[] = []
    for (const part of upload.parts) {
      const response = await fetch(part.url, {
        method: 'PUT',
        body: bytes.slice(part.offsetBytes, part.offsetBytes + part.lengthBytes),
        credentials: 'omit',
        redirect: 'error',
      })
      if (!response.ok || !response.headers.get('etag'))
        throw new Error('分片上传失败或存储未提供ETag。请保留原件并重新上传。')
      parts.push({ partNumber: part.partNumber, etag: response.headers.get('etag')! })
      uploaded.value += part.lengthBytes
    }
    pending = {
      stage: 'complete',
      key: crypto.randomUUID(),
      path: `/uploads/${upload.id}/completion`,
      body: { sha256: digest, parts },
      schema: 'Accepted',
    }
    await postPending()
    pending = null
    phase.value = '原件已受理验证。验证通过后点击“核对上次请求”继续登记资料。'
    unknown.value = true
  } catch (failure) {
    // 5xx及无效回执也可能发生在持久受理后，必须保留原请求身份。
    if (pending && (!(failure instanceof ApiError) || failure.status >= 500)) unknown.value = true
    handleError(failure)
  } finally {
    busy.value = false
  }
}
async function reconcile() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (pending) {
      const stage = pending.stage,
        result = (await postPending()).data
      if (stage === 'source') {
        pending = null
        unknown.value = false
        notice.value = '资料解析已受理，刷新列表查看处理结果。'
        reset()
        emit('changed')
        await load()
        return
      }
      if (stage === 'create') {
        uploadId = (result as UploadSession).id
        pending = null
        unknown.value = false
        phase.value = '上传申请已确认。临时分片尚未完成，请重新上传原件。'
        return
      }
      pending = null
    }
    if (!uploadId) throw new Error('缺少上传身份，请重新选择原件。')
    const session = (
      await api.request<UploadSession>(`/uploads/${uploadId}`, {
        ...scope.value,
        schema: 'UploadSession',
      })
    ).data
    if (session.status === 'failed' || session.status === 'expired') {
      unknown.value = false
      throw new Error(session.failure?.message ?? '原件验证失败或上传已到期，请重新上传。')
    }
    if (session.status !== 'ready' || !session.assetId) {
      phase.value = '原件仍在验证，请稍后再次核对。'
      return
    }
    assetId = session.assetId
    const input: SourceInput = { assetId, title: title.value.trim() }
    let etag: string | undefined
    if (replacing.value) {
      const current = await api.request<SourceDocument>(`/source-documents/${replacing.value.id}`, {
        ...scope.value,
        schema: 'SourceDocument',
      })
      if (current.data.revision !== replacing.value.revision) {
        unknown.value = false
        pending = null
        throw new Error('资料在上传期间已更新，请核对当前资料后重新发起替换。原件上传结果已保留。')
      }
      etag = current.etag ?? undefined
    }
    pending = {
      stage: 'source',
      key: crypto.randomUUID(),
      path: replacing.value
        ? `/source-documents/${replacing.value.id}/versions`
        : `/knowledge-bases/${props.knowledge.id}/documents`,
      body: input,
      schema: 'Accepted',
      ...(etag ? { etag } : {}),
    }
    await postPending()
    pending = null
    unknown.value = false
    notice.value = '资料解析已受理，刷新列表查看处理结果。'
    reset()
    emit('changed')
    await load()
  } catch (failure) {
    if (failure instanceof ApiError && failure.status < 500 && pending) {
      pending = null
      unknown.value = false
    }
    handleError(failure)
  } finally {
    busy.value = false
  }
}
function replace(item: SourceDocument) {
  replacing.value = item
  title.value = item.title
  file.value = null
  notice.value = ''
  void nextTick(() => heading.value?.focus())
}
async function toggle(item: SourceDocument) {
  busy.value = true
  error.value = ''
  try {
    const current = await api.request<SourceDocument>(`/source-documents/${item.id}`, {
      ...scope.value,
      schema: 'SourceDocument',
    })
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
    notice.value = item.enabled === false ? '资料已启用。' : '资料已停用，新检索不会选择该资料。'
    emit('changed')
    await load()
  } catch (failure) {
    handleError(failure)
  } finally {
    busy.value = false
  }
}
async function showVersions(item: SourceDocument) {
  versionSource.value = item
  versions.value = []
  versionCursor.value = null
  await moreVersions()
}
async function moreVersions() {
  if (!versionSource.value) return
  busy.value = true
  try {
    const params = new URLSearchParams({ limit: '20' })
    if (versionCursor.value) params.set('cursor', versionCursor.value)
    const data = (
      await api.request<SourceVersionList>(
        `/source-documents/${versionSource.value.id}/versions?${params}`,
        { ...scope.value, schema: 'SourceVersionList' }
      )
    ).data
    versions.value = [...versions.value, ...data.items]
    versionCursor.value = data.nextCursor
  } catch (failure) {
    handleError(failure)
  } finally {
    busy.value = false
  }
}
async function download(id: string) {
  busy.value = true
  try {
    const ticket = (
      await api.request<DownloadTicket>(`/assets/${id}/download`, {
        ...scope.value,
        schema: 'DownloadTicket',
      })
    ).data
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
  if (!busy.value && !unknown.value) emit('close')
}
onMounted(async () => {
  await load()
  heading.value?.focus()
})
</script>
<style scoped>
.source-panel {
  background: white;
  border: 1px solid #dbe3f1;
  border-radius: 10px;
  padding: 28px;
  margin-top: 24px;
}
.source-heading {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: 24px;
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
</style>
