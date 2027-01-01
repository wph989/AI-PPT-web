<template>
  <button
    ref="trigger"
    type="button"
    class="flex min-w-0 max-w-full cursor-pointer items-center gap-2 rounded-xl text-left text-[13px] hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
    :class="composer ? 'p-1 hover:bg-card' : 'border border-border p-2 pr-3'"
    :aria-label="(isEn ? 'Open attachment ' : '查看附件 ') + file.filename"
    :title="file.filename"
    @click="open"
  >
    <span
      v-if="picture"
      class="grid shrink-0 place-items-center overflow-hidden rounded-lg bg-secondary/75"
      :class="composer ? 'size-12' : 'h-24 w-32'"
    >
      <img
        v-if="src"
        :src="src"
        :alt="file.filename"
        class="size-full min-h-0 min-w-0 object-contain"
      />
      <LoaderCircle v-else-if="busy" class="size-4 motion-safe:animate-spin" aria-hidden="true" />
      <ImageIcon v-else class="size-5 text-muted-foreground" aria-hidden="true" />
    </span>
    <FileText v-else class="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
    <span class="min-w-0 truncate" :class="!composer && 'max-w-56'">{{ file.filename }}</span>
  </button>
  <Dialog
    v-if="show"
    :title="file.filename"
    :trigger="trigger"
    :size="picture ? 'xl' : 'lg'"
    show-close
    class="[overflow-wrap:anywhere]"
    @dismiss="close"
  >
    <div class="min-h-0 space-y-3">
      <div
        v-if="src"
        class="flex min-h-24 items-center justify-center overflow-hidden rounded-xl bg-secondary/55"
      >
        <img :src="src" :alt="file.filename" class="max-h-[55vh] max-w-full object-contain" />
      </div>
      <p v-else-if="busy" role="status" class="py-7 text-center text-sm text-muted-foreground">
        {{ isEn ? 'Loading file…' : '正在读取附件…' }}
      </p>
      <div v-else-if="excerpt" class="space-y-2">
        <pre
          tabindex="0"
          class="max-h-[50vh] overflow-y-auto overscroll-contain rounded-xl bg-secondary/60 p-4 text-[13px] leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]"
          >{{ excerpt.text }}</pre>
        <p v-if="excerpt.clipped" class="text-xs text-muted-foreground">
          {{
            isEn
              ? 'Showing the first 32,000 characters. Download to read the full file.'
              : '已显示前 32,000 个字符，下载后可查看全文。'
          }}
        </p>
      </div>
      <p v-else-if="asset && !error" class="py-7 text-center text-sm text-muted-foreground">
        {{ isEn ? 'Download this document to view it.' : '下载后可查看这份文档。' }}
      </p>
      <div
        v-if="error"
        role="alert"
        class="flex items-center justify-between gap-2 text-sm text-destructive"
      >
        <span>{{ error }}</span>
        <Button variant="outline" size="sm" :disabled="busy" @click="load()">{{
          isEn ? 'Retry' : '重试'
        }}</Button>
      </div>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <span v-if="asset" class="mr-auto text-xs text-muted-foreground">{{
          formatSize(asset.sizeBytes)
        }}</span>
        <Button v-if="asset" variant="outline" size="sm" :disabled="busy" @click="download">
          <Download class="size-4" />{{ isEn ? 'Download' : '下载' }}
        </Button>
        <Button v-if="!composer && asset" size="sm" :disabled="busy || !!reason" @click="addAgain">
          <Paperclip class="size-4" />{{ isEn ? 'Attach again' : '再次附加' }}
        </Button>
      </div>
      <p
        v-if="!composer && asset && reason"
        role="status"
        class="text-right text-xs text-muted-foreground"
      >
        {{ reason }}
      </p>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, toRaw, watch } from 'vue'
import { Download, FileText, Image as ImageIcon, LoaderCircle, Paperclip } from '@lucide/vue'
import type { Asset } from '@aippt/protocol/types'
import Dialog from '@/components/ui/Dialog.vue'
import Button from '@/components/ui/Button.vue'
import { useSession } from '@/modules/identity/session'
import { isImageName, localPreviews } from '@/modules/conversations/files'
import type { ChatFile } from '@/modules/conversations/options'
import {
  downloadAttachment,
  getAttachment,
  previewAttachment,
} from '@/modules/conversations/attachment-preview'

