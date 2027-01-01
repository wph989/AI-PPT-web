<template>
  <Dialog
    :trigger="view.trigger"
    :title="current.name"
    :size="editing || table.length ? 'xl' : 'lg'"
    :close-disabled="uploading"
    :aria-busy="uploading"
    show-close
    class="[overflow-wrap:anywhere]"
    @dismiss="dismiss"
    @keydown="saveShortcut"
  >
    <template #header-actions>
      <CopyButton
        :text="current.content"
        :title="isEn ? 'Copy file contents' : '复制文件内容'"
        :is-en="isEn"
      />
      <Button
        v-if="original.format !== 'csv' || table.length"
        size="sm"
        variant="ghost"
        :disabled="uploading"
        @click="toggle"
      >
        <component :is="editing ? Eye : Pencil" class="size-3.5" aria-hidden="true" />
        {{
          editing
            ? isEn
              ? 'Preview'
              : '预览'
            : changed
              ? isEn
                ? 'Keep editing'
                : '继续编辑'
              : isEn
                ? 'Edit a copy'
                : '编辑副本'
        }}
      </Button>
      <Button
        size="sm"
        variant="outline"
        :disabled="!current.content.trim()"
        aria-keyshortcuts="Control+s Meta+s"
        :title="isEn ? 'Download (Ctrl+S)' : '下载 (Ctrl+S)'"
        @click="download"
      >
        <Download class="size-3.5" aria-hidden="true" /> {{ isEn ? 'Download' : '下载' }}
      </Button>
    </template>
    <WorkFileTable
      v-if="table.length"
      v-model="table"
      :is-en="isEn"
      :busy="uploading"
      :editing="editing"
    />
    <div
      v-else-if="editing"
      class="grid min-h-0 flex-1 gap-5"
      :class="markdown ? 'grid-cols-2' : 'grid-cols-1'"
    >
      <div class="flex min-h-0 flex-col gap-2">
        <span class="text-xs font-medium text-muted-foreground">{{
          markdown ? 'Markdown' : isEn ? 'Plain text' : '纯文本'
        }}</span>
        <textarea
          ref="source"
          v-model="text"
          :disabled="uploading"
          :aria-label="isEn ? 'Document contents' : '文档内容'"
          autofocus
          class="h-[min(54vh,510px)] min-h-0 w-full resize-none rounded-xl border border-border bg-secondary/30 p-4 text-[15px] leading-7 outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring"
          spellcheck="false"
        />
      </div>
      <div v-if="markdown" class="flex min-h-0 flex-col gap-2">
        <span class="text-xs font-medium text-muted-foreground">{{
          isEn ? 'Preview' : '预览'
        }}</span>
        <div
          class="h-[min(54vh,510px)] overflow-auto overscroll-contain px-1 py-3 text-[15px]"
          tabindex="0"
          role="region"
          :aria-label="isEn ? 'Document preview' : '文档预览'"
        >
          <AssistantReply :text="preview" :is-en="isEn" />
        </div>
      </div>
    </div>
    <div v-else class="min-h-0 overflow-auto px-1 py-2" tabindex="0">
      <AssistantReply v-if="markdown" :text="text" :is-en="isEn" class="text-[15px]" />
      <pre v-else class="whitespace-pre-wrap font-sans text-sm leading-7">{{ text }}</pre>
    </div>
    <div class="mt-4 flex shrink-0 items-center justify-between gap-5 border-t border-border pt-4">
      <div class="min-w-0 text-[13px] leading-5 text-muted-foreground">
        <p v-if="error" role="alert" class="text-destructive">{{ error }}</p>
        <p v-else-if="uploading" role="status">
          {{ isEn ? 'Preparing attachment…' : '正在准备附件…' }}
        </p>
        <p v-else-if="issue || invalid">{{ issue || invalid }}</p>
        <p v-else-if="enableReader">
          {{
            isEn
              ? 'Attaching enables file reading. Your message stays in the composer.'
              : '添加后会开启阅读附件，提问仍保留在输入框。'
          }}
        </p>
        <p v-else>
          {{
            isEn
              ? 'The original stays in this chat. Attach a private copy to your next message.'
              : '原文保留在对话中。可以把副本作为私有附件添加到下一条提问。'
          }}
        </p>
      </div>
      <Button :disabled="!!issue || !!invalid" :loading="uploading" @click="attach">
        <Paperclip v-if="!uploading" class="size-4" aria-hidden="true" />
        {{ isEn ? 'Attach to message' : '添加到提问' }}
      </Button>
    </div>
    <Dialog
      v-if="question"
      role="alertdialog"
      :title="isEn ? 'Discard your changes?' : '放弃对副本的修改？'"
      :description="
        isEn
          ? 'You can download the copy or attach it before closing.'
          : '关闭前可以先下载副本，或将它添加到提问中。'
      "
      @dismiss="question = false"
    >
      <div class="flex justify-end gap-2">
        <Button variant="outline" autofocus @click="question = false">{{
          isEn ? 'Keep editing' : '继续编辑'
        }}</Button>
        <Button variant="destructive" @click="emit('close')">{{
          isEn ? 'Discard changes' : '放弃修改'
        }}</Button>
      </div>
    </Dialog>
  </Dialog>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { Download, Eye, Paperclip, Pencil } from '@lucide/vue'
