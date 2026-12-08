<template>
  <Dialog
    size="lg"
    labelledby="template-editor-title"
    :trigger="trigger"
    :aria-busy="busy"
    @dismiss="close"
  >
    <header class="flex items-center justify-between gap-4 border-b border-border pb-4">
      <DialogTitle
        as="h2"
        id="template-editor-title"
        ref="heading"
        tabindex="-1"
        class="text-lg font-semibold text-foreground focus:not(:focus-visible):outline-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:rounded-sm"
      >
        {{ translate('templates.detail.import') }}
      </DialogTitle>
      <Button
        variant="outline"
        size="sm"
        :disabled="busy"
        :title="busy ? translate('templates.detail.busyClose') : undefined"
        @click="close"
      >
        {{ translate('templates.detail.close') }}
      </Button>
    </header>
    <div class="mt-4 space-y-3">
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
      <Alert v-if="!allowed" tone="warning" role="status">
        {{ translate('templates.detail.importPermission') }}
      </Alert>
      <Alert v-if="recoveryBlocked" tone="warning" role="status">
        {{ translate('templates.detail.recoveryUnreadable') }}
      </Alert>
      <form
        v-if="allowed && !recoveryBlocked"
        class="grid grid-cols-1 gap-4 sm:grid-cols-2"
        @submit.prevent="start"
      >
        <FormField :id="nameId" :label="translate('templates.detail.name')">
          <Input :id="nameId" v-model="name" :disabled="busy || !!state" required maxlength="120" />
        </FormField>
        <FormField :id="aspectRatioId" :label="translate('templates.detail.ratio')">
          <Select
            :id="aspectRatioId"
            v-model="aspectRatio"
            :options="aspectRatioOptions"
            :disabled="busy || !!state"
            class="w-full"
          />
        </FormField>
        <label
          :class="[
            'sm:col-span-2 grid gap-2 rounded-xl border border-dashed bg-secondary p-5 text-sm font-medium text-foreground cursor-pointer transition-colors hover:border-primary/60',
            draggingFile ? 'border-primary bg-[var(--status-brand-bg)]' : 'border-border',
          ]"
          @dragover.prevent="draggingFile = !busy && !state"
          @dragleave="draggingFile = false"
          @drop.prevent="dropFile"
        >
          {{ translate('templates.detail.originalPptx') }}
          <input
            v-if="!state"
            type="file"
            accept=".pptx"
            :disabled="busy"
            required
            class="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-lg file:border file:border-border file:bg-card file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-foreground hover:file:bg-accent"
            @change="selectFile"
          />
          <span v-else class="break-all text-xs font-normal text-muted-foreground">
            {{ state.input.filename }} · {{ formatSize(state.input.sizeBytes) }}
            {{ translate('templates.detail.fileKept') }}
          </span>
        </label>
        <div class="sm:col-span-2 flex flex-wrap items-center gap-2.5 pt-1">
          <Button type="submit" :disabled="!!submitReason" :title="submitReason || undefined">
            {{ translate('templates.detail.import') }}
          </Button>
          <Button
            v-if="state && !state.accepted && !state.templateRejected"
            variant="outline"
            :disabled="busy"
            @click="resume"
          >
            {{ translate('templates.detail.verifyRequest') }}
          </Button>
          <Button
            v-if="state && (!state.template || state.accepted || state.templateRejected)"
            variant="outline"
            :disabled="busy"
            @click="reset"
          >
            {{
              state.accepted || state.templateRejected
                ? translate('templates.detail.endImport')
                : translate('templates.detail.discardImport')
            }}
          </Button>
        </div>

        <p
          v-if="state?.accepted"
          class="sm:col-span-2 text-xs leading-relaxed text-muted-foreground"
        >
          {{ translate('templates.detail.importAcceptedHint') }}
        </p>
        <p v-else-if="state" class="sm:col-span-2 text-xs leading-relaxed text-muted-foreground">
          {{ translate('templates.detail.importRetainedHint') }}
        </p>
      </form>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { DialogTitle } from 'reka-ui'
