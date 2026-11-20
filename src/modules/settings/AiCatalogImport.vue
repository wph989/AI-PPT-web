<template>
  <section class="catalog-section" aria-labelledby="catalog-title">
    <h3 id="catalog-title">拉取模型</h3>
    <p class="muted">
      供应商列表只提供模型标识。先勾选，再明确种类、API
      模式和允许能力；新模型默认停用，不自动绑定。列表不可用时可到模型分区手动登记。
    </p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="design-notice" role="status">{{ notice }}</p>
    <ElButton
      :disabled="blocked || busy || unknown || !provider.enabled"
      @click="read(true)"
      native-type="button"
    >
      {{ busy ? '正在拉取…' : '重新拉取' }}
    </ElButton>
    <div v-if="loaded">
      <p class="muted">
        已拉取 {{ candidates.length }} 个模型。勾选最多 100 个，筛选仅覆盖已拉取列表。
      </p>
      <label class="catalog-filter"
        >筛选已拉取列表<input
          v-model="query"
          :disabled="busy || unknown || blocked"
          placeholder="模型标识或名称"
      /></label>
      <fieldset class="catalog-candidates" :disabled="busy || unknown || blocked || !canManage">
        <label v-for="candidate in filtered" :key="candidate.modelKey" class="catalog-choice">
          <input
            type="checkbox"
            :checked="drafts.has(candidate.modelKey)"
            @change="toggle(candidate)"
          />
          <span
            >{{ candidate.displayName ?? candidate.modelKey
            }}<small v-if="candidate.displayName && candidate.displayName !== candidate.modelKey">{{
              candidate.modelKey
            }}</small></span
          >
        </label>
      </fieldset>
      <p v-if="!filtered.length" role="status">
        {{ candidates.length ? '没有匹配的模型。' : '供应商尚未返回模型。' }}
      </p>
      <LoadMoreButton
        v-if="cursor"
        :disabled="busy || unknown || blocked"
        @click="read(false)"
        native-type="button"
      >
        拉取更多
      </LoadMoreButton>
      <form v-if="canManage && selected.length" @submit.prevent="submit">
        <fieldset :disabled="busy || unknown || blocked">
          <details v-for="draft in selected" :key="draft.modelKey" open class="catalog-config">
            <summary>{{ draft.modelKey }}</summary>
            <label>展示名称<input v-model="draft.displayName" required maxlength="100" /></label>
            <label
              >模型种类<select v-model="draft.kind" required @change="resetKind(draft)">
                <option value="" disabled>请选择，不按名称推断</option>
                <option v-for="(name, kind) in activeKindLabels" :key="kind" :value="kind">
                  {{ name }}
                </option>
              </select></label
            >
            <label
              >API 模式<select v-model="draft.apiMode" required>
                <option value="" disabled>请选择模式</option>
                <option v-for="mode in modes(draft.kind)" :key="mode" :value="mode">
                  {{ mode }}
                </option>
              </select></label
            >
            <div
              class="catalog-capabilities"
              role="group"
              :aria-label="`${draft.modelKey} 允许能力`"
            >
              <label v-for="capability in capabilities(draft.kind)" :key="capability">
                <input v-model="draft.capabilities" type="checkbox" :value="capability" />{{
                  capabilityLabels[capability]
                }}
              </label>
            </div>
            <p class="muted">
              所选能力只登记允许声明，保存不会发起收费测试；参数可在模型分区继续设置。
            </p>
          </details>
          <label class="catalog-choice"
            ><input v-model="confirmed" type="checkbox" />已核对所选模型的种类、API
            模式和允许能力</label
          >
        </fieldset>
        <ElButton
          class="primary"
          :disabled="busy || unknown || blocked || !confirmed || !activeEtag"
          native-type="submit"
          type="primary"
        >
          导入所选模型（默认停用）
        </ElButton>
      </form>
      <p v-if="!canManage" class="muted">当前可拉取模型列表，没有导入权限。</p>
    </div>
    <div v-if="unknown || conflict" class="editor-actions">
      <ElButton
        :disabled="busy || blocked"
        @click="unknown ? replay() : refreshProvider()"
        native-type="button"
      >
        {{ unknown ? '核对原导入结果' : '读取供应商并保留勾选' }}
      </ElButton>
    </div>
  </section>
</template>
<script setup lang="ts">
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { ElButton } from 'element-plus'

