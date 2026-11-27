<template>
  <section class="cloud-import" aria-labelledby="cloud-import-title">
    <h3 id="cloud-import-title">创建云端独立文稿</h3>
    <p class="muted">
      将当前 PPTist
      画布中的文字、形状、纯色页面背景和备注提交为新的云端文稿，不覆盖已有文稿。服务端会复核 PPTX
      包图和规范化模型；图片、表格、图表、组合等未映射对象会阻止导入。
    </p>
    <p v-if="!canImport" role="status">
      需要文稿创建和文件上传权限，当前只能在本地 PPTist 中查看与导出。
    </p>
    <template v-else>
      <p v-if="!modelReady" class="muted" role="status">
        PPTist 尚未完成读取，暂不能提交云端文稿。
      </p>
      <form v-if="!state" class="cloud-import-form" @submit.prevent="start">
        <label
          >新文稿名称<input
            v-model="title"
            maxlength="200"
            required
            :disabled="busy || conflict || invalidRecovery"
        /></label>
        <ElButton
          class="primary"
          :disabled="busy || conflict || invalidRecovery || !modelReady || !title.trim()"
          native-type="submit"
          type="primary"
        >
          上传并创建云端文稿
        </ElButton>
      </form>
      <div v-if="conflict && conflictState" class="design-notice" role="status">
        <p>
          当前账号已有另一份 Office 导入记录：{{ conflictState.title }}（{{
            conflictState.input.filename
          }}）。请先选择原文件继续；本次不会覆盖那份恢复记录。
        </p>
        <ElButton :disabled="busy" @click="discardConflict" native-type="button"
          >清除另一份本地导入记录</ElButton
        >
      </div>
      <div v-if="invalidRecovery" class="design-notice" role="alert">
        <p>本地 Office 导入恢复记录已损坏，无法继续核对原请求。</p>
        <ElButton :disabled="busy" @click="discardInvalidRecovery" native-type="button"
          >清除无效的本地恢复记录</ElButton
        >
      </div>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <template v-if="state">
        <p class="muted">
          本次只保存浏览器规范化后的文字、形状、纯色背景和备注，不宣称 Office/WPS
          原始文件逐对象无损。
        </p>
        <p class="import-status" role="status">
          {{ state.title }} · {{ state.run ? stateNames[state.run.state] : '原请求待核对' }}
        </p>
        <div class="row-actions">
          <ElButton :disabled="busy" @click="resume" native-type="button">刷新导入状态</ElButton>
          <ElButton
            v-if="state.run?.state === 'completed' && state.run.resultDeckId"
            class="primary"
            :disabled="busy"
            @click="openDeck"
            native-type="button"
            type="primary"
          >
            打开云端文稿
          </ElButton>
          <ElButton
            v-if="state.run && ['completed', 'failed', 'cancelled'].includes(state.run.state)"
            :disabled="busy"
            @click="finish"
            native-type="button"
          >
            清除本地导入记录
          </ElButton>
          <ElButton
            v-if="state.terminal || blockedImport"
            :disabled="busy"
            @click="finish"
            native-type="button"
          >
            清除本地导入记录
          </ElButton>
        </div>
        <p v-if="phase" class="muted">{{ phase }}</p>
        <p v-if="state.run?.failure" class="error" role="alert">
          {{ state.run.failure.message }}
        </p>
        <!-- 失败任务也保留能力报告；只显示通用错误会让用户无法定位必须修正的原件内容。 -->
        <section
          v-if="state.run?.state === 'failed' && state.run.capabilityReport?.issues.length"
          aria-labelledby="import-problems-title"
        >
          <h4 id="import-problems-title">导入问题</h4>
          <ul class="import-issues" aria-label="导入能力报告">
            <li v-for="(issue, index) in state.run.capabilityReport.issues" :key="index">
              {{ issue.message }}
            </li>
          </ul>
          <p class="muted">本次未创建云端文稿。请根据报告修正原件后重新导入。</p>
        </section>
        <template v-if="state.run?.state === 'awaiting_decision'">
          <h4>导入处理确认</h4>
          <p class="muted">
            服务端发现需要明确处理的对象。只对可识别的高级对象提供移除确认；字体替代必须由后续字体目录支持后再处理。
          </p>
          <ul class="import-issues">
            <li
              v-for="(issue, index) in state.run.capabilityReport?.issues ?? []"
              :key="issue.objectId || `${issue.code}:${index}`"
            >
              <label
                v-if="
                  issue.severity === 'decision_required' &&
                  issue.objectKind !== 'font' &&
                  issue.objectId
                "
              >
                <input
                  v-model="removeObjects"
                  type="checkbox"
                  :value="issue.objectId"
                  :disabled="busy || decisionPending"
                />
                {{ issue.message }}
              </label>
              <span v-else>{{ issue.message }}</span>
            </li>
          </ul>
          <p v-if="blockingIssues.length" class="error" role="alert">
            报告存在无法通过确认消除的阻断项，本次导入不能继续；请清除本地导入记录并修正原件。
          </p>
          <p v-else-if="requiredFontIssues.length" class="error" role="alert">
            报告要求字体替代，但当前没有可用字体目录，无法提交有效决策。
          </p>
          <p v-else-if="unaddressableRequired.length" class="error" role="alert">
            报告包含缺少对象身份的必选处理项，无法提交完整决策。
          </p>
          <p v-if="decisionPending" class="design-notice" role="status">
            上次决策请求的结果尚未确认。请核对原选择；核对完成前不能修改或创建新决策。
          </p>
          <p v-else-if="requiredObjectIds.length" class="muted">
            已选择 {{ removeObjects.length }} / {{ requiredObjectIds.length }} 个必选对象。
          </p>
          <ElButton
            class="primary"
            :disabled="
              busy ||
              (!decisionPending &&
                (!allRequiredSelected ||
                  !requiredObjectIds.length ||
                  !state.run.differenceReportHash ||
                  blockedImport))
            "
            @click="confirmRemoveObjects"
            native-type="button"
            type="primary"
          >
            {{ decisionPending ? '核对原导入决策' : '确认全部选中对象并继续' }}
          </ElButton>
        </template>
      </template>
    </template>
  </section>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'

