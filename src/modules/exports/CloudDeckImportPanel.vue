<template>
  <section
    class="cloud-import rounded-xl border border-border bg-card p-5 space-y-4 mt-4"
    aria-labelledby="cloud-import-title"
  >
    <div>
      <h3 id="cloud-import-title" class="text-base font-semibold text-foreground">
        创建云端独立文稿
      </h3>
      <p class="mt-1 text-xs text-muted-foreground leading-relaxed">
        将当前 PPTist
        画布中的文字、形状、纯色页面背景和备注提交为新的云端文稿，不覆盖已有文稿。服务端会复核 PPTX
        包图和规范化模型；图片、表格、图表、组合等未映射对象会阻止导入。
      </p>
    </div>

    <p v-if="!model.canImport" role="status" class="text-xs text-muted-foreground">
      需要文稿创建和文件上传权限，当前只能在本地 PPTist 中查看与导出。
    </p>
    <template v-else>
      <p v-if="!modelReady" class="text-xs text-muted-foreground" role="status">
        PPTist 尚未完成读取，暂不能提交云端文稿。
      </p>
      <form
        v-if="!model.state"
        class="flex flex-wrap items-end gap-3"
        @submit.prevent="model.start"
      >
        <div class="grid gap-1.5 min-w-[260px] flex-1">
          <label for="cloud-import-deck-title" class="text-xs font-medium text-foreground"
            >新文稿名称</label
          >
          <Input
            id="cloud-import-deck-title"
            v-model="model.title"
            :maxlength="200"
            :disabled="model.busy || !!model.conflictState || model.invalidRecovery"
          />
        </div>
        <Button
          type="submit"
          :disabled="!!model.startReason || !model.title.trim()"
          :title="model.startReason || undefined"
        >
          上传并创建云端文稿
        </Button>
      </form>

      <Alert v-if="model.conflictState" tone="warning" live-role="status">
        当前账号已有另一份 Office 导入记录：{{ model.conflictState.title }}（{{
          model.conflictState.input.filename
        }}）。请先选择原文件继续；本次不会覆盖那份恢复记录。
        <template #actions>
          <Button variant="outline" size="sm" :disabled="model.busy" @click="model.discard">
            清除另一份本地导入记录
          </Button>
        </template>
      </Alert>

      <Alert v-if="model.invalidRecovery" tone="warning">
        本地 Office 导入恢复记录已损坏，无法继续核对原请求。
        <template #actions>
          <Button variant="outline" size="sm" :disabled="model.busy" @click="model.discard">
            清除无效的本地恢复记录
          </Button>
        </template>
      </Alert>

      <p v-if="model.notice" role="status" class="text-xs text-[var(--status-success-fg)]">
        {{ model.notice }}
      </p>
      <Alert v-if="model.error" tone="error">{{ model.error }}</Alert>

      <template v-if="model.state">
        <p class="text-xs text-muted-foreground">
          本次只保存浏览器规范化后的文字、形状、纯色背景和备注，不宣称 Office/WPS
          原始文件逐对象无损。
        </p>
        <p class="text-xs font-medium text-foreground" role="status">{{ model.status }}</p>
        <Alert v-if="model.state.terminal" tone="error">
          本次导入无法继续：{{ model.state.terminal.message }}
          清除本地导入记录后，可以修正原件重新导入。
        </Alert>

        <div class="flex flex-wrap items-center gap-2">
          <Button
            v-if="model.resumable"
            variant="outline"
            size="sm"
            :disabled="model.busy"
            @click="model.resume"
          >
            {{ model.state.importId ? '刷新导入状态' : '核对并继续导入' }}
          </Button>
          <Button
            v-if="model.state.run?.state === 'completed' && model.state.run.resultDeckId"
            size="sm"
            :disabled="model.busy"
            @click="model.openDeck"
          >
            打开云端文稿
          </Button>
          <Button
            v-if="model.clearable"
            variant="outline"
            size="sm"
            :disabled="model.busy"
            @click="model.discard"
          >
            清除本地导入记录
          </Button>
        </div>

        <p v-if="model.phase" class="text-xs text-muted-foreground">{{ model.phase }}</p>
        <p v-else-if="model.following" class="text-xs text-muted-foreground">
          后台正在处理，进度会自动更新。
        </p>
        <Alert v-if="model.state.run?.failure" tone="error">
          {{ model.state.run.failure.message }}
        </Alert>

        <section
          v-if="model.state.run?.state === 'failed' && model.issues.length"
          aria-labelledby="import-problems-title"
          class="space-y-2 rounded-xl border border-border bg-secondary p-3.5"
        >
          <h4 id="import-problems-title" class="text-xs font-semibold text-foreground">导入问题</h4>
          <ul class="space-y-1 text-xs text-destructive" aria-label="导入能力报告">
            <li v-for="(issue, index) in model.issues" :key="index">{{ issue.message }}</li>
          </ul>
          <p class="text-xs text-muted-foreground">
            本次未创建云端文稿。请根据报告修正原件后重新导入。
          </p>
        </section>

        <template v-if="model.state.run?.state === 'awaiting_decision'">
          <div
            class="space-y-3 rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-4"
          >
            <h4 class="text-sm font-semibold text-foreground">导入处理确认</h4>
            <p class="text-xs text-muted-foreground">
              服务端发现需要明确处理的对象。只对可识别的高级对象提供移除确认；字体替代必须由后续字体目录支持后再处理。
            </p>
            <ul class="space-y-2 text-xs">
              <li
                v-for="(issue, index) in model.issues"
                :key="issue.objectId || `${issue.code}:${index}`"
              >
                <Checkbox
                  v-if="
                    issue.severity === 'decision_required' &&
                    issue.objectKind !== 'font' &&
                    issue.objectId
                  "
                  :model-value="model.removeObjects.includes(issue.objectId)"
                  :disabled="model.busy || model.decisionPending"
                  @update:model-value="
                    (checked) => toggleRemoveObject(issue.objectId!, Boolean(checked))
                  "
                >
                  {{ issue.message }}
                </Checkbox>
                <span v-else>{{ issue.message }}</span>
              </li>
            </ul>
            <Alert v-if="model.blocker" tone="error">{{ model.blocker }}</Alert>
            <Alert v-if="model.decisionPending" tone="info" live-role="status">
              上次决策请求的结果尚未确认。请核对原选择；核对完成前不能修改或创建新决策。
            </Alert>
            <p v-else-if="model.requiredCount" class="text-xs text-muted-foreground tabular-nums">
              已选择 {{ model.removeObjects.length }} / {{ model.requiredCount }} 个必选对象。
            </p>
            <div class="flex flex-wrap items-center gap-2">
              <Button
                v-if="
                  model.requiredCount > 1 && !model.decisionPending && !model.allRequiredSelected
                "
                variant="outline"
                size="sm"
                :disabled="model.busy"
                @click="model.selectAll"
              >
                全部勾选
              </Button>
              <Button
                size="sm"
                :disabled="!!model.confirmReason"
                :title="model.confirmReason || undefined"
                @click="model.confirm"
              >
                {{ model.decisionPending ? '核对原导入决策' : '确认全部选中对象并继续' }}
              </Button>
            </div>
          </div>
        </template>
      </template>
    </template>
  </section>
</template>
<script setup lang="ts">
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Input from '@/components/ui/Input.vue'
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

function toggleRemoveObject(objectId: string, checked: boolean) {
  if (checked) {
    if (!model.removeObjects.includes(objectId)) {
      model.removeObjects.push(objectId)
    }
  } else {
    model.removeObjects = model.removeObjects.filter((id) => id !== objectId)
  }
}
</script>
<style scoped>
.cloud-import {
  margin: 16px 24px 0;
  padding: 18px 0 0;
  border-top: 1px solid var(--border);
}
.cloud-import h3,
.cloud-import h4 {
  margin: 0 0 8px;
}
.cloud-import-form {
  display: flex;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 12px;
}
.cloud-import-field {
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
.import-issues :deep(.el-checkbox) {
  height: auto;
  align-items: flex-start;
  white-space: normal;
  line-height: 1.5;
}
</style>
