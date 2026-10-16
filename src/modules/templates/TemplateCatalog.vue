<template>
  <section class="design-page" aria-labelledby="template-title">
    <header class="design-heading">
      <div>
        <p class="eyebrow">PAGECRAFT / 我的创作空间</p>
        <h1 id="template-title">模板与布局</h1>
        <p class="muted">选择已验证的页面结构，让每一页保持品牌一致。</p>
      </div>
      <button class="primary" :disabled="!canCreate || busy" @click="openCreate">
        ＋ 导入模板
      </button>
    </header>
    <form class="resource-toolbar" @submit.prevent="search">
      <label class="search-field"
        >搜索模板<input v-model="queryDraft" placeholder="按模板名称搜索" :disabled="busy" /></label
      ><button>查询</button><button type="button" :disabled="busy" @click="load()">刷新列表</button>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <table class="design-table">
      <thead>
        <tr>
          <th>模板</th>
          <th>状态</th>
          <th>范围</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in items" :key="item.id">
          <td>
            <strong>{{ item.name }}</strong
            ><small>{{ item.id }}</small>
          </td>
          <td>{{ names[item.status] }}</td>
          <td>{{ item.visibility === 'private' ? '个人' : '团队共享' }}</td>
          <td><button :disabled="detailPending" @click="showVersions(item)">查看版本</button></td>
        </tr>
      </tbody>
    </table>
    <p v-if="!items.length" class="design-empty" role="status">
      {{
        canRead ? (busy ? '正在读取模板…' : '当前暂无可用模板。') : '当前范围没有读取模板的权限。'
      }}
    </p>
    <div class="design-pager">
      <span>已显示 {{ items.length }} 个模板</span
      ><button :disabled="busy || !cursor" @click="load(true)">加载更多</button>
    </div>
    <aside
      v-if="editor"
      class="resource-editor"
      role="region"
      aria-labelledby="template-editor-title"
    >
      <header>
        <h2 id="template-editor-title" ref="heading" tabindex="-1">导入模板</h2>
        <button :disabled="busy || unknown" @click="close">关闭</button>
      </header>
      <form @submit.prevent="create">
        <label
          >模板名称<input
            v-model="draft.name"
            :disabled="busy || unknown"
            required
            maxlength="120" /></label
        ><label
          >模板原件资产ID<input
            v-model="draft.assetId"
            :disabled="busy || unknown"
            required
            placeholder="已验证的模板资产ID" /></label
        ><label
          >页面比例<select v-model="draft.aspectRatio" :disabled="busy || unknown">
            <option value="16:9">16:9</option>
            <option value="4:3">4:3</option>
          </select></label
        ><button class="primary" :disabled="busy || unknown || !canCreate">提交验证</button>
        <button v-if="unknown" type="button" :disabled="busy" @click="sendCreate">
          核对上次请求
        </button>
        <p class="muted">模板原件需先通过上传和隔离验证；服务端验证通过后才会出现在可选模板中。</p>
      </form>
    </aside>
    <aside
      v-if="selected"
      class="resource-editor"
      role="region"
      aria-labelledby="template-version-title"
    >
      <header>
        <h2 id="template-version-title">{{ selected.name }} · 版本</h2>
        <button :disabled="detailPending" @click="selected = null">关闭</button>
      </header>
      <p v-if="versionBusy" role="status">正在读取模板版本…</p>
      <p v-else-if="versionError" class="error" role="alert">{{ versionError }}</p>
      <p v-else-if="!versions.length" role="status">当前暂无模板版本。</p>
      <table v-else class="design-table">
        <thead>
          <tr>
            <th>版本</th>
            <th>状态</th>
            <th>生成就绪</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="version in versions" :key="version.id">
            <td>{{ version.id }}</td>
            <td>{{ versionNames[version.status] }}</td>
            <td>{{ readinessNames[version.generationReadiness.state] }}</td>
            <td>
              <button :disabled="detailPending" @click="detail = version">查看报告与布局</button>
            </td>
          </tr>
        </tbody>
      </table>
      <TemplateVersionDetails
        v-if="detail && !versionBusy && !versionError"
        :key="detail.id"
        :version="detail"
        :can-manage="canManage"
        @updated="updateVersion"
        @pending="detailPending = $event"
      />
    </aside>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import type {
  Accepted,
  Template,
  TemplateInput,
  TemplateList,
  TemplateVersion,
  TemplateVersionList,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import TemplateVersionDetails from './TemplateVersionDetails.vue'
const session = useSession(),
  items = ref<Template[]>([]),
  cursor = ref<string | null>(null),
  query = ref(''),
  queryDraft = ref(''),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  editor = ref(false),
  unknown = ref(false),
  selected = ref<Template | null>(null),
  versions = ref<TemplateVersion[]>([]),
  versionBusy = ref(false),
  versionError = ref(''),
  heading = ref<HTMLElement>()
const detail = ref<TemplateVersion | null>(null)
const detailPending = ref(false)
const versionNames = {
  parsing: '正在解析',
  draft: '待确认',
  validating: '正在验证',
  validated: '验证通过',
  published: '已发布',
  failed: '验证失败',
}
const readinessNames = { preparing: '准备中', ready: '可用于生成', blocked: '需要处理问题' }
const canManage = computed(() => session.me?.personalActions.includes('template.manage') ?? false)
function updateVersion(value: TemplateVersion) {
  versions.value = versions.value.map((version) => (version.id === value.id ? value : version))
  detail.value = value
}
let pending: { key: string; body: TemplateInput } | null = null
let versionRequest = 0
const draft = reactive<TemplateInput>({
  name: '',
  assetId: '',
  aspectRatio: '16:9',
  visibility: 'private',
  workspaceId: null,
})
const canRead = computed(() => session.me?.personalActions.includes('template.read') ?? false),
  canCreate = computed(() => session.me?.personalActions.includes('template.create') ?? false),
  names = { draft: '草稿', published: '已发布', inactive: '已停用' }
async function load(append = false) {
  if (!canRead.value) return
  busy.value = true
  error.value = ''
  try {
    const params = new URLSearchParams({ limit: '20', query: query.value })
    if (append && cursor.value) params.set('cursor', cursor.value)
    const data = (
      await api.request<TemplateList>(`/templates?${params}`, { schema: 'TemplateList' })
    ).data
    items.value = append ? [...items.value, ...data.items] : data.items
    cursor.value = data.nextCursor
  } catch (failure) {
    if (failure instanceof ApiError && [401, 403].includes(failure.status)) items.value = []
    error.value = failure instanceof Error ? failure.message : '模板读取失败'
  } finally {
    busy.value = false
  }
}
function search() {
  query.value = queryDraft.value.trim()
  cursor.value = null
  void load()
}
function openCreate() {
  editor.value = true
  void nextTick(() => heading.value?.focus())
}
function close() {
  if (!busy.value && !unknown.value) editor.value = false
}
async function create() {
  if (busy.value || unknown.value || !canCreate.value) return
  // 冻结键与正文，未知结果核对时不能把后续编辑当成同一请求。
  pending = { key: crypto.randomUUID(), body: { ...draft } }
  await sendCreate()
}
async function sendCreate() {
  if (busy.value || !pending) return
  const wasUnknown = unknown.value
  busy.value = true
  error.value = ''
  try {
    const data = await api.request<Accepted>('/templates', {
      method: 'POST',
      body: pending.body,
      idempotencyKey: pending.key,
      schema: 'Accepted',
    })
    notice.value = `模板已受理验证，任务 ${data.data.taskId}`
    pending = null
    unknown.value = false
    editor.value = false
    await load()
  } catch (failure) {
    unknown.value = wasUnknown || !(failure instanceof ApiError) || failure.status >= 500
    if (!unknown.value) pending = null
    error.value = unknown.value
      ? '模板提交结果尚未确认，请核对上次请求。'
      : failure instanceof Error
        ? failure.message
        : '模板提交失败'
  } finally {
    busy.value = false
  }
}
async function showVersions(item: Template) {
  const request = ++versionRequest
  selected.value = item
  detail.value = null
  versions.value = []
  versionError.value = ''
  versionBusy.value = true
  // 使用请求序号，连同同一模板重复打开时的旧响应也一起隔离。
  try {
    const data = (
      await api.request<TemplateVersionList>(`/templates/${item.id}/versions?limit=20`, {
        schema: 'TemplateVersionList',
      })
    ).data
    if (request === versionRequest && selected.value?.id === item.id) versions.value = data.items
  } catch (failure) {
    if (request === versionRequest && selected.value?.id === item.id)
      versionError.value = failure instanceof Error ? failure.message : '模板版本读取失败'
  } finally {
    if (request === versionRequest) versionBusy.value = false
  }
}
onMounted(() => load())
</script>
<style scoped>
.resource-editor {
  background: #fff;
  border: 1px solid #dbe3f1;
  border-radius: 10px;
  padding: 24px;
  margin-top: 24px;
}
.resource-editor form {
  display: grid;
  gap: 16px;
  max-width: 680px;
}
.resource-editor label {
  display: grid;
  gap: 8px;
}
.resource-editor header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.design-table small {
  display: block;
  overflow-wrap: anywhere;
}
</style>
