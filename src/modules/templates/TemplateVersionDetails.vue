<template>
  <article class="version-details" aria-labelledby="version-detail-title">
    <header>
      <h3 id="version-detail-title">版本解析与验证</h3>
      <button :disabled="busy" @click="reload">刷新状态</button>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!current.parserSnapshot" role="status">
      原件尚未完成解析，完成后可查看布局和对象报告。
    </p>
    <template v-else>
      <dl class="version-facts">
        <div>
          <dt>解析器</dt>
          <dd>{{ current.parserSnapshot.parserId }}</dd>
        </div>
        <div>
          <dt>待解决问题</dt>
          <dd>{{ current.blockingIssueCount }} 项</dd>
        </div>
        <div>
          <dt>已确认布局</dt>
          <dd>
            {{ current.mapping?.layouts.filter((layout) => layout.confirmed).length ?? 0 }} 个
          </dd>
        </div>
      </dl>
      <ul v-if="current.generationReadiness.issues.length" class="version-issues">
        <li v-for="(issue, index) in current.generationReadiness.issues" :key="index">
          {{ issue.message }}
        </li>
      </ul>
      <p v-else-if="current.generationReadiness.state !== 'ready'">
        生成准备尚未完成，请查看验证结果。
      </p>
      <details v-if="current.capabilityReport">
        <summary>查看对象检查报告</summary>
        <ul>
          <li v-for="(issue, index) in current.capabilityReport.issues" :key="index">
            {{ issue.message
            }}<small v-if="issue.sourcePart">来源部件：{{ issue.sourcePart }}</small>
          </li>
        </ul>
      </details>
      <form v-if="canManage && mapping" @submit.prevent="saveMapping">
        <fieldset :disabled="busy || !!pending || previewPending || !editable">
          <legend>布局与文字容量</legend>
          <p v-if="!mapping.layouts.length">原件未包含可编辑槽位布局，当前无法用于生成。</p>
          <div
            v-for="(layout, index) in mapping.layouts"
            :key="layout.layoutId"
            class="layout-mapping"
          >
            <label class="confirm-layout"
              ><input v-model="layout.confirmed" type="checkbox" />确认布局
              {{ index + 1 }} 的槽位语义</label
            >
            <p class="muted">{{ layout.layoutId }}</p>
            <div v-for="(slot, slotIndex) in layout.slots" :key="slot.objectId" class="slot-fields">
              <label
                >槽位 {{ slotIndex + 1 }} 用途<select v-model="slot.semantic">
                  <option v-for="(label, key) in semantics" :key="key" :value="key">
                    {{ label }}
                  </option>
                </select></label
              >
              <label
                >最大字数<input
                  v-model.number="slot.maxCharacters"
                  type="number"
                  min="0"
                  max="100000"
                  required
              /></label>
              <label
                >最小字号（pt）<input
                  v-model.number="slot.minFontSizePt"
                  type="number"
                  min="1"
                  max="400"
                  step="0.5"
                  required
              /></label>
              <label class="confirm-layout"
                ><input v-model="slot.fixed" type="checkbox" />固定内容</label
              >
            </div>
          </div>
        </fieldset>
        <button
          class="primary"
          :disabled="busy || !!pending || previewPending || !editable || !mapping.layouts.length"
        >
          保存布局确认
        </button>
      </form>
    </template>
    <button
      v-if="current.parserSnapshot && current.status !== 'validating'"
      class="preview-trigger"
      :disabled="busy || !!pending"
      @click="showPreview = !showPreview"
    >
      {{ showPreview ? '收起实际预览' : '实际预览与容量核验' }}
    </button>
    <TemplatePreviewPanel
      v-if="showPreview"
      :key="`${current.id}:${current.revision}`"
      :version="current"
      :can-manage="canManage"
      :workspace-id="workspaceId"
      :actions="actions"
      @updated="update"
      @pending="setPreviewPending"
      @denied="emit('denied')"
    />
    <div class="version-actions" v-if="canManage">
      <button :disabled="busy || !!pending || previewPending || !editable" @click="validate">
        验证当前版本
      </button>
      <button v-if="pending" :disabled="busy" @click="reconcile">核对上次操作</button>
      <button
        :disabled="
          busy ||
          !!pending ||
          previewPending ||
          current.status !== 'validated' ||
          current.generationReadiness.state !== 'ready' ||
          !current.validationId
        "
        @click="publish"
      >
        发布版本
      </button>
    </div>
    <p v-if="current.status === 'validating'" role="status">验证进行中，刷新状态可读取最新报告。</p>
    <p v-if="validation" role="status">
      {{ validationNames[validation.status] }}：{{ validation.blockingIssueCount }} 项阻断问题。
    </p>
  </article>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type {
  Accepted,
  TemplateMapping,
  TemplateValidation,
  TemplateValidationInput,
  TemplateVersion,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import TemplatePreviewPanel from './TemplatePreviewPanel.vue'
const showPreview = ref(false),
  previewPending = ref(false)
const props = defineProps<{
  version: TemplateVersion
  canManage: boolean
  workspaceId?: string
  actions: string[]
}>()
const workspaceId = props.workspaceId
let active = true
onBeforeUnmount(() => {
  active = false
})
const emit = defineEmits<{ updated: [TemplateVersion]; pending: [boolean]; denied: [] }>()
function setPreviewPending(value: boolean) {
  previewPending.value = value
  emit('pending', !!pending.value || value)
}
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
const current = ref(props.version),
  mapping = ref<TemplateMapping | null>(
    props.version.mapping ? clone(props.version.mapping) : null
  ),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  validation = ref<TemplateValidation | null>(null)
type Pending = {
  kind: 'mapping' | 'validation' | 'publish'
  body: TemplateMapping | TemplateValidationInput | { validationId: string }
  key: string
  etag: string
}
const pending = ref<Pending | null>(null)
watch(pending, (value) => emit('pending', !!value || previewPending.value))
const editable = computed(() => ['draft', 'failed', 'validated'].includes(current.value.status))
const semantics = {
  title: '标题',
  body: '正文',
  image: '图片',
  table: '表格',
  chart: '图表',
  decoration: '装饰',
}
const validationNames = {
  queued: '验证排队中',
  running: '正在验证',
  passed: '验证通过',
  blocked: '验证未通过',
  failed: '验证失败',
}
function update(value: TemplateVersion, preserveDraft = false) {
  if (!active) return
  current.value = value
  if (!preserveDraft) mapping.value = value.mapping ? clone(value.mapping) : null
  emit('updated', value)
}
async function reload() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const value = (
      await api.request<TemplateVersion>(`/template-versions/${current.value.id}`, {
        schema: 'TemplateVersion',
        workspaceId,
      })
    ).data
    update(value, !!pending.value)
    if (value.validationId)
      validation.value = (
        await api.request<TemplateValidation>(`/template-validations/${value.validationId}`, {
          schema: 'TemplateValidation',
          workspaceId,
        })
      ).data
  } catch (failure) {
    if (active && failure instanceof ApiError && [401, 403, 404].includes(failure.status))
      emit('denied')
    error.value = failure instanceof Error ? failure.message : '版本读取失败'
  } finally {
    busy.value = false
  }
}
function command(kind: Pending['kind'], body: Pending['body']) {
  if (busy.value || pending.value || !props.canManage) return
  pending.value = {
    kind,
    body: clone(body),
    key: crypto.randomUUID(),
    etag: `"${current.value.revision}"`,
  }
  void reconcile()
}
function saveMapping() {
  if (mapping.value) command('mapping', mapping.value)
}
function validate() {
  if (!current.value.mappingHash) {
    error.value = '请先刷新读取当前映射摘要。'
    return
  }
  command('validation', {
    sampleSet: 'all_supported_objects',
    expectedRevision: current.value.revision,
    expectedMappingHash: current.value.mappingHash,
  })
}
function publish() {
  if (current.value.validationId) command('publish', { validationId: current.value.validationId })
}
async function reconcile() {
  const operation = pending.value
  if (busy.value || !operation || !props.canManage) return
  busy.value = true
  error.value = ''
  try {
    const id = current.value.id
    if (operation.kind === 'validation') {
      const accepted = (
        await api.request<Accepted>(`/template-versions/${id}/validations`, {
          method: 'POST',
          body: operation.body,
          etag: operation.etag,
          idempotencyKey: operation.key,
          schema: 'Accepted',
          workspaceId,
        })
      ).data
      notice.value = `验证已受理，任务 ${accepted.taskId}`
    } else {
      // 结果不明时先核对当前状态；已生效的映射或发布不再用旧修订重复写入。
      const latest = (
        await api.request<TemplateVersion>(`/template-versions/${id}`, {
          schema: 'TemplateVersion',
          workspaceId,
        })
      ).data
      const applied =
        operation.kind === 'mapping'
          ? JSON.stringify(latest.mapping) === JSON.stringify(operation.body)
          : latest.status === 'published' &&
            latest.validationId === (operation.body as { validationId: string }).validationId
      if (applied) update(latest)
      else
        update(
          (
            await api.request<TemplateVersion>(
              `/template-versions/${id}/${operation.kind === 'mapping' ? 'mapping' : 'publication'}`,
              {
                method: operation.kind === 'mapping' ? 'PATCH' : 'POST',
                body: operation.body,
                etag: operation.etag,
                idempotencyKey: operation.key,
                schema: 'TemplateVersion',
                workspaceId,
              }
            )
          ).data
        )
      notice.value = operation.kind === 'mapping' ? '布局确认已保存，请重新验证。' : '版本已发布。'
    }
    pending.value = null
  } catch (failure) {
    if (active && failure instanceof ApiError && [401, 403, 404].includes(failure.status))
      emit('denied')
    const uncertain = !(failure instanceof ApiError) || failure.status >= 500
    error.value = uncertain
      ? '操作结果尚未确认，请核对上次操作。'
      : failure instanceof Error
        ? failure.message
        : '操作失败'
    if (!uncertain && !(failure instanceof ApiError && [401, 403].includes(failure.status)))
      pending.value = null
  } finally {
    busy.value = false
  }
}
</script>
<style scoped>
.version-details {
  margin-top: 24px;
  border-top: 1px solid #dbe3f1;
  padding-top: 24px;
}
.version-details header,
.version-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.version-actions {
  justify-content: flex-start;
  margin-top: 20px;
}
.preview-trigger {
  margin-top: 16px;
}
.version-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 32px;
}
.version-facts dt {
  color: #556174;
  font-size: 15px;
}
.version-facts dd {
  margin: 6px 0 0;
}
.version-issues {
  background: #fff8eb;
  border: 1px solid #eed7ac;
  border-radius: 8px;
  padding: 20px 20px 20px 40px;
}
li {
  margin: 8px 0;
  overflow-wrap: anywhere;
}
small {
  display: block;
  color: #556174;
}
fieldset {
  border: 1px solid #dbe3f1;
  border-radius: 8px;
  margin: 20px 0;
  padding: 20px;
}
.layout-mapping + .layout-mapping {
  border-top: 1px solid #dbe3f1;
  margin-top: 20px;
  padding-top: 20px;
}
.layout-mapping p {
  overflow-wrap: anywhere;
}
.slot-fields {
  display: grid;
  grid-template-columns: 2fr 1fr 1fr 1fr;
  gap: 16px;
  margin-top: 16px;
}
.slot-fields label {
  display: grid;
  gap: 8px;
  min-width: 0;
}
.slot-fields input,
.slot-fields select {
  width: 100%;
  min-width: 0;
}
.confirm-layout {
  display: flex !important;
  align-items: center;
  gap: 10px;
}
.confirm-layout input {
  width: auto;
}
</style>