import { computed, onMounted, ref, watch } from 'vue'
import { publicValidator } from '@aippt/protocol/validate'
import type {
  AiImportInput,
  AiImportModel,
  AiImportResult,
  AiProvider,
  AiRemoteModel,
  AiRemoteModelList,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { capabilityLabels, activeKindLabels } from './ai-model-view'
const props = defineProps<{
  provider: AiProvider
  etag: string | null
  workspaceId: string | null
  canManage: boolean
  blocked: boolean
}>()
const emit = defineEmits<{
  pending: [boolean]
  imported: []
  refreshed: [AiProvider, string | null]
}>()
type Draft = {
  modelKey: string
  displayName: string
  kind: AiImportModel['kind'] | ''
  apiMode: AiImportModel['apiMode'] | ''
  capabilities: AiImportModel['capabilities']
}
const busy = ref(false),
  unknown = ref(false),
  conflict = ref(false),
  loaded = ref(false),
  error = ref(''),
  notice = ref(''),
  query = ref(''),
  confirmed = ref(false)
const candidates = ref<AiRemoteModel[]>([]),
  cursor = ref<string | null>(null),
  drafts = ref(new Map<string, Draft>()),
  activeEtag = ref(props.etag)
const selected = computed(() => [...drafts.value.values()])
const filtered = computed(() =>
  candidates.value.filter((candidate) =>
    ((candidate.displayName ?? '') + candidate.modelKey)
      .toLowerCase()
      .includes(query.value.trim().toLowerCase())
  )
)
const workspace = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})
let sent: { body: AiImportInput; key: string; etag: string } | null = null
watch([busy, unknown], () => emit('pending', busy.value || unknown.value))
watch(
  () => props.etag,
  (value) => {
    if (!unknown.value) activeEtag.value = value
  }
)
watch(
  drafts,
  () => {
    confirmed.value = false
  },
  { deep: true }
)
function capabilities(kind: Draft['kind']): AiImportModel['capabilities'] {
  return kind === 'language'
    ? ['text_input', 'text_output', 'image_input', 'structured_output', 'tool_calling', 'streaming']
    : kind === 'embedding'
      ? ['text_input', 'embedding']
      : kind === 'rerank'
        ? ['text_input', 'rerank']
        : kind === 'image_generation'
          ? ['text_input', 'image_output']
          : []
}
function modes(kind: Draft['kind']): AiImportModel['apiMode'][] {
  const protocol = props.provider.protocol
  if (protocol === 'anthropic') return kind === 'language' ? ['messages'] : []
  if (protocol === 'gemini')
    return kind === 'language' ? ['generate_content'] : kind === 'embedding' ? ['embeddings'] : []
  if (protocol === 'rerank_http') return kind === 'rerank' ? ['rerank'] : []
  return kind === 'language'
    ? ['responses', 'chat_completions']
    : kind === 'embedding'
      ? ['embeddings']
      : kind === 'image_generation'
        ? ['image_generation']
        : []
}
function resetKind(draft: Draft) {
  draft.apiMode = ''
  draft.capabilities = []
}
function toggle(candidate: AiRemoteModel) {
  if (drafts.value.has(candidate.modelKey)) drafts.value.delete(candidate.modelKey)
  else if (selected.value.length < 100)
    drafts.value.set(candidate.modelKey, {
      modelKey: candidate.modelKey,
      displayName: (candidate.displayName ?? candidate.modelKey).slice(0, 100),
      kind: '',
      apiMode: '',
      capabilities: [],
    })
  else error.value = '一次最多勾选100个模型。'
}
// 列表入口就是拉取动作；打开后直接读取，失败时在同一面板重试。
onMounted(() => {
  void read(true)
})
async function read(first: boolean) {
  if (busy.value || unknown.value || props.blocked) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const params = new URLSearchParams({ limit: '20' })
    if (!first && cursor.value) params.set('cursor', cursor.value)
    const result = await api.request<AiRemoteModelList>(
      `/ai/providers/${props.provider.id}/remote-models?${params}`,
      { schema: 'AiRemoteModelList', ...workspace() }
    )
    if (first) {
      candidates.value = []
      query.value = ''
      // 保留手填配置，但新目录不能沿用上一次确认。
      confirmed.value = false
    }
    candidates.value = [
      ...new Map(
        [...candidates.value, ...result.data.items].map((item) => [item.modelKey, item])
      ).values(),
    ]
    cursor.value = result.data.nextCursor
    loaded.value = true
  } catch (value) {
    error.value = value instanceof Error ? value.message : '拉取模型失败'
  } finally {
    busy.value = false
  }
}
async function refreshProvider() {
  if (busy.value || props.blocked) return
  busy.value = true
  error.value = ''
  try {
    const result = await api.request<AiProvider>(`/ai/providers/${props.provider.id}`, {
      schema: 'AiProvider',
      ...workspace(),
    })
    activeEtag.value = result.etag
    conflict.value = false
    emit('refreshed', result.data, result.etag)
    notice.value = '已读取供应商，勾选和配置保留。请重新核对后再导入。'
    confirmed.value = false
  } catch (value) {
    error.value = value instanceof Error ? value.message : '供应商读取失败'
  } finally {
    busy.value = false
  }
}
async function submit() {
  if (
    busy.value ||
    unknown.value ||
    props.blocked ||
    !props.canManage ||
    !confirmed.value ||
    !activeEtag.value
  )
    return
  const body = {
    models: selected.value.map((draft) => ({ ...draft, capabilities: [...draft.capabilities] })),
  }
  if (publicValidator.check('AiImportInput', body).length) {
    error.value = '请为每个模型明确种类、模式和完整的必需能力。'
    return
  }
  sent = { body: body as AiImportInput, key: crypto.randomUUID(), etag: activeEtag.value }
  await replay()
}
async function replay() {
  if (busy.value || props.blocked || !sent || !props.canManage) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await api.request<AiImportResult>(`/ai/providers/${props.provider.id}/imports`, {
      method: 'POST',
      schema: 'AiImportResult',
      body: sent.body,
      idempotencyKey: sent.key,
      etag: sent.etag,
      ...workspace(),
    })
    notice.value = `已确认导入：新建 ${result.data.created.length} 个停用模型，跳过 ${result.data.skippedModelKeys.length} 个已有标识。未自动绑定。`
    sent = null
    unknown.value = false
    conflict.value = false
    confirmed.value = false
    drafts.value = new Map()
    emit('imported')
  } catch (value) {
    // 代理超时或限流时导入仍可能已提交，核对必须沿用原键、版本和正文。
    if (
      !(value instanceof ApiError) ||
      value.status >= 500 ||
      [408, 429].includes(value.status) ||
      (unknown.value && [401, 403, 404].includes(value.status))
    ) {
      unknown.value = true
      error.value = '导入结果尚未确认。请用原请求核对；权限拒绝不能证明原导入没有提交。'
    } else {
      sent = null
      unknown.value = false
      conflict.value = value.status === 412
      if (conflict.value) {
        activeEtag.value = null
        confirmed.value = false
      }
      error.value = conflict.value
        ? '供应商已修改，勾选和配置保留。读取当前供应商后再确认。'
        : value.message
    }
  } finally {
    busy.value = false
  }
}
</script>
<style scoped>
.catalog-section {
  border-top: 1px solid #e5eaf1;
  padding-top: 20px;
  margin-top: 20px;
}
.catalog-filter,
.catalog-config label {
  display: grid;
  gap: 7px;
  margin: 16px 0;
}
.catalog-section fieldset > .catalog-choice {
  /* 覆盖供应商配置表单的通用纵向label规则，复选框须与对应模型保持在同一行。 */
  display: flex;
  align-items: start;
  gap: 10px;
  margin: 0;
  padding: 12px;
  cursor: pointer;
}
.catalog-choice > input[type='checkbox'] {
  flex: 0 0 18px;
  width: 18px;
  height: 18px;
  margin: 2px 0 0;
}
.catalog-choice > span {
  min-width: 0;
  overflow-wrap: anywhere;
}
.catalog-candidates {
  max-height: min(42vh, 400px);
  overflow: auto;
  padding: 0;
  margin: 16px 0;
  border: 1px solid #dbe3f1;
  border-radius: 8px;
}
.catalog-candidates > label + label {
  border-top: 1px solid #e5eaf1;
}
.catalog-candidates > label:hover,
.catalog-candidates > label:focus-within {
  background: #f4f7fc;
}
.catalog-choice small {
  display: block;
  font-size: 13px;
  margin-top: 5px;
  overflow-wrap: anywhere;
}
.catalog-config {
  padding: 16px;
  border: 1px solid #dbe3f1;
  border-radius: 8px;
  margin: 16px 0;
}
.catalog-config summary {
  overflow-wrap: anywhere;
}
.catalog-capabilities {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
.catalog-capabilities label {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
}
</style>