import { computed, onBeforeUnmount, onMounted, ref, toRaw } from 'vue'
import type { DocumentModel, ImportDecision } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { PPTIST_IMPORT_PARSER, PPTIST_IMPORT_WARNINGS } from '../editor/pptist-import-contract'
import { fileSha256 } from '../shared/asset-upload'
import {
  deckImportMime,
  resumeDeckImport,
  submitDeckImportDecisions,
  type DeckImportState,
} from './deck-import'
import { readDeckImport, removeDeckImport, saveDeckImport } from './deck-import-recovery'
import { ApiError } from '../shared/api'

const props = defineProps<{
  file: File
  modelReady: boolean
  captureNormalizedModel: () => DocumentModel
}>()
const emit = defineEmits<{ locked: [boolean]; imported: [string] }>()
const session = useSession()
const ownerId = session.me?.user.id ?? ''
const canImport = computed(() =>
  ['deck.create', 'asset.create', 'asset.read'].every((action) =>
    session.me?.personalActions.includes(action)
  )
)
const title = ref(props.file.name.replace(/\.pptx$/i, '').slice(0, 200)),
  state = ref<DeckImportState | null>(null),
  conflictState = ref<DeckImportState | null>(null),
  invalidRecovery = ref(false),
  removeObjects = ref<string[]>([]),
  busy = ref(false),
  phase = ref(''),
  notice = ref(''),
  error = ref('')
