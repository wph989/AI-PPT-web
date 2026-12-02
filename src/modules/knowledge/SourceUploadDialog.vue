<template>
  <Dialog
    id="source-upload-form"
    class="w-[min(640px,calc(100vw-48px))] max-w-2xl"
    labelledby="source-upload-title"
    :trigger="trigger"
    :aria-busy="upload.busy"
    @dismiss="upload.close()"
  >
    <div class="space-y-4 overflow-y-auto min-h-0">
      <header class="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <h2
            id="source-upload-title"
            tabindex="-1"
            class="text-lg font-semibold text-foreground focus:outline-none"
          >
            {{ upload.replacing ? '替换资料原件' : '添加文档' }}
          </h2>
          <p class="mt-1 text-sm text-muted-foreground">
            {{
              upload.replacing
                ? `为“${upload.replacing.title}”创建新版本，历史引用保持。`
                : '上传原件后由后台解析，传输完成尚未可检索。'
            }}
          </p>
        </div>
        <Button variant="outline" size="sm" :disabled="upload.busy" @click="upload.close()">
          关闭上传
        </Button>
      </header>
      <form class="space-y-4" @submit.prevent="upload.submit()">
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div class="space-y-1.5">
            <label :for="titleInputId" class="block text-sm font-medium text-foreground">
              资料标题
            </label>
            <Input
              :id="titleInputId"
              :model-value="upload.title"
              maxlength="200"
              required
              :disabled="locked || upload.queue.length > 1"
              @update:model-value="upload.setTitle($event)"
            />
          </div>
          <div class="space-y-1.5">
            <label :for="fileInputId" class="block text-sm font-medium text-foreground">
              原件文件
            </label>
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
          </div>
        </div>
        <p v-if="upload.queue.length > 1" class="text-xs text-muted-foreground">
          已选择 {{ upload.queue.length }} 份文件，各自用文件名作为资料标题，上传后可以重命名。
        </p>
        <p class="text-xs leading-relaxed text-muted-foreground">
          支持TXT、Markdown、PDF、DOCX和PPTX结构解析。OCR按当前解析配置执行，低置信度内容保留待复核标识。
          一次最多100份，每份非空且不超过256MiB；服务端会按当前配置继续校验大小和格式。
        </p>
        <div class="flex flex-wrap items-center gap-2.5">
          <Button
            :disabled="locked || !!submitBlock"
            :title="submitBlock || undefined"
            type="submit"
          >
            {{ upload.replacing ? '上传新的原件版本' : '上传资料' }}
          </Button>
          <Button
            v-if="upload.replacing"
            variant="outline"
            :disabled="upload.busy || upload.unknown"
            @click="upload.cancelReplace()"
          >
            取消替换
          </Button>
        </div>
        <p v-if="upload.phase" class="text-sm text-muted-foreground" role="status">
          {{ upload.phase }}
        </p>
        <ul
          v-if="upload.queue.length"
          class="space-y-1.5 pl-4 text-sm list-disc"
          aria-label="逐文件上传结果"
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
              重试该文件
            </Button>
          </li>
        </ul>
        <Progress
          v-if="upload.busy && upload.total"
          :percentage="uploadPercent"
          aria-label="上传进度"
        />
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
import { computed, ref, useId, watch } from 'vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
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
const locked = computed(() => props.upload.busy || props.upload.unknown || !!props.restriction)
const uploadPercent = computed(() =>
  props.upload.total
    ? Math.min(100, Math.round((props.upload.uploaded / props.upload.total) * 100))
    : 0
)
// 上传按钮因为缺文件或缺标题而置灰时的原因；处理中和待核对另有可见说明。
const submitBlock = computed(() => {
  if (!props.upload.file) return '请先选择原件文件'
  return props.upload.queue.length <= 1 && !props.upload.title.trim() ? '请填写资料标题' : ''
})
function selectFile(event: Event) {
  const input = event.target as HTMLInputElement
  // 超过上限的一批文件没有被接受，文件框不能继续显示它们。
  if (!props.upload.select(Array.from(input.files ?? []))) input.value = ''
}
// 一份原件处理完或被放弃后，文件框跟着清空，和实际待上传的文件保持一致。
watch(
  () => props.upload.file,
  (file) => {
    if (!file && fileInput.value) fileInput.value.value = ''
  }
)
</script>
