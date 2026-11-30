<template>
  <section class="catalog-section" aria-labelledby="catalog-title">
    <h3 id="catalog-title">拉取模型</h3>
    <p class="muted">
      供应商列表只提供模型标识。先勾选，再明确种类、API
      模式和允许能力；新模型默认停用，不自动绑定。列表不可用时可到模型分区手动登记。
    </p>
    <p v-if="error || pullError" class="error" role="alert">{{ error || pullError }}</p>
    <p v-if="notice" class="design-notice" role="status">{{ notice }}</p>
    <p v-if="!provider.enabled" class="muted">供应商已停用，启用并保存后才能拉取模型。</p>
    <ElButton
      :disabled="halted || !provider.enabled"
      :title="blocked ? '供应商配置正在保存或等待核对，完成后才能拉取' : undefined"
      native-type="button"
      @click="pull"
    >
      {{ pulling ? '正在拉取…' : loaded ? '重新拉取' : '拉取模型' }}
    </ElButton>
    <div v-if="loaded">
      <p class="muted">
        已拉取 {{ candidates.length }} 个模型。勾选最多 100 个，筛选仅覆盖已拉取列表。
      </p>
      <label class="catalog-filter"
        >筛选已拉取列表<input v-model="query" :disabled="halted" placeholder="模型标识或名称"
      /></label>
      <fieldset class="catalog-candidates" :disabled="halted || !canManage">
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
      <LoadMoreButton v-if="cursor" :disabled="halted" @click="more">拉取更多</LoadMoreButton>
      <form v-if="canManage && selected.length" @submit.prevent="submit">
        <fieldset :disabled="halted">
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
                <option
                  v-for="mode in importModesFor(provider.protocol, draft.kind)"
                  :key="mode"
                  :value="mode"
                >
                  {{ mode }}
                </option>
              </select></label
            >
            <div
              class="catalog-capabilities"
              role="group"
              :aria-label="`${draft.modelKey} 允许能力`"
            >
              <label v-for="capability in importCapabilities(draft.kind)" :key="capability">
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
          :disabled="halted || !confirmed || !activeEtag"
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
        native-type="button"
        @click="unknown ? replay() : refreshProvider()"
      >
        {{ unknown ? '核对原导入结果' : '读取供应商并保留勾选' }}
      </ElButton>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ElButton } from 'element-plus'
import { publicValidator } from '@aippt/protocol/validate'
import type {
  AiImportInput,
  AiImportModel,
  AiImportResult,
  AiProvider,
  AiRemoteModel,
  AiRemoteModelList,
} from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { activeKindLabels, capabilityLabels } from './ai-labels'
import { importCapabilities, importModesFor } from './ai-model-kinds'
import { useGuardedWrite } from './guarded-write'

const props = defineProps<{
  provider: AiProvider
  etag: string | null
  workspaceId: string | null
  canManage: boolean
  /** 宿主的配置正在保存或待核对：期间不拉取也不导入。 */
  blocked: boolean
}>()
const emit = defineEmits<{
  /** 导入请求在途或结果待核对：宿主据此锁住关闭。拉取目录、重读供应商是只读请求，不算。 */
  pending: [boolean]
  imported: []
  refreshed: [AiProvider, string | null]
}>()
interface Draft {
  modelKey: string
  displayName: string
  kind: AiImportModel['kind'] | ''
  apiMode: AiImportModel['apiMode'] | ''
  capabilities: AiImportModel['capabilities']
}
interface ImportCommand {
  body: AiImportInput
  key: string
  etag: string
}

const unknownText = '导入结果尚未确认。请用原请求核对；权限拒绝不能证明原导入没有提交。'
// 代理超时或限流时导入仍可能已经提交：核对沿用原来的键、版本和正文。
const writes = useGuardedWrite<ImportCommand>({
  unknown: unknownText,
  conflict: '供应商已修改，勾选和配置保留。读取当前供应商后再确认。',
  denied: unknownText,
})
const { saving: importing, unknown, error } = writes
const refreshing = ref(false),
  conflict = ref(false),
  loaded = ref(false),
  notice = ref(''),
  query = ref(''),
  confirmed = ref(false)
const drafts = ref(new Map<string, Draft>()),
  activeEtag = ref(props.etag)
