<template>
  <article class="version-details" aria-labelledby="version-detail-title">
    <header>
      <div>
        <p class="muted">解析报告 / 布局确认 / 版本发布</p>
        <h3 id="version-detail-title" ref="reportHeading" tabindex="-1">版本解析与验证</h3>
      </div>
      <ElButton :disabled="busy || previewPending || blocked" @click="reload" native-type="button"
        >刷新状态</ElButton
      >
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
          <dt>已保存确认布局</dt>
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
      <div v-if="mapping" class="mapping-workspace">
        <form @submit.prevent="saveMapping">
          <div class="mapping-heading">
            <label
              >当前布局<select v-model.number="layoutIndex" :disabled="!mapping.layouts.length">
                <option
                  v-for="(layout, index) in mapping.layouts"
                  :key="layout.layoutId"
                  :value="index"
                >
                  布局 {{ index + 1 }} · {{ layout.confirmed ? '已确认' : '待确认' }} ·
                  {{ layout.slots.length }} 个槽位
                </option>
              </select></label
            >
            <p class="muted">
              共 {{ mapping.layouts.length }} 个布局，修改用途或容量后需重新确认。
            </p>
          </div>
          <p v-if="!canManage || !editable" class="muted">
            当前以只读方式查看布局、槽位用途及容量规则。
          </p>
          <p v-if="mappingDirty" class="draft-note">
            有未保存的布局修改，请先保存或放弃，再切换版本或范围。
          </p>
          <p v-if="draftConflict" class="error" role="alert">
            服务端版本已变化。当前修改已保留，请放弃修改后核对最新布局。
          </p>
          <fieldset
            :disabled="
              busy ||
              !!pending ||
              previewPending ||
              blocked ||
              !editable ||
              !canManage ||
              draftConflict
            "
          >
            <legend>布局与文字容量</legend>
            <p v-if="!mapping.layouts.length">原件未包含可编辑槽位布局，当前无法用于生成。</p>
            <div
              v-for="(layout, index) in mapping.layouts.slice(layoutIndex, layoutIndex + 1)"
              :key="layout.layoutId"
              class="layout-mapping"
            >
              <label class="confirm-layout"
                ><input v-model="layout.confirmed" type="checkbox" />确认布局
                {{ layoutIndex + index + 1 }} 的槽位语义</label
              >
              <details>
                <summary>布局身份</summary>
                {{ layout.layoutId }}
              </details>
              <div
                v-for="(slot, slotIndex) in layout.slots"
                :key="slot.objectId"
                class="slot-fields"
              >
                <ElButton
                  native-type="button"
                  class="slot-preview-button"
                  :aria-pressed="selectedSlot === slot.objectId"
                  @click="selectedSlot = slot.objectId"
                >
                  在画面中查看槽位 {{ slotIndex + 1 }}
                </ElButton>
                <label
                  >槽位 {{ slotIndex + 1 }} 用途<select
                    v-model="slot.semantic"
                    @change="layout.confirmed = false"
                  >
                    <option v-for="(label, key) in semantics" :key="key" :value="key">
                      {{ label }}
                    </option>
                  </select></label
                >
                <label
                  >最大字数<input
                    v-model.number="slot.maxCharacters"
                    @input="layout.confirmed = false"
                    type="number"
                    min="0"
                    max="100000"
                    required
                /></label>
                <label
                  >最小字号（pt）<input
                    v-model.number="slot.minFontSizePt"
                    @input="layout.confirmed = false"
                    type="number"
                    min="1"
                    max="400"
                    step="0.5"
                    required
                /></label>
                <label class="confirm-layout"
                  ><input
                    v-model="slot.fixed"
                    type="checkbox"
                    @change="layout.confirmed = false"
                  />固定内容</label
                >
                <p class="slot-rule">
                  溢出策略：{{
                    slot.overflowActions?.map((action) => overflowNames[action]).join('、') ||
                    '未配置'
                  }}
                </p>
                <details>
                  <summary>槽位对象身份</summary>
                  {{ slot.objectId }}
                </details>
                <div
                  v-if="canManage && editable"
                  class="overflow-options"
                  role="group"
                  :aria-label="`槽位 ${slotIndex + 1} 溢出策略`"
                >
                  <label
                    v-for="(label, action) in overflowNames"
                    :key="action"
                    class="confirm-layout"
                  >
                    <input
                      type="checkbox"
                      :checked="slot.overflowActions?.includes(action)"
                      @change="setOverflow(layout, slot, action, $event)"
                    />{{ label }}
                  </label>
                </div>
              </div>
            </div>
          </fieldset>
          <ElButton
            v-if="canManage && editable"
            class="primary"
            :disabled="
              busy ||
              !!pending ||
              previewPending ||
              blocked ||
              draftConflict ||
              !mappingDirty ||
              !mapping.layouts.length
            "
            native-type="submit"
            type="primary"
          >
            保存布局确认
          </ElButton>
          <ElButton
            v-if="mappingDirty"
            native-type="button"
            :disabled="busy || !!pending || previewPending || blocked"
            @click="discardMapping"
          >
            放弃未保存修改
          </ElButton>
        </form>
        <TemplateMappingPreview
          :key="`${current.id}:${current.revision}`"
          :version-id="current.id"
          :workspace-id="workspaceId"
          :layout-id="mapping.layouts[layoutIndex]?.layoutId"
          :object-id="selectedSlot"
        />
      </div>
    </template>
    <ElButton
      v-if="current.parserSnapshot && current.status !== 'validating'"
      class="preview-trigger"
      :disabled="busy || !!pending || previewPending || blocked || mappingDirty"
      @click="showPreview = !showPreview"
      native-type="button"
    >
      {{ showPreview ? '收起实际预览' : '实际预览与容量核验' }}
    </ElButton>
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
      <ElButton
        :disabled="busy || !!pending || previewPending || blocked || mappingDirty || !editable"
        @click="validate"
        native-type="button"
      >
        验证当前版本
      </ElButton>
      <ElButton v-if="pending" :disabled="busy" @click="reconcile" native-type="button"
        >核对上次操作</ElButton
      >
      <ElButton
        :disabled="
          busy ||
          !!pending ||
          previewPending ||
          blocked ||
          mappingDirty ||
          current.status !== 'validated' ||
          current.generationReadiness.state !== 'ready' ||
          !current.validationId
        "
        @click="publish"
        native-type="button"
      >
        发布版本
      </ElButton>
    </div>
    <p v-if="current.status === 'validating'" role="status">验证进行中，刷新状态可读取最新报告。</p>
    <p v-if="validation" role="status">
      {{ validationNames[validation.status] }}：{{ validation.blockingIssueCount }} 项阻断问题。
    </p>
  </article>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type {
  Accepted,
  TemplateMapping,
  TemplateValidation,
  TemplateValidationInput,
  TemplateVersion,
  TemplateSlot,
  LayoutMapping,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import TemplatePreviewPanel from './TemplatePreviewPanel.vue'
import TemplateMappingPreview from './TemplateMappingPreview.vue'
const selectedSlot = ref<string>()
const showPreview = ref(false),
  previewPending = ref(false)
const props = defineProps<{
  version: TemplateVersion
  canManage: boolean
  workspaceId?: string
  actions: string[]
  blocked?: boolean
}>()
const workspaceId = props.workspaceId
let active = true
onBeforeUnmount(() => {
  active = false
  emit('pending', false)
  emit('dirty', false)
})
const emit = defineEmits<{
  updated: [TemplateVersion]
  pending: [boolean]
  dirty: [boolean]
  denied: []
}>()
function setPreviewPending(value: boolean) {
  previewPending.value = value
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
const layoutIndex = ref(0),
  draftRevision = ref(props.version.revision),
  draftMapping = ref(JSON.stringify(props.version.mapping)),
  reportHeading = ref<HTMLElement>()
const mappingDirty = computed(() => JSON.stringify(mapping.value) !== draftMapping.value)
const draftConflict = computed(
  () => mappingDirty.value && draftRevision.value !== current.value.revision
)
watch(mappingDirty, (value) => emit('dirty', value), { flush: 'sync' })
watch(
  () => mapping.value?.layouts.length ?? 0,
  (length) => {
    layoutIndex.value = Math.min(layoutIndex.value, Math.max(0, length - 1))
  }
)
function discardMapping() {
  mapping.value = current.value.mapping ? clone(current.value.mapping) : null
  draftMapping.value = JSON.stringify(current.value.mapping)
  draftRevision.value = current.value.revision
  error.value = ''
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (mappingDirty.value || pending.value || previewPending.value) event.preventDefault()
}
onMounted(() => {
  reportHeading.value?.focus({ preventScroll: true })
  reportHeading.value?.scrollIntoView({ block: 'start' })
  window.addEventListener('beforeunload', beforeUnload)
})
onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload))
type Pending = {
  kind: 'mapping' | 'validation' | 'publish'
  body: TemplateMapping | TemplateValidationInput | { validationId: string }
  key: string
  etag: string
  uncertain?: boolean
}
const pending = ref<Pending | null>(null)
watch(
  () => busy.value || !!pending.value || previewPending.value,
  (value) => emit('pending', value),
  { flush: 'sync' }
)
const editable = computed(() => ['draft', 'failed', 'validated'].includes(current.value.status))
const semantics = {
  title: '标题',
  body: '正文',
  image: '图片',
  table: '表格',
  chart: '图表',
  decoration: '装饰',
}
const overflowNames = {
  split_page: '拆页',
  rewrite: '改写',
  change_layout: '更换布局',
  warn: '提示溢出',
}
function setOverflow(
  layout: LayoutMapping,
  slot: TemplateSlot,
  action: NonNullable<TemplateSlot['overflowActions']>[number],
  event: Event
) {
  const selected = new Set(slot.overflowActions)
  if ((event.target as HTMLInputElement).checked) selected.add(action)
  else selected.delete(action)
  // 未选策略沿用服务端默认处理，不新增协议外的容量规则版本。
  if (selected.size) slot.overflowActions = [...selected]
  else delete slot.overflowActions
  layout.confirmed = false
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
  verifyVersion(value)
  current.value = value
  if (!preserveDraft) {
    mapping.value = value.mapping ? clone(value.mapping) : null
    draftMapping.value = JSON.stringify(value.mapping)
    draftRevision.value = value.revision
  }
  emit('updated', value)
}
function verifyVersion(value: TemplateVersion) {
  if (value.id !== current.value.id || value.templateId !== current.value.templateId)
    throw new Error('版本回执与当前模板不一致，请核对原请求。')
}
async function reload() {
  if (busy.value || previewPending.value || props.blocked) return
  busy.value = true
  error.value = ''
  try {
    const value = (
      await api.request<TemplateVersion>(`/template-versions/${current.value.id}`, {
        schema: 'TemplateVersion',
        workspaceId,
      })
    ).data
    if (!active) return
    update(value, !!pending.value || mappingDirty.value)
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
  if (
    busy.value ||
    pending.value ||
    previewPending.value ||
    props.blocked ||
    !props.canManage ||
    !active
  )
    return
  pending.value = {
    kind,
    body: clone(body),
    key: crypto.randomUUID(),
    etag: `"${kind === 'mapping' ? draftRevision.value : current.value.revision}"`,
  }
  void reconcile()
}
function saveMapping() {
  if (mapping.value && mappingDirty.value && !draftConflict.value && editable.value)
    command('mapping', mapping.value)
}
function validate() {
  if (mappingDirty.value || !editable.value) return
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
  if (
    mappingDirty.value ||
    current.value.status !== 'validated' ||
    current.value.generationReadiness.state !== 'ready'
  )
    return
  if (current.value.validationId) command('publish', { validationId: current.value.validationId })
}
async function reconcile() {
  const operation = pending.value
  if (busy.value || !operation || !props.canManage || props.blocked || !active) return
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
      if (!active || !props.canManage) return
      notice.value = `验证已受理，任务 ${accepted.taskId}`
    } else {
      // 结果不明时先核对当前状态；已生效的映射或发布不再用旧修订重复写入。
      const latest = (
        await api.request<TemplateVersion>(`/template-versions/${id}`, {
          schema: 'TemplateVersion',
          workspaceId,
        })
      ).data
      if (!active || !props.canManage) return
      verifyVersion(latest)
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
    if (!active) return
    // 超时、限流和未知请求的后续拒绝都不能证明原写入未生效，继续保留原键及正文。
    const uncertain =
      operation.uncertain ||
      !(failure instanceof ApiError) ||
      failure.status >= 500 ||
      [408, 429].includes(failure.status)
    if (uncertain) operation.uncertain = true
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
.version-details h3 {
  margin: 4px 0 0;
  font-size: 21px;
  scroll-margin-top: 24px;
}
.version-details header p {
  margin: 0;
  font-size: 15px;
}
.mapping-heading {
  margin-top: 24px;
  display: flex;
  align-items: end;
  gap: 24px;
}
.mapping-heading label {
  display: grid;
  gap: 8px;
  min-width: 280px;
}
.mapping-heading p {
  margin: 0 0 10px;
  font-size: 15px;
}
.draft-note {
  padding: 12px 16px;
  background: #fff8eb;
  border-left: 1px solid #c59124;
}
.slot-rule {
  grid-column: 1 / -1;
  margin: 0;
  color: #556174;
  font-size: 15px;
}
.overflow-options {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  grid-column: 1 / -1;
}
form > button + button {
  margin-left: 12px;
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
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin: 20px 0;
}
.version-facts > div {
  padding: 16px;
  background: #f7f9fc;
  border: 1px solid #e1e7ef;
  border-radius: 8px;
}
.version-facts dt {
  color: #556174;
  font-size: 15px;
}
.version-facts dd {
  margin: 6px 0 0;
  overflow-wrap: anywhere;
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
.mapping-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(320px, 0.9fr);
  gap: 28px;
  align-items: start;
}
.mapping-workspace form {
  min-width: 0;
}
.mapping-workspace .slot-fields {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.slot-preview-button {
  grid-column: 1 / -1;
  justify-self: start;
}
.slot-preview-button[aria-pressed='true'] {
  color: var(--ui-brand);
  border-color: var(--ui-brand);
}
.mapping-heading {
  display: block;
}
.mapping-heading label {
  min-width: 0;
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