import Dialog from '@/components/ui/Dialog.vue'
import Button from '@/components/ui/Button.vue'
import { uploadAttachment, fileTypes } from '@/modules/conversations/files'
import type { ChatFile } from '@/modules/conversations/options'
import {
  csvRows,
  downloadWorkFile,
  editedCsv,
  workCopyName,
  type WorkFileView,
} from '@/modules/conversations/work-files'
import WorkFileTable from './WorkFileTable.vue'
import CopyButton from './CopyButton.vue'
import AssistantReply from './AssistantReply.vue'

const props = defineProps<{
  view: WorkFileView
  files: ChatFile[]
  isEn: boolean
  enableReader: boolean
  issue: string
}>()
const emit = defineEmits<{ close: []; attach: [file: ChatFile] }>()
const original = props.view.file
const markdown = original.format === 'md'
const table = ref(original.format === 'csv' ? csvRows(original.content) : [])
const text = ref(original.content)
const source = ref<HTMLTextAreaElement>()
const editing = ref(!!props.view.edit)
const preview = ref(original.content)
const uploading = ref(false)
const error = ref('')
const question = ref(false)
const names = computed(() => props.files.map((file) => file.filename))
const serialized = computed(() => (table.value.length ? editedCsv(table.value) : text.value))
const baseline = serialized.value
const changed = computed(() => serialized.value !== baseline)
const current = computed(() =>
  changed.value
    ? {
        format: original.format,
        name: workCopyName(original, names.value, props.isEn),
        content: serialized.value,
      }
    : original
)
const invalid = computed(() => {
  if (!current.value.content.trim())
    return props.isEn ? 'Enter some text before attaching.' : '请先填写文档内容。'
  if (table.value[0]?.some((header) => !header.trim()))
    return props.isEn ? 'Add a header for each column.' : '请为每列填写标题。'
  return ''
})
const downloaded = ref('')
const unsaved = computed(() => changed.value && current.value.content !== downloaded.value)
let disposed = false

// Markdown 实时预览稍后绘制，不阻塞连续输入。复制、下载和上传始终读当前原文。
watch(text, (value, _, cleanup) => {
  if (!markdown) return
  const timer = window.setTimeout(() => {
    preview.value = value
  }, 120)
  cleanup(() => window.clearTimeout(timer))
})
watch(serialized, () => {
  error.value = ''
})
function protect(event: BeforeUnloadEvent) {
  event.preventDefault()
  event.returnValue = true
}
watch(unsaved, (dirty, _, cleanup) => {
  if (!dirty) return
  window.addEventListener('beforeunload', protect)
  cleanup(() => window.removeEventListener('beforeunload', protect))
})
onBeforeUnmount(() => {
  disposed = true
})
async function toggle() {
  editing.value = !editing.value
  await nextTick()
  if (editing.value) source.value?.focus()
}
function dismiss() {
  if (unsaved.value) question.value = true
  else emit('close')
}
function saveShortcut(event: KeyboardEvent) {
  if (
    !(event.ctrlKey || event.metaKey) ||
    event.key.toLowerCase() !== 's' ||
    event.altKey ||
    event.shiftKey ||
    event.isComposing
  )
    return
  // 只接管副本窗口内的保存键，避免同时保存外层的演示文稿或下载网页。
  event.preventDefault()
  event.stopPropagation()
  if (!question.value && !event.repeat) download()
}
function download() {
  if (!current.value.content.trim()) return
  downloadWorkFile(current.value)
  downloaded.value = current.value.content
}
async function attach() {
  if (uploading.value || props.issue || invalid.value) return
  const check = () => {
    if (disposed || props.issue) throw new Error(props.issue || '已取消添加附件。')
  }
  uploading.value = true
  error.value = ''
  try {
    const { content, format, name } = current.value
    const filename = names.value.includes(name)
      ? workCopyName(original, names.value, props.isEn)
      : name
    const file = await uploadAttachment(
      new File([content], filename, { type: fileTypes[format] }),
      check
    )
    check()
    if (props.files.some((item) => item.assetId === file.assetId))
      throw new Error(props.isEn ? 'This file is already attached.' : '这个文件已在提问中。')
    emit('attach', file)
  } catch (cause) {
    if (!disposed)
      error.value =
        cause instanceof Error
          ? cause.message
          : props.isEn
            ? 'Could not attach the file.'
            : '添加附件失败，请重试。'
  } finally {
    uploading.value = false
  }
}
</script>