const scope = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})
const {
  items: candidates,
  busy: pulling,
  error: pullError,
  nextCursor: cursor,
  reload,
  more: readMore,
} = useAppendList<AiRemoteModel>({
  canRead: () => true,
  key: (candidate) => candidate.modelKey,
  failureText: '拉取模型失败',
  async read(after) {
    const params = new URLSearchParams({ limit: '20' })
    if (after) params.set('cursor', after)
    return (
      await api.request<AiRemoteModelList>(
        `/ai/providers/${props.provider.id}/remote-models?${params}`,
        { schema: 'AiRemoteModelList', ...scope() }
      )
    ).data
  },
})
const busy = computed(() => pulling.value || refreshing.value || importing.value)
/** 此刻不能操作目录和勾选：有请求在途、导入结果待核对，或宿主占用。 */
const halted = computed(() => busy.value || unknown.value || props.blocked)
const selected = computed(() => [...drafts.value.values()])
const filtered = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return candidates.value.filter((candidate) =>
    ((candidate.displayName ?? '') + candidate.modelKey).toLowerCase().includes(keyword)
  )
})
watch([importing, unknown], () => emit('pending', importing.value || unknown.value))
watch(
  () => props.etag,
  (value) => {
    if (!unknown.value) activeEtag.value = value
  }
)
// 勾选或配置一有改动，上一次的“已核对”就不再成立。
watch(
  drafts,
  () => {
    confirmed.value = false
  },
  { deep: true }
)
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
async function pull() {
  if (halted.value) return
  error.value = ''
  notice.value = ''
  await reload()
  if (pullError.value) return
  loaded.value = true
  query.value = ''
  // 手填的配置保留，但新目录不能沿用上一次确认。
  confirmed.value = false
}
async function more() {
  if (halted.value) return
  error.value = ''
  notice.value = ''
  await readMore()
}
async function refreshProvider() {
  if (busy.value || props.blocked) return
  refreshing.value = true
  error.value = ''
  pullError.value = ''
  try {
    const saved = await api.request<AiProvider>(`/ai/providers/${props.provider.id}`, {
      schema: 'AiProvider',
      ...scope(),
    })
    activeEtag.value = saved.etag
    conflict.value = false
    emit('refreshed', saved.data, saved.etag)
    notice.value = '已读取供应商，勾选和配置保留。请重新核对后再导入。'
    confirmed.value = false
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '供应商读取失败'
  } finally {
    refreshing.value = false
  }
}
async function send(command: ImportCommand) {
  if (busy.value || props.blocked || !props.canManage) return
  notice.value = ''
  pullError.value = ''
  const outcome = await writes.send(
    command,
    () =>
      api.request<AiImportResult>(`/ai/providers/${props.provider.id}/imports`, {
        method: 'POST',
        schema: 'AiImportResult',
        body: command.body,
        idempotencyKey: command.key,
        etag: command.etag,
        ...scope(),
      }),
    true
  )
  if (outcome.state === 'done') {
    const { created, skippedModelKeys } = outcome.result.data
    notice.value = `已确认导入：新建 ${created.length} 个停用模型，跳过 ${skippedModelKeys.length} 个已有标识。未自动绑定。`
    conflict.value = false
    confirmed.value = false
    drafts.value = new Map()
    emit('imported')
  } else if (outcome.state === 'rejected') {
    conflict.value = outcome.status === 412
    if (conflict.value) {
      activeEtag.value = null
      confirmed.value = false
    }
  }
}
async function submit() {
  if (halted.value || !props.canManage || !confirmed.value || !activeEtag.value) return
  const body = {
    models: selected.value.map((draft) => ({ ...draft, capabilities: [...draft.capabilities] })),
  }
  if (publicValidator.check('AiImportInput', body).length) {
    error.value = '请为每个模型明确种类、模式和完整的必需能力。'
    return
  }
  await send({ body: body as AiImportInput, key: crypto.randomUUID(), etag: activeEtag.value })
}
async function replay() {
  const held = writes.pending.value
  if (held) await send(held)
}
// 列表里的入口就是拉取动作：打开后直接读取，失败时在同一面板重试。停用的供应商服务端不允许拉取，不发请求。
onMounted(() => {
  if (props.provider.enabled) void pull()
})
</script>
<style scoped>
.catalog-section {
  border-top: 1px solid var(--ui-border);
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
  /* 覆盖编辑表单通用的纵向 label 规则：复选框须与对应模型保持在同一行。 */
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
  border: 1px solid var(--ui-border);
  border-radius: 8px;
}
.catalog-candidates > label + label {
  border-top: 1px solid var(--ui-border);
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
  border: 1px solid var(--ui-border);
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
