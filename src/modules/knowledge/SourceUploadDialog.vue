<template>
  <Dialog
    id="source-upload-form"
    size="lg"
    class="w-[min(640px,calc(100vw-48px))]"
    labelledby="source-upload-title"
    :trigger="trigger"
    :aria-busy="upload.busy"
    @dismiss="upload.close()"
  >
    <div class="space-y-4">
      <header class="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <DialogTitle
            as="h2"
            id="source-upload-title"
            tabindex="-1"
            class="text-lg font-semibold text-foreground focus:outline-none"
          >
            {{
              upload.replacing
                ? translate('knowledge.detail.replaceSourceFile')
                : translate('knowledge.detail.addDocument')
            }}
          </DialogTitle>
          <p class="mt-1 text-sm text-muted-foreground">
            {{
              upload.replacing
                ? translate('knowledge.detail.replacementHint', { title: upload.replacing.title })
                : translate('knowledge.detail.uploadParseHint')
            }}
          </p>
        </div>
        <Button variant="outline" size="sm" :disabled="upload.busy" @click="upload.close()">
          {{ translate('knowledge.detail.closeUpload') }}
        </Button>
      </header>
      <form class="space-y-4" @submit.prevent="upload.submit()">
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField :id="titleInputId" :label="translate('knowledge.detail.sourceTitle')">
            <Input
              :id="titleInputId"
              :model-value="upload.title"
              maxlength="200"
              required
              :disabled="locked || upload.queue.length > 1"
              @update:model-value="upload.setTitle($event)"
            />
          </FormField>
          <FormField
            :id="fileInputId"
            :label="translate('knowledge.detail.originalFile')"
            :class="draggingFile && 'rounded-lg ring-2 ring-primary ring-offset-2 ring-offset-card'"
            @dragover.prevent="draggingFile = !locked"
            @dragleave="draggingFile = false"
            @drop.prevent="dropFile"
          >
            <input
              :id="fileInputId"
              ref="fileInput"
              class="block w-full rounded-lg border border-input bg-secondary px-3 py-1.5 text-sm text-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-card file:px-2.5 file:py-1 file:text-xs file:font-medium hover:file:bg-accent"
              type="file"
              accept=".txt,.md,.markdown,.docx,.pptx,.pdf"
              :multiple="!upload.replacing"
              :disabled="locked"
              @change="selectFile"
            />
          </FormField>
        </div>
        <p v-if="upload.queue.length > 1" class="text-xs text-muted-foreground">
          {{ translate('knowledge.detail.uploadFilesCount', { count: upload.queue.length }) }}
        </p>
        <p class="text-xs leading-relaxed text-muted-foreground">
          {{ translate('knowledge.detail.uploadConstraints') }}
        </p>
        <div class="flex flex-wrap items-center gap-2.5">
          <Button
            :disabled="locked || !!submitBlock"
            :title="submitBlock || undefined"
            type="submit"
          >
            {{
              upload.replacing
                ? translate('knowledge.detail.uploadNewVersion')
                : translate('knowledge.detail.uploadSources')
            }}
          </Button>
          <Button
            v-if="upload.replacing"
            variant="outline"
            :disabled="upload.busy || upload.unknown"
            @click="upload.cancelReplace()"
          >
            {{ translate('knowledge.detail.cancelReplacement') }}
          </Button>
        </div>
        <p v-if="upload.phase" class="text-sm text-muted-foreground" role="status">
          {{ upload.phase }}
        </p>
        <ul
          v-if="upload.queue.length"
          class="space-y-1.5 pl-4 text-sm list-disc"
          :aria-label="translate('knowledge.detail.fileUploadResults')"
        >
          <li v-for="entry in upload.queue" :key="entry.id" class="break-words">
            {{ entry.file.name }} · {{ entry.message }}
            <TaskLink v-if="entry.taskId" :task-id="entry.taskId" :can-read="canReadTask" />
            <Button
              v-if="entry.status === 'failed'"
              variant="outline"
              size="sm"
              class="ml-2"
              :disabled="upload.busy || upload.unknown"
              @click="upload.retry(entry)"
            >
              {{ translate('knowledge.detail.retryFile') }}
            </Button>
          </li>
        </ul>
        <div v-if="upload.busy && upload.total" class="space-y-1.5">
          <div class="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
            <span>{{ upload.uploaded }} / {{ upload.total }}</span>
            <span>{{ uploadPercent }}%</span>
          </div>
          <Progress
            :percentage="uploadPercent"
            :aria-label="translate('knowledge.detail.uploadProgress')"
          />
        </div>
      </form>
      <Alert v-if="upload.error" tone="error">{{ upload.error }}</Alert>
      <p v-if="upload.notice" class="text-sm text-muted-foreground" role="status">
        {{ upload.notice }}
      </p>
      <SourceUploadUnknown v-if="upload.unknown" :upload="upload" :restriction="restriction" />
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, ref, useId, watch } from 'vue'
import { DialogTitle } from 'reka-ui'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import FormField from '@/components/ui/FormField.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'
import Progress from '@/components/ui/Progress.vue'
import TaskLink from '../tasks/TaskLink.vue'
import SourceUploadUnknown from './SourceUploadUnknown.vue'
import type { SourceUploadModel } from './use-source-upload'

// 添加文档与替换原件共用的上传窗口；流程状态都在 use-source-upload，这里只呈现。
const props = defineProps<{
  upload: SourceUploadModel
  /** 打开窗口的按钮，关闭后焦点回到这里。 */
  trigger: HTMLElement | null
  /** 当前账号不能上传时的原因；空串表示可以。 */
  restriction: string
  canReadTask: boolean
}>()
const titleInputId = useId(),
  fileInputId = useId()
const fileInput = ref<HTMLInputElement>()
const draggingFile = ref(false)
const locked = computed(() => props.upload.busy || props.upload.unknown || !!props.restriction)
const uploadPercent = computed(() =>
  props.upload.total
    ? Math.min(100, Math.round((props.upload.uploaded / props.upload.total) * 100))
    : 0
)
// 上传按钮因为缺文件或缺标题而置灰时的原因；处理中和待核对另有可见说明。
const submitBlock = computed(() => {
  if (!props.upload.file) return translate('knowledge.detail.chooseOriginal')
  return props.upload.queue.length <= 1 && !props.upload.title.trim()
    ? translate('knowledge.detail.enterSourceTitle')
    : ''
})
function selectFile(event: Event) {
  const input = event.target as HTMLInputElement
  // 超过上限的一批文件没有被接受，文件框不能继续显示它们。
  if (!props.upload.select(Array.from(input.files ?? []))) input.value = ''
}
function dropFile(event: DragEvent) {
  draggingFile.value = false
  if (locked.value) return
  const files = Array.from(event.dataTransfer?.files ?? [])
  if (!files.length) return
  props.upload.select(props.upload.replacing ? files.slice(0, 1) : files)
}
// 一份原件处理完或被放弃后，文件框跟着清空，和实际待上传的文件保持一致。
watch(
  () => props.upload.file,
  (file) => {
    if (!file && fileInput.value) fileInput.value.value = ''
  }
)
</script>
