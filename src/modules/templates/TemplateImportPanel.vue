<template>
  <ModalDialog
    class="resource-dialog template-import-dialog"
    labelledby="template-editor-title"
    :trigger="trigger"
    :aria-busy="busy"
    @dismiss="close"
  >
    <header>
      <h2 id="template-editor-title" ref="heading" tabindex="-1">导入模板</h2>
      <ElButton
        native-type="button"
        :disabled="busy"
        :title="busy ? '正在处理，完成后才能关闭' : undefined"
        @click="close"
      >
        关闭
      </ElButton>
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
          native-type="submit"
          type="primary"
          :disabled="!!submitReason"
          :title="submitReason || undefined"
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
      <p v-if="state?.accepted" class="muted">
        验证在后台进行。关闭窗口即结束本次导入，本机不再保留原文件；也可以结束本次导入后继续导入其他模板。
      </p>
      <p v-else-if="state" class="muted">
        关闭或刷新会保留原文件和请求。核对会继续原请求；放弃本地导入不会取消已受理的上传验证，临时资产按后台策略清理。
      </p>
    </form>
  </ModalDialog>
</template>
<script setup lang="ts">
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
import { ElButton } from 'element-plus'
import type { Accepted, TemplateInput } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { ApiError } from '../shared/api'
import { fileSha256 } from '../shared/asset-upload'
import { formatSize } from '../shared/format'
import ModalDialog from '../ui/ModalDialog.vue'
import { resumeTemplateImport, templateMime, type TemplateImport } from './template-import'
import {
  readTemplateImport,
  removeTemplateImport,
  saveTemplateImport,
} from './template-import-recovery'

/**
 * 导入个人模板：选择 PPTX 原件，上传并交后台验证。
 * 原文件和各步请求身份先落在本机；结果不明或中途关闭后，重新打开可以按原请求继续核对。
 */
defineProps<{
  /** 打开窗口的按钮；关闭后焦点回到这里。 */
  trigger?: HTMLElement | null
}>()
const emit = defineEmits<{ close: []; accepted: [receipt: Accepted] }>()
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
const submitReason = computed(() => {
  if (state.value) return '本次导入已经提交，请先核对或结束'
  if (!file.value) return '请先选择 PPTX 原件'
  if (!name.value.trim()) return '请填写模板名称'
  return busy.value ? '正在处理，请稍候' : ''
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
/** 按本机记录继续导入；首次提交和“核对上次请求”走同一条路。 */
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
    if (active) busy.value = false
  }
})
onBeforeUnmount(() => {
  active = false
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
  align-items: center;
  justify-content: space-between;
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
