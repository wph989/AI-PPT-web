<template>
  <ElDrawer
    v-model="panelOpen"
    :with-header="false"
    @opened="heading?.focus()"
    :show-close="false"
    :close-on-click-modal="false"
    :before-close="close"
    :append-to-body="false"
    size="min(760px, calc(100vw - 80px))"
    ref="dialog"
    class="ai-provider-editor"
    aria-labelledby="provider-editor-title"
    :aria-busy="busy || catalogPending || testPending"
  >
    <header class="editor-topline">
      <h2 id="provider-editor-title" ref="heading" tabindex="-1">
        {{ current ? current.name : providerId ? '读取供应商' : '新增供应商' }}
      </h2>
      <ElButton
        class="provider-dialog-close"
        aria-label="关闭供应商编辑"
        :disabled="busy || unknown || catalogPending || testPending"
        @click="close"
        native-type="button"
      >
        <span aria-hidden="true">×</span>
      </ElButton>
    </header>
    <div class="provider-dialog-content">
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="notice" class="design-notice" role="status">{{ notice }}</p>
      <details v-if="current && notice">
        <summary>比较当前保存配置</summary>
        <p>
          名称：{{ current.name }}<br />地址：{{ current.baseUrl }}<br />认证：{{
            current.authMode === 'api_key' ? 'API 密钥' : '匿名'
          }}<br />范围：{{ current.workspaceId ?? '个人空间' }}<br />凭证修订：{{
            current.credentialRevision
          }}
          · {{ current.enabled ? '已启用' : '已停用' }}
        </p>
      </details>
      <template v-if="!providerId || current">
        <form v-if="mode === 'config'" @submit.prevent="save">
          <fieldset
            class="provider-form-grid"
            :disabled="
              busy || unknown || catalogPending || testPending || !!current?.deletedAt || !canManage
            "
          >
            <label
              >供应商名称<input v-model="draft.name" required maxlength="100" autocomplete="off"
            /></label>
            <label
              >协议<select v-model="draft.protocol" :disabled="!!current">
                <option v-for="(label, key) in protocols" :key="key" :value="key">
                  {{ label }}
                </option></select
              ><small>创建后不可修改；原生与兼容协议分别登记。</small></label
            >
            <label class="provider-full"
              >API 根地址<input
                aria-label="API 根地址"
                v-model="draft.baseUrl"
                type="url"
                required
                maxlength="2048"
                placeholder="https://api.example.com/v1"
              /><small>适配器追加固定路径；本地 / 内网目标由部署管理员批准。</small></label
            >
            <label
              >认证方式<select v-model="draft.authMode">
                <option value="api_key">API 密钥</option>
                <option value="none">批准的匿名服务</option>
              </select></label
            >
            <div class="provider-availability">
              <span>可用配置</span>
              <label class="checkbox"
                ><input v-model="draft.enabled" type="checkbox" />启用供应商</label
              >
              <small>启用不代表密钥或所有模型已通过测试。</small>
            </div>
            <div class="provider-key-state provider-full">
              当前凭证：{{ current ? credentialLabels[current.credentialState] : '未配置密钥' }}
              <span v-if="current?.apiKeyHint"> · {{ current.apiKeyHint }}</span>
              <small
                >更新时间：{{
                  current?.apiKeyUpdatedAt ? formatTime(current.apiKeyUpdatedAt) : '—'
                }}</small
              >
            </div>
            <template v-if="draft.authMode === 'api_key'">
              <label class="provider-full"
                >{{ current ? '替换 API 密钥（留空保留）' : 'API 密钥（可稍后配置）'
                }}<input
                  v-model="draft.apiKey"
                  :aria-label="current ? '替换 API 密钥（留空保留）' : 'API 密钥（可稍后配置）'"
                  type="password"
                  maxlength="8192"
                  autocomplete="new-password"
                  :spellcheck="false"
                  :disabled="draft.clearApiKey"
                /><small>保存或关闭后立即清空输入；不使用星号占位串作为密钥。</small></label
              >
              <label v-if="current" class="checkbox provider-full"
                ><input
                  v-model="draft.clearApiKey"
                  type="checkbox"
                  :disabled="!!draft.apiKey"
                />清除当前密钥</label
              >
              <p v-if="draft.clearApiKey" class="design-notice provider-full">
                保存后新请求无法使用密钥，配置仍会保留。
              </p>
            </template>
            <label v-if="current && current.ownerId === session.me?.user.id" class="provider-full"
              >共享范围<select v-model="draft.scope" :disabled="!current">
                <option value="personal">个人空间</option>
                <option v-for="team in shareTeams" :key="team.id" :value="team.id">
                  团队 · {{ team.name }}
                </option>
              </select></label
            >
            <p v-else-if="current" class="muted provider-full">
              团队管理员可以维护配置；只有归属用户可以收回共享。
            </p>
            <p
              v-if="current && draft.scope !== (current.workspaceId ?? 'personal')"
              class="design-notice provider-full"
            >
              保存后将改变供应商及其模型的使用范围。旧范围的使用资格会立即失效。
            </p>
          </fieldset>
          <div class="editor-actions">
            <ElButton
              native-type="button"
              :disabled="busy || unknown || catalogPending || testPending"
              @click="close"
            >
              取消
            </ElButton>
            <ElButton
              v-if="canManage"
              class="primary"
              :disabled="
                busy ||
                unknown ||
                catalogPending ||
                testPending ||
                !!current?.deletedAt ||
                (!!providerId && !etag)
              "
              native-type="submit"
              type="primary"
            >
              {{ current ? '保存供应商' : '创建供应商' }}</ElButton><span v-else class="muted"
              >当前仅可查看配置。</span
            >
          </div>
        </form>
        <AiResourceTest
          v-if="current && !current.deletedAt && mode === 'test'"
          :resource="current"
          :workspace-id="workspaceId"
          :actions="actions"
          :blocked="busy || unknown || catalogPending"
          @pending="testPending = $event"
          @finished="emit('changed')"
        />
        <AiCatalogImport
          v-if="current && !current.deletedAt && mode === 'catalog'"
          :provider="current"
          :etag="etag"
          :workspace-id="workspaceId"
          :can-manage="canManage"
          :blocked="busy || unknown || testPending"
          @pending="catalogPending = $event"
          @imported="emit('changed')"
          @refreshed="
            (value, nextEtag) => {
              current = value
              etag = nextEtag
            }
          "
        />
        <div
          v-if="current && canManage && !current.deletedAt && mode === 'delete'"
          class="delete-section"
        >
          <h3>删除供应商</h3>
          <p class="muted">将同时停用子模型，保留历史调用。服务器会再次检查引用。</p>
          <p v-if="current.deletionImpact" class="muted">
            可见引用：{{ current.deletionImpact.bindingCount }} 个功能绑定、{{
              current.deletionImpact.indexCount
            }}
            个索引。
          </p>
          <ul v-if="current.deletionImpact?.references.length">
            <li v-for="(reference, index) in current.deletionImpact.references" :key="index">
              {{ reference.kind === 'index' ? '索引' : '功能绑定' }} · {{ reference.label }}
            </li>
          </ul>
          <ElButton
            :disabled="busy || unknown || catalogPending || testPending || !etag"
            @click="confirmDelete = true"
            native-type="button"
          >
            删除供应商
          </ElButton>
          <div
            v-if="confirmDelete"
            class="delete-confirm"
            role="group"
            aria-labelledby="provider-delete-title"
          >
            <h3 id="provider-delete-title">确认删除 {{ current.name }}？</h3>
            <p>未展示的其他授权范围引用也可能阻止删除。</p>
            <ElButton
              :disabled="busy || unknown || catalogPending || testPending"
              @click="remove"
              native-type="button"
            >
              确认删除供应商</ElButton
            ><ElButton
              :disabled="busy || unknown || catalogPending || testPending"
              @click="confirmDelete = false"
              native-type="button"
            >
              返回编辑
            </ElButton>
          </div>
        </div>
      </template>
      <div class="editor-actions">
        <ElButton
          v-if="unknown || (providerId && (mode === 'config' || !current || error))"
          :disabled="busy || catalogPending || testPending"
          @click="recover"
          native-type="button"
        >
          {{
            unknown
              ? sent?.kind === 'create'
                ? '核对创建结果'
                : '核对变更结果'
              : '读取当前供应商并保留草稿'
          }}
        </ElButton>
      </div>
    </div>
  </ElDrawer>