const props = defineProps<{
  file: ChatFile
  isEn: boolean
  composer?: boolean
  selected?: ChatFile[]
  locked?: boolean
}>()
const emit = defineEmits<{ attach: [file: ChatFile] }>()
const session = useSession()
const picture = computed(() => isImageName(props.file.filename))
const trigger = ref<HTMLButtonElement>()
const show = ref(false)
const busy = ref(false)
const src = ref('')
const error = ref('')
const asset = shallowRef<Asset>()
const excerpt = shallowRef<{ text: string; clipped: boolean }>()
const reason = computed(() => {
  const files = props.selected ?? []
  if (props.locked) return props.isEn ? 'Wait until sending finishes.' : '请在消息送达后再附加。'
  if (files.some((f) => f.assetId === props.file.assetId))
    return props.isEn ? 'Already attached.' : '已在输入框中。'
  if (files.length >= 20) return props.isEn ? '20 files already attached.' : '已添加 20 个附件。'
  if (picture.value && files.filter((f) => isImageName(f.filename)).length >= 4)
    return props.isEn ? '4 images already attached.' : '已添加 4 张图片。'
  return ''
})

function formatSize(size: number) {
  return size < 1024
    ? size + ' B'
    : size < 1024 * 1024
      ? Math.ceil(size / 1024) + ' KB'
      : (size / (1024 * 1024)).toFixed(1) + ' MB'
}
let revision = 0
let observer: IntersectionObserver | undefined
let near = false
let localAllowed = true
function clear(keepRecord = false) {
  revision++
  busy.value = false
  if (src.value) URL.revokeObjectURL(src.value)
  src.value = ''
  if (!keepRecord) asset.value = undefined
  excerpt.value = undefined
  error.value = ''
}
async function run(action: 'preview' | 'download' | 'attach') {
  if (busy.value) return
  const version = ++revision
  const context = {
    workspaceId: session.activeScope === 'personal' ? undefined : session.activeScope,
    valid: () => revision === version,
    isEn: props.isEn,
  }
  busy.value = true
  error.value = ''
  let readable = false
  try {
    const record = await getAttachment(props.file, context)
    if (!context.valid()) return
    asset.value = record
    readable = true
    if (action === 'attach') {
      if (!reason.value) {
        busy.value = false
        emit('attach', props.file)
        close()
      }
      return
    }
    if (action === 'download') return await downloadAttachment(record, context)
    if (src.value) return
    const preview = await previewAttachment(record, context)
    if (!context.valid() || !preview) return
    if (preview.image) src.value = URL.createObjectURL(preview.image)
    else excerpt.value = preview
  } catch (failure) {
    if (context.valid()) {
      // 资产可读但下载被拒绝时仍能附上原文件。失去资产访问权时连同缩略图一起清理。
      clear(readable)
      localAllowed = false
      error.value =
        failure instanceof Error
          ? failure.message
          : props.isEn
            ? 'Could not open the file.'
            : '无法读取附件。'
    }
  } finally {
    if (context.valid()) busy.value = false
  }
}
function load() {
  void run('preview')
}
function download() {
  void run('download')
}
function addAgain() {
  void run('attach')
}
function open() {
  show.value = true
  if (!busy.value) load()
}
function close() {
  show.value = false
  if (!near || !picture.value || busy.value) {
    clear()
    thumbnail()
  }
}
function thumbnail() {
  if (!near || !picture.value || src.value || busy.value) return
  const local = localAllowed && localPreviews.get(toRaw(props.file))
  if (local) src.value = URL.createObjectURL(local)
  else load()
}
watch(
  [() => session.me?.user.id, () => session.activeScope],
  () => {
    localAllowed = false
    show.value = false
    clear()
  },
  { flush: 'sync' }
)
watch(
  () => props.file.assetId,
  () => {
    show.value = false
    clear()
    thumbnail()
  },
  { flush: 'sync' }
)
onMounted(() => {
  if (!picture.value || !trigger.value) return
  // 长对话只为视口附近的图片申请凭证，滚出后释放对象地址，草稿里一直只保存文件身份。
  observer = new IntersectionObserver(
    ([entry]) => {
      near = !!entry?.isIntersecting
      if (near) thumbnail()
      else if (!show.value) clear()
    },
    { rootMargin: '240px' }
  )
  observer.observe(trigger.value)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  clear()
})
</script>
