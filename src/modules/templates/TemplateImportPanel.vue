<template>
  <dialog
    ref="dialog"
    class="resource-dialog template-import-dialog"
    aria-labelledby="template-editor-title"
    :aria-busy="busy"
    @cancel.prevent="close"
  >
    <header>
      <h2 id="template-editor-title" ref="heading" tabindex="-1">导入模板</h2>
      <ElButton :disabled="busy" @click="close" native-type="button">关闭</ElButton>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!allowed" role="status">导入需要个人模板创建、资产创建和上传管理权限。</p>
    <p v-if="recoveryBlocked" role="status">
      本地恢复记录不可读，未发送新请求；请检查浏览器存储后重新打开。
    </p>
    <form v-if="allowed && !recoveryBlocked" class="template-import-form" @submit.prevent="start">
      <label
        >模板名称<input v-model="name" :disabled="busy || !!state" required maxlength="120"
      /></label>
      <label class="template-file-field"
        >模板原件（PPTX）<input
          v-if="!state"
          type="file"
          accept=".pptx"
          :disabled="busy"
          required
          @change="selectFile"
        />
        <span v-else class="original-file"
          >{{ state.input.filename }} · {{ formatSize(state.input.sizeBytes) }} · 原文件已保留</span
        >
      </label>
      <label
        >页面比例<select v-model="aspectRatio" :disabled="busy || !!state">
          <option value="16:9">16:9</option>
          <option value="4:3">4:3</option>
        </select></label
      >
      <div class="row-actions template-import-actions">
        <ElButton
          class="primary"
          :disabled="busy || !!state || !file || !name.trim()"
          native-type="submit"
          type="primary"
        >
          提交验证
        </ElButton>
        <ElButton
          v-if="state && !state.accepted && !state.templateRejected"
          native-type="button"
          :disabled="busy"
          @click="resume"
        >
          核对上次请求
        </ElButton>
        <ElButton
          v-if="state && (!state.template || state.accepted || state.templateRejected)"
          native-type="button"
          :disabled="busy"
          @click="reset"
        >
          {{ state.accepted || state.templateRejected ? '结束本次导入' : '放弃本地导入' }}
        </ElButton>
      </div>
      <p class="muted">
        先上传原件并校验摘要，再交后台隔离验证。验证通过后才创建模板；模板仍需完成布局确认与发布。
      </p>
      <p v-if="state" class="muted">
        关闭或刷新会保留原文件和请求。核对会继续原请求；放弃本地导入不会取消已受理的上传验证，临时资产按后台策略清理。
      </p>
    </form>
  </dialog>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  triggerRef,
  watch,
} from 'vue'
import type { Accepted, TemplateInput } from '@aippt/protocol/types'
import { ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import { fileSha256 } from '../shared/asset-upload'
import { resumeTemplateImport, templateMime, type TemplateImport } from './template-import'
import {
  readTemplateImport,
  removeTemplateImport,
  saveTemplateImport,
} from './template-import-recovery'

const emit = defineEmits<{ close: []; accepted: [receipt: Accepted] }>()
const dialog = ref<HTMLDialogElement>()
function close() {
  // 上传在途时保留窗口；结果未知但已持久化的原文件仍可在重新打开后核对。
  if (!busy.value) emit('close')
}
const session = useSession(),
  ownerId = session.me!.user.id
const state = shallowRef<TemplateImport | null>(null),
  file = shallowRef<File | null>(null)
const name = ref(''),
  aspectRatio = ref<TemplateInput['aspectRatio']>('16:9'),
  heading = ref<HTMLElement>()
const busy = ref(true),
  error = ref(''),
  notice = ref(''),
  denied = ref(false),
  recoveryBlocked = ref(false)
let active = true
const allowed = computed(
  () =>
    !denied.value &&
    session.me?.user.id === ownerId &&
    ['template.create', 'asset.create', 'asset.owner'].every((action) =>
      session.me!.personalActions.includes(action)
    )
)
const valid = () => active && allowed.value
const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MiB`
}
async function clearPrivate() {
  state.value = null
  file.value = null
  name.value = ''
  notice.value = ''
  await removeTemplateImport(ownerId).catch(() => {
    if (active) error.value = '本地原件清理失败，请清除本站浏览器存储。'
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
      (value instanceof Error ? value.message : '请求尚未确认。') +
      (allowed.value && state.value
        ? state.value.templateRejected
          ? ' 可结束本次导入后重新准备。'
          : ' 原请求已保留，请核对上次请求。'
        : '')
}
function selectFile(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null
  if (file.value && !name.value) name.value = file.value.name.replace(/\.pptx$/i, '').slice(0, 120)
}
async function persist() {
  if (!state.value || !valid()) throw new Error('模板导入资格已变化。')
  await saveTemplateImport(state.value, valid)
  if (valid()) triggerRef(state)
}
async function start() {
  if (
    busy.value ||
    recoveryBlocked.value ||
    !valid() ||
    state.value ||
    !file.value ||
    !name.value.trim()
  )
    return
  busy.value = true
  error.value = ''
  try {
    const original = file.value
    if (!/\.pptx$/i.test(original.name) || !original.size)
      throw new Error('请选择非空的.pptx文件；旧版.ppt请先在PowerPoint或WPS中另存为.pptx。')
    notice.value = '正在计算原件摘要…'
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
        visibility: 'private',
        workspaceId: null,
      },
      createKey: crypto.randomUUID(),
      completeKey: crypto.randomUUID(),
      templateKey: crypto.randomUUID(),
    }
    await run()
  } catch (value) {
    await failure(value)
  } finally {
    if (active) busy.value = false
  }
}
async function run() {
  const result = await resumeTemplateImport(state.value!, persist, valid, (text) => {
    if (valid()) notice.value = text
  })
  if (!valid()) return
  triggerRef(state)
  if (result) {
    notice.value = `模板已受理验证，任务 ${result.taskId}`
    emit('accepted', result)
  }
}
async function resume() {
  if (busy.value || !valid() || !state.value) return
  busy.value = true
  error.value = ''
  try {
    await run()
  } catch (value) {
    await failure(value)
  } finally {
    if (active) busy.value = false
  }
}
async function reset() {
  if (
    busy.value ||
    !valid() ||
    (state.value?.template && !state.value.accepted && !state.value.templateRejected)
  )
    return
  busy.value = true
  try {
    await removeTemplateImport(ownerId)
    if (!valid()) return
    state.value = null
    file.value = null
    name.value = ''
    notice.value = ''
    error.value = ''
    await nextTick()
    heading.value?.focus()
  } catch (value) {
    await failure(value)
  } finally {
    if (active) busy.value = false
  }
}
onMounted(async () => {
  await nextTick()
  dialog.value?.showModal()
  heading.value?.focus()
  try {
    if (!valid()) return
    const saved = await readTemplateImport(ownerId)
    if (!valid()) return
    state.value = saved
    if (saved) {
      name.value = saved.name
      aspectRatio.value = saved.aspectRatio
      notice.value = saved.accepted
        ? `模板已受理验证，任务 ${saved.accepted.taskId}`
        : saved.templateRejected
          ? '模板创建已被明确拒绝，可结束本次导入后重新准备。'
          : '已恢复原文件和请求，请核对上次请求后继续。'
    }
  } catch (value) {
    recoveryBlocked.value = true
    await failure(value)
  } finally {
    if (active) {
      busy.value = false
      await nextTick()
      heading.value?.focus()
    }
  }
})
onBeforeUnmount(() => {
  active = false
  dialog.value?.close()
  file.value = null
  state.value = null
})
</script>
<style scoped>
.template-import-dialog {
  width: min(720px, calc(100vw - 96px));
}
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  margin-top: 20px;
}
.template-file-field,
.template-import-actions,
form > p {
  grid-column: 1 / -1;
}
.template-file-field {
  grid-row: 2;
  padding: 24px;
  border: 1px dashed #aebee5;
  border-radius: 8px;
  background: #f7f9fd;
}
.template-import-actions {
  flex-wrap: wrap;
}
label {
  display: grid;
  gap: 8px;
}
.original-file {
  overflow-wrap: anywhere;
}
</style>
