<template>
  <section class="cloud-import" aria-labelledby="cloud-import-title">
    <h3 id="cloud-import-title">创建云端独立文稿</h3>
    <p class="muted">
      将当前 PPTist
      画布中的文字、形状、纯色页面背景和备注提交为新的云端文稿，不覆盖已有文稿。服务端会复核 PPTX
      包图和规范化模型；图片、表格、图表、组合等未映射对象会阻止导入。
    </p>
    <p v-if="!model.canImport" role="status">
      需要文稿创建和文件上传权限，当前只能在本地 PPTist 中查看与导出。
    </p>
    <template v-else>
      <p v-if="!modelReady" class="muted" role="status">
        PPTist 尚未完成读取，暂不能提交云端文稿。
      </p>
      <form v-if="!model.state" class="cloud-import-form" @submit.prevent="model.start">
        <label>
          新文稿名称
          <input
            v-model="model.title"
            maxlength="200"
            required
            :disabled="model.busy || !!model.conflictState || model.invalidRecovery"
          />
        </label>
        <ElButton
          :disabled="!!model.startReason"
          :title="model.startReason || undefined"
          native-type="submit"
          type="primary"
        >
          上传并创建云端文稿
        </ElButton>
      </form>
      <div v-if="model.conflictState" class="design-notice">
        <p role="status">
          当前账号已有另一份 Office 导入记录：{{ model.conflictState.title }}（{{
            model.conflictState.input.filename
          }}）。请先选择原文件继续；本次不会覆盖那份恢复记录。
        </p>
        <ElButton :disabled="model.busy" native-type="button" @click="model.discard">
          清除另一份本地导入记录
        </ElButton>
      </div>
      <div v-if="model.invalidRecovery" class="design-notice">
        <p role="alert">本地 Office 导入恢复记录已损坏，无法继续核对原请求。</p>
        <ElButton :disabled="model.busy" native-type="button" @click="model.discard">
          清除无效的本地恢复记录
        </ElButton>
      </div>
      <p v-if="model.notice" role="status">{{ model.notice }}</p>
      <p v-if="model.error" class="error" role="alert">{{ model.error }}</p>
      <template v-if="model.state">
        <p class="muted">
          本次只保存浏览器规范化后的文字、形状、纯色背景和备注，不宣称 Office/WPS
          原始文件逐对象无损。
        </p>
        <p class="import-status" role="status">{{ model.status }}</p>
        <p v-if="model.state.terminal" class="error" role="alert">
          本次导入无法继续：{{ model.state.terminal.message }}
          清除本地导入记录后，可以修正原件重新导入。
        </p>
        <div class="row-actions">
          <ElButton
            v-if="model.resumable"
            :disabled="model.busy"
            native-type="button"
            @click="model.resume"
          >
            {{ model.state.importId ? '刷新导入状态' : '核对并继续导入' }}
          </ElButton>
          <ElButton
            v-if="model.state.run?.state === 'completed' && model.state.run.resultDeckId"
            :disabled="model.busy"
            native-type="button"
            type="primary"
            @click="model.openDeck"
          >
            打开云端文稿
          </ElButton>
          <ElButton
            v-if="model.clearable"
            :disabled="model.busy"
            native-type="button"
            @click="model.discard"
          >
            清除本地导入记录
          </ElButton>
        </div>
        <p v-if="model.phase" class="muted">{{ model.phase }}</p>
        <p v-else-if="model.following" class="muted">后台正在处理，进度会自动更新。</p>
        <p v-if="model.state.run?.failure" class="error" role="alert">
          {{ model.state.run.failure.message }}
        </p>
        <!-- 失败任务也保留能力报告；只显示通用错误会让用户无法定位必须修正的原件内容。 -->
        <section
          v-if="model.state.run?.state === 'failed' && model.issues.length"
          aria-labelledby="import-problems-title"
        >
          <h4 id="import-problems-title">导入问题</h4>
          <ul class="import-issues" aria-label="导入能力报告">
            <li v-for="(issue, index) in model.issues" :key="index">{{ issue.message }}</li>
          </ul>
          <p class="muted">本次未创建云端文稿。请根据报告修正原件后重新导入。</p>
        </section>
        <template v-if="model.state.run?.state === 'awaiting_decision'">
          <h4>导入处理确认</h4>
          <p class="muted">
            服务端发现需要明确处理的对象。只对可识别的高级对象提供移除确认；字体替代必须由后续字体目录支持后再处理。
          </p>
          <ul class="import-issues">
            <li
              v-for="(issue, index) in model.issues"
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
                  v-model="model.removeObjects"
                  type="checkbox"
                  :value="issue.objectId"
                  :disabled="model.busy || model.decisionPending"
                />
                {{ issue.message }}
              </label>
              <span v-else>{{ issue.message }}</span>
            </li>
          </ul>
          <p v-if="model.blocker" class="error" role="alert">{{ model.blocker }}</p>
          <p v-if="model.decisionPending" class="design-notice" role="status">
            上次决策请求的结果尚未确认。请核对原选择；核对完成前不能修改或创建新决策。
          </p>
          <p v-else-if="model.requiredCount" class="muted">
            已选择 {{ model.removeObjects.length }} / {{ model.requiredCount }} 个必选对象。
          </p>
          <div class="row-actions">
            <!-- 每个对象都要确认移除才能继续：对象多时可以一次勾完，不必逐个点。 -->
            <ElButton
              v-if="model.requiredCount > 1 && !model.decisionPending && !model.allRequiredSelected"
              :disabled="model.busy"
              native-type="button"
              @click="model.selectAll"
            >
              全部勾选
            </ElButton>
            <ElButton
              :disabled="!!model.confirmReason"
              :title="model.confirmReason || undefined"
              native-type="button"
              type="primary"
              @click="model.confirm"
            >
              {{ model.decisionPending ? '核对原导入决策' : '确认全部选中对象并继续' }}
            </ElButton>
          </div>
        </template>
      </template>
    </template>
  </section>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
import type { DocumentModel } from '@aippt/protocol/types'
import { useDeckImport } from './use-deck-import'

/**
 * 本地 PPTX 工作区下方的云端导入区：把画布内容提交成一份新的云端文稿。
 * 这里只呈现，状态和动作在 use-deck-import.ts。
 */
const props = defineProps<{
  /** 用户选中的本地 PPTX。 */
  file: File
  /** 本地画布是否已经读出内容。 */
  modelReady: boolean
  /** 把画布当前内容转换成云端文稿模型；转换不了时抛出原因。 */
  captureNormalizedModel: () => DocumentModel
}>()
const emit = defineEmits<{
  /** 导入动作进行中，本地画布和关闭入口须暂时锁住。 */
  locked: [boolean]
  /** 用户要打开刚建好的云端文稿。 */
  imported: [deckId: string]
}>()
const model = useDeckImport({
  file: () => props.file,
  modelReady: () => props.modelReady,
  capture: () => props.captureNormalizedModel(),
  onLocked: (locked) => emit('locked', locked),
  onImported: (deckId) => emit('imported', deckId),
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