import { translate } from './messages'

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  triggerRef,
  useId,
  watch,
} from 'vue'
import type { Accepted, TemplateInput } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import { useSession } from '../identity/session'
import { ApiError } from '../shared/api'
import { fileSha256 } from '../shared/asset-upload'
import { formatSize } from '../shared/format'
import { resumeTemplateImport, templateMime, type TemplateImport } from './template-import'
import {
  readTemplateImport,
  removeTemplateImport,
  saveTemplateImport,
} from './template-import-recovery'

/**
 * 导入模板（个人或当前有权限的团队）：选择 PPTX 原件，上传并交后台验证。
 * 原文件和各步请求身份先落在本机；结果不明或中途关闭后，重新打开可以按原请求继续核对。
 */
const props = defineProps<{
  /** 打开窗口的按钮；关闭后焦点回到这里。 */
  trigger?: HTMLElement | null
  workspaceId?: string | null
  actions?: string[]
}>()
const emit = defineEmits<{ close: []; accepted: [receipt: Accepted] }>()
const session = useSession(),
  ownerId = session.me!.user.id
const state = shallowRef<TemplateImport | null>(null),
  file = shallowRef<File | null>(null)
const name = ref(''),
  aspectRatio = ref<TemplateInput['aspectRatio']>('16:9'),
  heading = ref<HTMLElement>(),
  nameId = useId(),
  aspectRatioId = useId()
const aspectRatioOptions = [
  { label: '16:9', value: '16:9' as const },
  { label: '4:3', value: '4:3' as const },
]
const busy = ref(true),
  draggingFile = ref(false),
  error = ref(''),
  notice = ref(''),
  denied = ref(false),
  recoveryBlocked = ref(false)
