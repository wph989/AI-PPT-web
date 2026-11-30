<template>
  <AiResourceDrawer
    class="ai-provider-editor"
    title-id="provider-editor-title"
    :title="current ? current.name : providerId ? '读取供应商' : '新增供应商'"
    close-label="关闭供应商编辑"
    :busy="busy || panelPending"
    :closable="!guarded"
    :error="error"
    :notice="notice"
    @close="close"
  >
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
        <fieldset class="editor-grid" :disabled="locked || !!current?.deletedAt || !canManage">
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
          <label class="editor-wide"
            >API 根地址<input
              v-model="draft.baseUrl"
              aria-label="API 根地址"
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
          <div class="provider-key-state editor-wide">
            当前凭证：{{ current ? credentialLabels[current.credentialState] : '未配置密钥' }}
            <span v-if="current?.apiKeyHint"> · {{ current.apiKeyHint }}</span>
            <small>更新时间：{{ formatDateTime(current?.apiKeyUpdatedAt) }}</small>
          </div>
          <template v-if="draft.authMode === 'api_key'">
            <label class="editor-wide"
              >{{ keyLabel
              }}<input
                v-model="draft.apiKey"
                :aria-label="keyLabel"
                type="password"
                maxlength="8192"
                autocomplete="new-password"
                :spellcheck="false"
                :disabled="draft.clearApiKey"
              /><small>保存或关闭后立即清空输入；不使用星号占位串作为密钥。</small></label
            >
            <label v-if="current" class="checkbox editor-wide"
              ><input
                v-model="draft.clearApiKey"
                type="checkbox"
                :disabled="!!draft.apiKey"
              />清除当前密钥</label
            >
            <p v-if="draft.clearApiKey" class="design-notice editor-wide">
              保存后新请求无法使用密钥，配置仍会保留。
            </p>
          </template>
          <label v-if="current && current.ownerId === session.me?.user.id" class="editor-wide"
            >共享范围<select v-model="draft.scope">
              <option value="personal">个人空间</option>
              <option v-for="team in shareTeams" :key="team.id" :value="team.id">
                团队 · {{ team.name }}
              </option>
            </select></label
          >
          <p v-else-if="current" class="muted editor-wide">
            团队管理员可以维护配置；只有归属用户可以收回共享。
          </p>
          <p
            v-if="current && draft.scope !== (current.workspaceId ?? 'personal')"
            class="design-notice editor-wide"
          >
            保存后将改变供应商及其模型的使用范围。旧范围的使用资格会立即失效。
          </p>
        </fieldset>
        <div class="editor-actions">
          <ElButton native-type="button" :disabled="guarded" @click="close">取消</ElButton>
          <ElButton
            v-if="canManage"
            :disabled="locked || !!current?.deletedAt || (!!providerId && !etag)"
            :title="providerId && !etag && !locked ? '请先读取当前供应商，再保存' : undefined"
            native-type="submit"
            type="primary"
          >
            {{ current ? '保存供应商' : '创建供应商' }}
          </ElButton>
          <span v-else class="muted">当前仅可查看配置。</span>
        </div>
      </form>
      <template v-if="current && !current.deletedAt">
        <AiResourceTest
          v-if="mode === 'test'"
          :resource="current"
          :workspace-id="workspaceId"
          :actions="actions"
          :blocked="busy || unknown"
          @pending="panelPending = $event"
          @finished="emit('changed')"
        />
        <AiCatalogImport
          v-if="mode === 'catalog'"
          :provider="current"
          :etag="etag"
          :workspace-id="workspaceId"
          :can-manage="canManage"
          :blocked="busy || unknown"
          @pending="panelPending = $event"
          @imported="emit('changed')"
          @refreshed="editor.replace"
        />
        <AiDeleteConfirm
          v-if="mode === 'delete' && canManage"
          noun="供应商"
          :name="current.name"
          title-id="provider-delete-title"
          :impact="current.deletionImpact"
          :ready="!!etag"
          :disabled="locked"
          @confirm="remove"
          @cancel="close"
        >
          将同时停用子模型，保留历史调用。服务器会再次检查引用。
        </AiDeleteConfirm>
      </template>
    </template>
    <div
      v-if="unknown || (providerId && (mode === 'config' || !current || error))"
      class="editor-actions"
    >
      <ElButton :disabled="busy || panelPending" native-type="button" @click="editor.recover">
        {{ recoverLabel }}
      </ElButton>
    </div>
  </AiResourceDrawer>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { ElButton } from 'element-plus'
import type {
  AiProvider,
  AiProviderInput,
  AiProviderPatch,
  AiResourceDeleted,
} from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import { formatDateTime } from '../shared/format'
import { useAiAccess } from './ai-access'
import { credentialLabels, protocols } from './ai-labels'
import AiCatalogImport from './AiCatalogImport.vue'
import AiDeleteConfirm from './AiDeleteConfirm.vue'
import AiResourceDrawer from './AiResourceDrawer.vue'
import AiResourceTest from './AiResourceTest.vue'
import { useResourceEditor } from './resource-editor'

const props = defineProps<{
  mode: 'config' | 'test' | 'catalog' | 'delete'
  providerId: string | null
  workspaceId: string | null
  actions: string[]
}>()
const emit = defineEmits<{ close: []; changed: [] }>()
type Command = { kind: 'create' } | { kind: 'patch'; body: AiProviderPatch } | { kind: 'delete' }