</template>
<script setup lang="ts">
import { ElDrawer, ElButton } from 'element-plus'
const panelOpen = ref(true)

import AiCatalogImport from './AiCatalogImport.vue'
import AiResourceTest from './AiResourceTest.vue'
import {
  computed,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue'
import type {
  AiProvider,
  AiProviderInput,
  AiProviderPatch,
  AiResourceDeleted,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import { credentialLabels, protocols, formatTime } from './ai-provider-view'
const props = defineProps<{
  mode: 'config' | 'test' | 'catalog' | 'delete'
  providerId: string | null
  workspaceId: string | null
  actions: string[]
}>()
const emit = defineEmits<{ close: []; changed: []; pending: [boolean] }>()
const session = useSession()
const current = ref<AiProvider | null>(null),
  etag = ref<string | null>(null),
  dialog = ref<InstanceType<typeof ElDrawer>>(),
  heading = ref<HTMLElement>()
const catalogPending = ref(false)
const testPending = ref(false)
const busy = ref(false),
  unknown = ref(false),
  error = ref(''),
  notice = ref(''),
  confirmDelete = ref(false)
const draft = reactive({
  name: '',
  protocol: 'openai_compatible' as AiProviderInput['protocol'],
  baseUrl: '',
  authMode: 'api_key' as AiProviderInput['authMode'],
  apiKey: '',
  clearApiKey: false,
  enabled: true,
  scope: props.workspaceId ?? 'personal',
})
const canManage = computed(
  () =>
    props.actions.includes('ai.manage') &&
    (!current.value ||
      current.value.ownerId === session.me?.user.id ||
      (current.value.visibility === 'workspace' &&
        [
          'workspace.read',
          'workspace.manage',
          'workspace.members.manage',
          'workspace.roles.assign',
        ].every((action) => props.actions.includes(action))))
)
const shareTeams = computed(() =>
  session.workspaces.filter(
    (team) =>
      team.actions.includes('ai.manage') &&
      (!current.value?.workspaceId || team.id === current.value.workspaceId)
  )
)
let sent:
  | { kind: 'create'; body: AiProviderInput; key: string }
  | { kind: 'patch'; body: AiProviderPatch }
  | { kind: 'delete' }
  | null = null
watch([busy, unknown, catalogPending, testPending], () =>
  emit('pending', busy.value || unknown.value || catalogPending.value || testPending.value)
)
function close() {
  if (!busy.value && !unknown.value && !catalogPending.value && !testPending.value) emit('close')
}
function assign(value: AiProvider) {
  Object.assign(draft, {
    name: value.name,
    protocol: value.protocol,
    baseUrl: value.baseUrl,
    authMode: value.authMode,
    apiKey: '',
    clearApiKey: false,
    enabled: value.enabled,
    scope: value.workspaceId ?? 'personal',
  })
}
function failure(value: unknown) {
  // 超时/限流不能证明创建或修改未提交，保留原请求以便核对，避免换键重复创建。
  if (!(value instanceof ApiError) || value.status >= 500 || [408, 429].includes(value.status)) {
    unknown.value = true
    error.value = '结果尚未确认。请先核对，保留本次请求内容。'
  } else {
    // 未知创建的重放被当前权限拒绝，不能据此证明原请求没有提交，也不能丢弃原键。
    if (unknown.value && sent?.kind === 'create' && [401, 403, 404].includes(value.status)) {
      error.value = '当前权限不允许核对，原创建结果仍未知。恢复权限后请继续核对原请求。'
      return
    }
    unknown.value = false
    error.value =
      value.status === 412 ? '配置已被修改。请读取当前供应商，草稿会保留。' : value.message
    if ([403, 412].includes(value.status)) etag.value = null
    sent = null
  }
}
async function load(initial: boolean) {
  if (busy.value || catalogPending.value || !props.providerId) return
  busy.value = true
  error.value = ''
  try {
    let result
    try {
      result = await api.request<AiProvider>(`/ai/providers/${props.providerId}`, {
        schema: 'AiProvider',
        ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
      })
    } catch (value) {
      // 共享变更可能已提交而旧范围已不可读；只按本次发送的目标范围核对同一资源，不把404当作失败。
      if (
        !(value instanceof ApiError) ||
        value.status !== 404 ||
        sent?.kind !== 'patch' ||
        !sent.body.visibility
      )
        throw value
      result = await api.request<AiProvider>(`/ai/providers/${props.providerId}`, {
        schema: 'AiProvider',
        ...(sent.body.workspaceId ? { workspaceId: sent.body.workspaceId } : {}),
      })
    }
    // 首次读取失败后尚无用户草稿；第一次成功重试必须从保存配置初始化。
    const initializeDraft = initial || current.value === null
    current.value = result.data
    etag.value = result.etag
    if (initializeDraft) assign(result.data)
    else
      notice.value = result.data.deletedAt
        ? '供应商已删除，历史调用仍保留。'
        : '已读取当前配置，草稿已保留。请比较名称、地址、认证和共享范围后再保存。密钥写入结果无法从脱敏视图确认，核对后可显式重新配置。'
    unknown.value = false
    sent = null
    confirmDelete.value = false
    if (result.data.workspaceId !== props.workspaceId) {
      draft.apiKey = ''
      emit('changed')
      emit('close')
    }
    if (result.data.deletedAt) emit('changed')
  } catch (value) {
    error.value = value instanceof Error ? value.message : '配置读取失败'
  } finally {
    busy.value = false
  }
}
async function recover() {
  if (busy.value || catalogPending.value) return
  // 创建没有独立回执端点，使用完全相同的主体/范围/键/正文重放；不重新生成密钥或请求键。
  if (unknown.value && sent?.kind === 'create') await sendCreate(sent)
  else await load(false)
}
async function sendCreate(command: Extract<NonNullable<typeof sent>, { kind: 'create' }>) {
  busy.value = true
  error.value = ''
  try {
    await api.request<AiProvider>('/ai/providers', {
      method: 'POST',
      body: command.body,
      idempotencyKey: command.key,
      schema: 'AiProvider',
      ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
    })
    unknown.value = false
    draft.apiKey = ''
    sent = null
    emit('changed')
    emit('close')
  } catch (value) {
    failure(value)
  } finally {
    busy.value = false
  }
}
async function save() {
  if (busy.value || unknown.value || catalogPending.value || testPending.value || !canManage.value)
    return
  const key = draft.apiKey || undefined
  if (!current.value) {
    sent = {
      kind: 'create',
      key: crypto.randomUUID(),
      body: {
        name: draft.name.trim(),
        protocol: draft.protocol,
        baseUrl: draft.baseUrl.trim(),
        authMode: draft.authMode,
        enabled: draft.enabled,
        ...(draft.authMode === 'api_key' && key ? { apiKey: key } : {}),
        visibility: props.workspaceId ? 'workspace' : 'private',
        workspaceId: props.workspaceId,
      },
    }
    await sendCreate(sent)
    return
  }
  if (!etag.value || current.value.deletedAt) return
  const body: AiProviderPatch = {
    name: draft.name.trim(),
    baseUrl: draft.baseUrl.trim(),
    authMode: draft.authMode,
    enabled: draft.enabled,
    ...(draft.authMode === 'api_key' && key ? { apiKey: key } : {}),
    ...(draft.clearApiKey ? { clearApiKey: true } : {}),
  }
  if (draft.scope !== (current.value.workspaceId ?? 'personal')) {
    body.visibility = draft.scope === 'personal' ? 'private' : 'workspace'
    body.workspaceId = draft.scope === 'personal' ? null : draft.scope
  }
  busy.value = true
  error.value = ''
  notice.value = ''
  sent = { kind: 'patch', body }
  try {
    const result = await api.request<AiProvider>(`/ai/providers/${props.providerId}`, {
      method: 'PATCH',
      body,
      etag: etag.value,
      schema: 'AiProvider',
      ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
    })
    unknown.value = false
    sent = null
    emit('changed')
    if (result.data.workspaceId !== props.workspaceId) {
      draft.apiKey = ''
      emit('close')
    } else {
      current.value = result.data
      etag.value = result.etag
      assign(result.data)
      notice.value = '供应商已保存。模型能力测试须单独执行。'
    }
  } catch (value) {
    failure(value)
  } finally {
    busy.value = false
  }
}
async function remove() {
  if (
    busy.value ||
    unknown.value ||
    catalogPending.value ||
    !etag.value ||
    !canManage.value ||
    !current.value
  )
    return
  busy.value = true
  error.value = ''
  sent = { kind: 'delete' }
  try {
    await api.request<AiResourceDeleted>(`/ai/providers/${props.providerId}`, {
      method: 'DELETE',
      etag: etag.value,
      schema: 'AiResourceDeleted',
      ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
    })
    sent = null
    emit('changed')
    emit('close')
  } catch (value) {
    failure(value)
  } finally {
    busy.value = false
  }
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (busy.value || unknown.value || catalogPending.value || testPending.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onMounted(async () => {
  window.addEventListener('beforeunload', beforeUnload)
  await nextTick()
  panelOpen.value = true
  heading.value?.focus()
  await load(true)
})
// 原生模态框隔离背景焦点；缓存页面隐藏时退出顶层，重新进入后继续核对原请求。
onDeactivated(() => (panelOpen.value = false))
onActivated(() => {
  panelOpen.value = true
})
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', beforeUnload)
  draft.apiKey = ''
  sent = null
})
</script>