let active = true
const effectiveActions = computed(() => props.actions ?? session.me?.personalActions ?? [])
const allowed = computed(
  () =>
    !denied.value &&
    session.me?.user.id === ownerId &&
    ['template.create', 'asset.create', 'asset.owner'].every((action) =>
      effectiveActions.value.includes(action)
    )
)
const valid = () => active && allowed.value
const submitReason = computed(() => {
  if (state.value) return translate('templates.detail.importPending')
  if (!file.value) return translate('templates.detail.chooseFile')
  if (!name.value.trim()) return translate('templates.detail.enterName')
  return busy.value ? translate('templates.detail.busy') : ''
})
async function close() {
  // 上传在途时保留窗口；结果未知但已持久化的原文件仍可在重新打开后核对。
  if (busy.value) return
  if (state.value?.accepted && valid()) {
    // 已受理的导入没有需要核对的内容：关闭即结束本地记录，下次打开直接准备新的导入。
    // 清理失败不妨碍关闭，记录留着时下次仍显示“已受理”，可以手动结束。
    busy.value = true
    await removeTemplateImport(ownerId).catch(() => undefined)
  }
  emit('close')
}
async function clearPrivate() {
  state.value = null
  file.value = null
  name.value = ''
  notice.value = ''
  await removeTemplateImport(ownerId).catch(() => {
    if (active) error.value = translate('templates.detail.localCleanupFailed')
  })
}
watch(
  allowed,
  (value) => {
    if (!value) void clearPrivate()
  },
  { flush: 'sync' }
)
async function failure(value: unknown) {
  if (!active) return
  notice.value = ''
  if (value instanceof ApiError && [401, 403].includes(value.status)) {
    denied.value = true
    await clearPrivate()
  }
  if (active)
    error.value =
      (value instanceof Error ? value.message : translate('templates.detail.requestUnconfirmed')) +
      (allowed.value && state.value
        ? state.value.templateRejected
          ? translate('templates.detail.endImportHint')
          : translate('templates.detail.verifyImportHint')
        : '')
}
function selectFile(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null
  if (file.value && !name.value) name.value = file.value.name.replace(/\.pptx$/i, '').slice(0, 120)
}
function dropFile(event: DragEvent) {
  draggingFile.value = false
  if (busy.value || state.value) return
  const dropped = Array.from(event.dataTransfer?.files ?? []).find((item) =>
    item.name.toLowerCase().endsWith('.pptx')
  )
  if (!dropped) return
  file.value = dropped
  if (!name.value) name.value = dropped.name.replace(/\.pptx$/i, '').slice(0, 120)
}
async function persist() {
  if (!state.value || !valid())
    throw new Error(translate('templates.detail.importPermissionChanged'))
  await saveTemplateImport(state.value, valid)
  if (valid()) triggerRef(state)
}
/** 按本机记录继续导入；首次提交和“核对上次请求”走同一条路。 */
async function run() {
  const result = await resumeTemplateImport(state.value!, persist, valid, (text) => {
    if (valid()) notice.value = text
  })
  if (!valid()) return
  triggerRef(state)
  if (result) {
    notice.value = translate('templates.detail.importAccepted', { taskId: result.taskId })
    emit('accepted', result)
  }
}
/** 占用窗口执行一步；失败原因统一交给 failure 说明。 */
async function guarded(action: () => Promise<void>) {
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch (value) {
    await failure(value)
  } finally {
    if (active) busy.value = false
  }
}
async function start() {
  if (submitReason.value || recoveryBlocked.value || !valid() || !file.value) return
  const original = file.value
  await guarded(async () => {
    if (!/\.pptx$/i.test(original.name) || !original.size)
      throw new Error(translate('templates.detail.invalidPptx'))
    notice.value = translate('templates.detail.calculatingDigest')
    const sha256 = await fileSha256(original)
    if (!valid()) return
    state.value = {
      ownerId,
      blob: original,
      name: name.value.trim(),
      aspectRatio: aspectRatio.value,
      input: {
        purpose: 'template',
        filename: original.name,
        mimeType: templateMime,
        sizeBytes: original.size,
        sha256,
        visibility: props.workspaceId ? 'workspace' : 'private',
        workspaceId: props.workspaceId ?? null,
      },
      createKey: crypto.randomUUID(),
      completeKey: crypto.randomUUID(),
      templateKey: crypto.randomUUID(),
    }
    await run()
  })
}
async function resume() {
  if (!busy.value && valid() && state.value) await guarded(run)
}
async function reset() {
  if (
    busy.value ||
    !valid() ||
    (state.value?.template && !state.value.accepted && !state.value.templateRejected)
  )
    return
  await guarded(async () => {
    await removeTemplateImport(ownerId)
    if (!valid()) return
    state.value = null
    file.value = null
    name.value = ''
    notice.value = ''
    // 被点击的按钮随记录一起消失：把焦点交回标题。
    await nextTick()
    heading.value?.focus()
  })
}
onMounted(async () => {
  try {
    if (!valid()) return
    const saved = await readTemplateImport(ownerId)
    if (!valid()) return
    state.value = saved
    if (saved) {
      name.value = saved.name
      aspectRatio.value = saved.aspectRatio
      const scopeMismatch = (saved.input.workspaceId ?? null) !== (props.workspaceId ?? null)
      notice.value = saved.accepted
        ? translate('templates.detail.importAccepted', { taskId: saved.accepted.taskId })
        : saved.templateRejected
          ? translate('templates.detail.creationRejectedRetry')
          : scopeMismatch
            ? translate('templates.detail.importScopeRecovered', {
                scope: saved.input.workspaceId
                  ? translate('templates.detail.team')
                  : translate('templates.detail.personal'),
              })
            : translate('templates.detail.importRestored')
    }
  } catch (value) {
    recoveryBlocked.value = true
    await failure(value)
  } finally {
    if (active) busy.value = false
  }
})
onBeforeUnmount(() => {
  active = false
  file.value = null
  state.value = null
})
</script>