const session = useSession()
const access = useAiAccess(() => props.actions)
// 一次只打开一种模式，测试和目录导入两个子面板不会同时存在：它们的“写入中 / 待核对”共用这一个标记。
const panelPending = ref(false)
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
function assign(provider: AiProvider) {
  Object.assign(draft, {
    name: provider.name,
    protocol: provider.protocol,
    baseUrl: provider.baseUrl,
    authMode: provider.authMode,
    apiKey: '',
    clearApiKey: false,
    enabled: provider.enabled,
    scope: provider.workspaceId ?? 'personal',
  })
}
const path = () => `/ai/providers/${props.providerId}`
const within = (workspaceId: string | null | undefined) => (workspaceId ? { workspaceId } : {})
const fetchProvider = (workspaceId: string | null | undefined) =>
  api.request<AiProvider>(path(), { schema: 'AiProvider', ...within(workspaceId) })
async function readProvider(held: Command | null) {
  try {
    return await fetchProvider(props.workspaceId)
  } catch (failure) {
    // 共享范围的变更可能已经提交，旧范围读不到了：按这次发出的目标范围读同一项资源，不把 404 当成失败。
    if (
      failure instanceof ApiError &&
      failure.status === 404 &&
      held?.kind === 'patch' &&
      held.body.visibility
    )
      return fetchProvider(held.body.workspaceId)
    throw failure
  }
}
/** 资源创建完成，或已经不在打开编辑器时的范围里：清掉密钥输入，通知列表并关闭。 */
function leave() {
  draft.apiKey = ''
  emit('changed')
  emit('close')
}
const editor = useResourceEditor<AiProvider, Command>({
  noun: '供应商',
  read: (held) => (props.providerId ? readProvider(held) : null),
  adopt: assign,
  reread: (provider) =>
    provider.deletedAt
      ? '供应商已删除，历史调用仍保留。'
      : '已读取当前配置，草稿已保留。请比较名称、地址、认证和共享范围后再保存。密钥写入结果无法从脱敏视图确认，核对后可显式重新配置。',
  loaded(provider) {
    if (provider.workspaceId !== props.workspaceId) leave()
    else if (provider.deletedAt) emit('changed')
  },
  occupied: () => panelPending.value,
  texts: {
    unknown: '结果尚未确认。请先核对，保留本次请求内容。',
    conflict: '配置已被修改。请读取当前供应商，草稿会保留。',
    denied: '当前权限不允许核对，原创建结果仍未知。恢复权限后请继续核对原请求。',
  },
  close: () => emit('close'),
})
const { current, etag, busy, unknown, error, notice, locked, guarded, recoverLabel, close } = editor
const canManage = computed(() =>
  current.value ? access.manages(current.value) : access.canManage.value
)
const shareTeams = computed(() =>
  session.workspaces.filter(
    (team) =>
      team.actions.includes('ai.manage') &&
      (!current.value?.workspaceId || team.id === current.value.workspaceId)
  )
)
const keyLabel = computed(() =>
  current.value ? '替换 API 密钥（留空保留）' : 'API 密钥（可稍后配置）'
)

async function save() {
  if (!canManage.value || locked.value) return
  const provider = current.value
  const common = {
    name: draft.name.trim(),
    baseUrl: draft.baseUrl.trim(),
    authMode: draft.authMode,
    enabled: draft.enabled,
    ...(draft.authMode === 'api_key' && draft.apiKey ? { apiKey: draft.apiKey } : {}),
  }
  if (!provider) {
    const body: AiProviderInput = {
      ...common,
      protocol: draft.protocol,
      visibility: props.workspaceId ? 'workspace' : 'private',
      workspaceId: props.workspaceId,
    }
    const idempotencyKey = crypto.randomUUID()
    // 创建没有单独的回执可查：结果未知时带着这同一个键和同一份正文原样重发，不重新生成键，也不重新读取密钥输入。
    await editor.write(
      { kind: 'create' },
      () =>
        api.request<AiProvider>('/ai/providers', {
          method: 'POST',
          body,
          idempotencyKey,
          schema: 'AiProvider',
          ...within(props.workspaceId),
        }),
      leave,
      true
    )
    return
  }
  const version = etag.value
  if (!version || provider.deletedAt) return
  const body: AiProviderPatch = { ...common, ...(draft.clearApiKey ? { clearApiKey: true } : {}) }
  if (draft.scope !== (provider.workspaceId ?? 'personal')) {
    body.visibility = draft.scope === 'personal' ? 'private' : 'workspace'
    body.workspaceId = draft.scope === 'personal' ? null : draft.scope
  }
  await editor.write(
    { kind: 'patch', body },
    () =>
      api.request<AiProvider>(path(), {
        method: 'PATCH',
        body,
        etag: version,
        schema: 'AiProvider',
        ...within(props.workspaceId),
      }),
    (saved) => {
      if (saved.data.workspaceId !== props.workspaceId) {
        leave()
        return
      }
      editor.replace(saved.data, saved.etag)
      assign(saved.data)
      notice.value = '供应商已保存。模型能力测试须单独执行。'
      emit('changed')
    }
  )
}
async function remove() {
  const version = etag.value
  if (!version || !canManage.value || !current.value) return
  await editor.write(
    { kind: 'delete' },
    () =>
      api.request<AiResourceDeleted>(path(), {
        method: 'DELETE',
        etag: version,
        schema: 'AiResourceDeleted',
        ...within(props.workspaceId),
      }),
    () => {
      emit('changed')
      emit('close')
    }
  )
}
onMounted(() => void editor.load(true))
onBeforeUnmount(() => {
  draft.apiKey = ''
})
</script>
<style scoped>
.provider-availability {
  display: grid;
  align-content: start;
  gap: 7px;
  color: #52647d;
  font-size: 15px;
}
.provider-key-state {
  padding: 13px;
  border-radius: 7px;
  background: #f5f7fb;
  font-size: 15px;
}
.provider-key-state small {
  display: block;
  margin-top: 5px;
}
</style>
