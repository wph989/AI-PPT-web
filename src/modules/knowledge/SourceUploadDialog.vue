<template>
  <ModalDialog
    id="source-upload-form"
    class="resource-dialog"
    labelledby="source-upload-title"
    :trigger="trigger"
    :aria-busy="upload.busy"
    @dismiss="upload.close()"
  >
    <header class="source-heading">
      <div>
        <h2 id="source-upload-title" tabindex="-1">
          {{ upload.replacing ? '替换资料原件' : '添加文档' }}
        </h2>
        <p class="muted">
          {{
            upload.replacing
              ? `为“${upload.replacing.title}”创建新版本，历史引用保持。`
              : '上传原件后由后台解析，传输完成尚未可检索。'
          }}
        </p>
      </div>
      <ElButton :disabled="upload.busy" @click="upload.close()" native-type="button">
        关闭上传
      </ElButton>
    </header>
    <form class="source-upload" @submit.prevent="upload.submit()">
      <label
        >资料标题<input
          :value="upload.title"
          maxlength="200"
          required
          :disabled="locked || upload.queue.length > 1"
          @input="upload.setTitle(($event.target as HTMLInputElement).value)"
      /></label>
      <p v-if="upload.queue.length > 1" class="muted">
        已选择 {{ upload.queue.length }} 份文件，各自用文件名作为资料标题，上传后可以重命名。
      </p>
      <label
        >原件文件<input
          ref="fileInput"
          type="file"
          accept=".txt,.md,.markdown,.docx,.pptx,.pdf"
          :multiple="!upload.replacing"
          :disabled="locked"
          @change="selectFile"
      /></label>
      <p class="muted">
        支持TXT、Markdown、PDF、DOCX和PPTX结构解析。OCR按当前解析配置执行，低置信度内容保留待复核标识。
        一次最多100份，每份非空且不超过256MiB；服务端会按当前配置继续校验大小和格式。
      </p>
      <ElButton
        :disabled="locked || !!submitBlock"
        :title="submitBlock || undefined"
        native-type="submit"
        type="primary"
      >
        {{ upload.replacing ? '上传新的原件版本' : '上传资料' }}
      </ElButton>
      <ElButton
        v-if="upload.replacing"
        native-type="button"
        :disabled="upload.busy || upload.unknown"
        @click="upload.cancelReplace()"
      >
        取消替换
      </ElButton>
      <p v-if="upload.phase" role="status">{{ upload.phase }}</p>
      <ul v-if="upload.queue.length" aria-label="逐文件上传结果">
        <li v-for="entry in upload.queue" :key="entry.id">
          {{ entry.file.name }} · {{ entry.message }}
          <TaskLink v-if="entry.taskId" :task-id="entry.taskId" :can-read="canReadTask" />
          <ElButton
            v-if="entry.status === 'failed'"
            native-type="button"
            :disabled="upload.busy || upload.unknown"
            @click="upload.retry(entry)"
          >
            重试该文件
          </ElButton>
        </li>
      </ul>
      <progress
        v-if="upload.busy && upload.total"
        :value="upload.uploaded"
        :max="upload.total"
        aria-label="上传进度"
      ></progress>
    </form>
    <p v-if="upload.error" class="error" role="alert">{{ upload.error }}</p>
    <p v-if="upload.notice" role="status">{{ upload.notice }}</p>
    <SourceUploadUnknown v-if="upload.unknown" :upload="upload" :restriction="restriction" />
  </ModalDialog>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElButton } from 'element-plus'
import ModalDialog from '../ui/ModalDialog.vue'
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
const fileInput = ref<HTMLInputElement>()
const locked = computed(() => props.upload.busy || props.upload.unknown || !!props.restriction)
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
<style scoped>
.source-upload {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 16px;
  padding: 20px 0;
  border-bottom: 1px solid var(--ui-border);
}
.source-upload label {
  display: grid;
  gap: 8px;
  width: min(360px, 40%);
}
.source-upload p {
  flex-basis: 100%;
  margin: 0;
}
</style>
