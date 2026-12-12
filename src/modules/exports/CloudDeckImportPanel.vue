<template>
  <section
    class="cloud-import rounded-xl border border-border bg-card p-5 space-y-4 mt-4"
    aria-labelledby="cloud-import-title"
  >
    <div>
      <h3 id="cloud-import-title" class="text-base font-semibold text-foreground">
        {{ translate('exports.createCloud') }}
      </h3>
      <p class="text-supporting text-muted-foreground">{{ translate('exports.cloudScope') }}</p>
    </div>

    <template v-if="!session.me">
      <p role="status" class="text-xs text-muted-foreground">
        {{ translate('exports.loginToSaveCloudHint') }}
      </p>
      <div class="pt-1">
        <Button
          variant="outline"
          size="sm"
          @click="emit('requestLogin', $event.currentTarget as HTMLElement)"
        >
          {{ translate('exports.loginToSaveCloud') }}
        </Button>
      </div>
    </template>
    <p v-else-if="!model.canImport" role="status" class="text-xs text-muted-foreground">
      {{ translate('exports.cloudPermission') }}
    </p>
    <template v-else>
      <p v-if="!modelReady" class="text-xs text-muted-foreground" role="status">
        {{ translate('exports.cloudNotReady') }}
      </p>
      <form
        v-if="!model.state"
        class="flex flex-wrap items-end gap-3"
        @submit.prevent="model.start"
      >
        <FormField
          id="cloud-import-deck-title"
          :label="translate('exports.newDeckName')"
          class="grid gap-1.5 min-w-[260px] flex-1"
        >
          <Input
            id="cloud-import-deck-title"
            v-model="model.title"
            :maxlength="200"
            :disabled="model.busy || !!model.conflictState || model.invalidRecovery"
          />
        </FormField>
        <Button
          type="submit"
          :disabled="!!model.startReason || !model.title.trim()"
          :title="model.startReason || undefined"
        >
          {{ translate('exports.uploadCreate') }}
        </Button>
      </form>

      <Alert v-if="model.conflictState" tone="warning" live-role="status">
        {{ translate('exports.otherImport') }}{{ model.conflictState.title }}（{{
          model.conflictState.input.filename
        }}{{ translate('exports.otherImportHint') }}
        <template #actions>
          <Button variant="outline" size="sm" :disabled="model.busy" @click="model.discard">
            {{ translate('exports.clearOther') }}
          </Button>
        </template>
      </Alert>

      <Alert v-if="model.invalidRecovery" tone="warning">
        {{ translate('exports.invalidImportRecord') }}
        <template #actions>
          <Button variant="outline" size="sm" :disabled="model.busy" @click="model.discard">
            {{ translate('exports.clearInvalid') }}
          </Button>
        </template>
      </Alert>

      <p v-if="model.notice" role="status" class="text-xs text-[var(--status-success-fg)]">
        {{ model.notice }}
      </p>
      <Alert v-if="model.error" tone="error">{{ model.error }}</Alert>

      <template v-if="model.state">
        <p class="text-xs font-medium text-foreground" role="status">{{ model.status }}</p>
        <Alert v-if="model.state.terminal" tone="error">
          {{ translate('exports.importStopped') }}{{ model.state.terminal.message }}
          {{ translate('exports.restartImportHint') }}
        </Alert>

        <div class="flex flex-wrap items-center gap-2">
          <Button
            v-if="model.resumable"
            variant="outline"
            size="sm"
            :disabled="model.busy"
            @click="model.resume"
          >
            {{
              model.state.importId
                ? translate('exports.refreshImport')
                : translate('exports.verifyImport')
            }}
          </Button>
          <Button
            v-if="model.state.run?.state === 'completed' && model.state.run.resultDeckId"
            size="sm"
            :disabled="model.busy"
            @click="model.openDeck"
          >
            {{ translate('exports.openCloud') }}
          </Button>
          <Button
            v-if="model.clearable"
            variant="outline"
            size="sm"
            :disabled="model.busy"
            @click="model.discard"
          >
            {{ translate('exports.clearImport') }}
          </Button>
        </div>

        <p v-if="model.phase" class="text-xs text-muted-foreground">{{ model.phase }}</p>
        <p v-else-if="model.following" class="text-xs text-muted-foreground">
          {{ translate('exports.processingImport') }}
        </p>
        <Alert v-if="model.state.run?.failure" tone="error">
          {{ model.state.run.failure.message }}
        </Alert>

        <section
          v-if="
            model.issues.length && ['completed', 'failed'].includes(model.state.run?.state ?? '')
          "
          aria-labelledby="import-problems-title"
          class="space-y-2 rounded-xl border border-border bg-background/70 p-3.5"
        >
          <h4 id="import-problems-title" class="text-xs font-semibold text-foreground">
            {{
              model.state.run?.state === 'failed'
                ? translate('exports.importIssues')
                : translate('exports.compatibility')
            }}
          </h4>
          <ul
            class="space-y-1 text-xs"
            :class="
              model.state.run?.state === 'failed' ? 'text-destructive' : 'text-muted-foreground'
            "
            :aria-label="translate('exports.capabilityReport')"
          >
            <li v-for="(issue, index) in model.issues" :key="index">{{ issue.message }}</li>
          </ul>
          <p v-if="model.state.run?.state === 'failed'" class="text-xs text-muted-foreground">
            {{ translate('exports.importRejected') }}
          </p>
        </section>
      </template>
    </template>
  </section>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import type { DocumentModel } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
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
  /** 未登录时请求先登录再保存至云端。 */
  requestLogin: [trigger: HTMLElement | null]
}>()
const session = useSession()
const model = useDeckImport({
  file: () => props.file,
  modelReady: () => props.modelReady,
  capture: () => props.captureNormalizedModel(),
  onLocked: (locked) => emit('locked', locked),
  onImported: (deckId) => emit('imported', deckId),
})
</script>
<style scoped>
.import-issues {
  margin: 10px 0 14px;
  padding-left: 22px;
}
</style>