let active = true
const stateNames: Record<string, string> = {
  queued: '等待后台解析',
  parsing: '正在核对 PPTX 与规范化文稿',
  awaiting_decision: '等待导入处理确认',
  compiling: '正在创建文稿',
  completed: '云端文稿已创建',
  failed: '导入失败',
  cancelled: '导入已取消',
}
const conflict = computed(() => !!conflictState.value)
const decisionPending = computed(() => !!state.value?.decisionsAttempted && !!state.value.decisions)
const decisionIssues = computed(
  () =>
    state.value?.run?.capabilityReport?.issues.filter(
      (issue) => issue.severity === 'decision_required'
    ) ?? []
)
const requiredObjectIds = computed(() =>
  decisionIssues.value
    .filter((issue) => issue.objectKind !== 'font' && !!issue.objectId)
    .map((issue) => issue.objectId!)
)
const requiredFontIssues = computed(() =>
  decisionIssues.value.filter((issue) => issue.objectKind === 'font')
)
const unaddressableRequired = computed(() =>
  decisionIssues.value.filter((issue) => issue.objectKind !== 'font' && !issue.objectId)
)
const blockingIssues = computed(
  () =>
    state.value?.run?.capabilityReport?.issues.filter((issue) => issue.severity === 'blocking') ??
    []
)
const allRequiredSelected = computed(() =>
  requiredObjectIds.value.every((id) => removeObjects.value.includes(id))
)
const blockedImport = computed(
  () =>
    !!state.value?.run?.state &&
    state.value.run.state === 'awaiting_decision' &&
    (!!blockingIssues.value.length ||
      !!requiredFontIssues.value.length ||
      !!unaddressableRequired.value.length)
)
function restoreDecisionSelections() {
  removeObjects.value = (state.value?.decisions?.decisions ?? []).flatMap((decision) =>
    decision.kind === 'remove_advanced_object' ? [decision.sourceObjectRef] : []
  )
}
const valid = () => active && !!ownerId && canImport.value && session.me?.user.id === ownerId
const sameOwner = () => active && !!ownerId && session.me?.user.id === ownerId
function setLocked() {
  emit('locked', busy.value)
}
async function persist() {
  if (!state.value) return
  // Pinia/Vue会把状态包装成Proxy；IndexedDB只能持久化原始对象，避免恢复时触发DataCloneError。
  await saveDeckImport(toRaw(state.value), valid)
}
async function run(action: () => Promise<void>) {
  if (busy.value || !valid()) return
  busy.value = true
  error.value = ''
  notice.value = ''
  setLocked()
  try {
    await action()
  } catch (failure) {
    if (active)
      error.value =
        failure instanceof ApiError && [401, 403].includes(failure.status)
          ? '当前账号已失去云端导入权限。'
          : failure instanceof Error
            ? failure.message
            : '云端导入失败，请核对原请求。'
  } finally {
    if (active) {
      busy.value = false
      setLocked()
    }
  }
}
async function start() {
  if (
    !valid() ||
    state.value ||
    conflict.value ||
    invalidRecovery.value ||
    !props.modelReady ||
    !title.value.trim()
  )
    return
  error.value = ''
  let normalizedModel: DocumentModel
  try {
    normalizedModel = props.captureNormalizedModel()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : 'PPTist 画布无法转换为云端文稿。'
    return
  }
  await run(async () => {
    const sha256 = await fileSha256(props.file)
    state.value = {
      ownerId,
      blob: props.file,
      title: title.value.trim(),
      input: {
        purpose: 'deck_import',
        filename: props.file.name,
        mimeType: deckImportMime,
        sizeBytes: props.file.size,
        sha256,
        visibility: 'private',
      },
      normalizedModel,
      normalization: {
        parserId: PPTIST_IMPORT_PARSER.id,
        parserVersion: PPTIST_IMPORT_PARSER.version,
        warnings: [...PPTIST_IMPORT_WARNINGS],
      },
      createKey: crypto.randomUUID(),
      completeKey: crypto.randomUUID(),
      importKey: crypto.randomUUID(),
    }
    try {
      await persist()
    } catch (failure) {
      // 模型未能冻结到恢复记录时不能先发上传/导入请求，否则刷新后无法证明同一请求身份。
      state.value = null
      throw failure
    }
    await refreshImport()
  })
}
async function refreshImport() {
  if (!state.value) return
  const runState = await resumeDeckImport(
    state.value,
    persist,
    valid,
    (message) => (phase.value = message)
  )
  if (!runState) return
  phase.value = ''
  if (state.value.decisionsAttempted) restoreDecisionSelections()
  else removeObjects.value = []
  if (runState.state === 'completed' && runState.resultDeckId)
    notice.value = '云端独立文稿已创建，可以打开继续编辑。'
  else if (runState.state === 'awaiting_decision')
    notice.value = '请确认服务端报告中的导入处理方式。'
}
async function resume() {
  await run(refreshImport)
}
async function confirmRemoveObjects() {
  if (!state.value?.run || (!decisionPending.value && !removeObjects.value.length)) return
  const decisions: ImportDecision[] = decisionPending.value
    ? []
    : removeObjects.value.map((sourceObjectRef) => ({
        kind: 'remove_advanced_object',
        sourceObjectRef,
        confirmed: true,
      }))
  await run(async () => {
    await submitDeckImportDecisions(state.value!, decisions, persist, valid)
    notice.value = '导入处理已受理，请刷新状态。'
    await refreshImport()
  })
}
async function finish() {
  if (busy.value || !state.value || !sameOwner()) return
  await removeDeckImport(ownerId)
  state.value = null
  removeObjects.value = []
  notice.value = ''
  error.value = ''
  phase.value = ''
}
async function discardConflict() {
  if (busy.value || !conflictState.value || !sameOwner()) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await removeDeckImport(ownerId)
    conflictState.value = null
    notice.value = '已清除另一份本地导入记录，可重新上传当前文件。'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '清除导入恢复记录失败。'
  } finally {
    busy.value = false
  }
}
async function discardInvalidRecovery() {
  if (busy.value || !ownerId || session.me?.user.id !== ownerId) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await removeDeckImport(ownerId)
    invalidRecovery.value = false
    notice.value = '已清除无效的本地导入恢复记录，可重新上传当前文件。'
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '清除无效恢复记录失败。'
  } finally {
    busy.value = false
  }
}
function openDeck() {
  const id = state.value?.run?.resultDeckId
  if (id) emit('imported', id)
}
onMounted(async () => {
  if (!canImport.value || !ownerId) return
  try {
    const recovered = await readDeckImport(ownerId)
    if (!recovered || !active) return
    const sameFile =
      recovered.input.filename === props.file.name &&
      recovered.input.sha256 === (await fileSha256(props.file))
    if (sameFile) {
      state.value = recovered
      if (recovered.decisionsAttempted) restoreDecisionSelections()
    } else conflictState.value = recovered
  } catch (failure) {
    invalidRecovery.value = true
    error.value = failure instanceof Error ? failure.message : '云端导入恢复记录无效。'
  }
})
onBeforeUnmount(() => {
  active = false
  emit('locked', false)
})
</script>
<style scoped>
.cloud-import {
  margin: 16px 24px 0;
  padding: 18px 0 0;
  border-top: 1px solid #dbe3f1;
}
.cloud-import h3,
.cloud-import h4 {
  margin: 0 0 8px;
}
.cloud-import-form {
  display: flex;
  align-items: end;
  flex-wrap: wrap;
  gap: 12px;
}
.cloud-import-form label {
  display: grid;
  gap: 6px;
  width: min(360px, 100%);
}
.import-status {
  font-weight: 600;
}
.import-issues {
  margin: 10px 0 14px;
  padding-left: 22px;
}
.import-issues label {
  display: flex;
  gap: 8px;
}
.import-issues input {
  width: auto;
}
</style>
