<template>
  <section class="ai-test-section" aria-label="连接与能力测试" :aria-busy="busy">
    <h3>{{ model ? '能力测试' : '目录连接测试' }}</h3>
    <p class="muted">测试当前已保存配置，使用固定样本，只发起一次请求。测试可能产生费用。</p>
    <p v-if="resource.lastTest" class="muted">
      最近测试：{{ labels[resource.lastTest.status] }} · {{ resource.lastTest.capability }} ·
      {{ validityLabels[resource.lastTest.validity.state] }}
      <span v-if="resource.lastTest.validity.expiresAt">
        · 有效至 {{ formatTime(resource.lastTest.validity.expiresAt) }}</span
      >
    </p>
    <label v-if="model"
      >测试能力<select v-model="capability" :disabled="busy || unknown || !!taskId">
        <option v-if="model.kind === 'language'" value="text">文本输出</option>
        <option
          v-if="model.kind === 'language' && model.capabilities.includes('image_input')"
          value="vision"
        >
          图片输入
        </option>
        <option v-if="model.kind === 'embedding'" value="embedding">文本向量</option>
        <option v-if="model.kind === 'rerank'" value="rerank">资料重排</option>
      </select></label
    >
    <p v-if="model?.kind === 'image_generation'" class="muted">生图测试等待资产保存功能接入。</p>
    <p v-if="!canTest" class="muted">当前没有模型测试权限。</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="design-notice" role="status">{{ notice }}</p>
    <div class="editor-actions">
      <ElButton
        v-if="canTest && model?.kind !== 'image_generation'"
        :disabled="busy || unknown || blocked || !!taskId || !resource.enabled"
        @click="start"
        native-type="button"
      >
        {{ model ? '测试已保存模型' : '测试已保存供应商' }}
      </ElButton>
      <button v-if="unknown" ref="retryButton" :disabled="busy" @click="send">
        核对测试受理结果
      </button>
      <ElButton v-if="taskId" :disabled="busy" @click="readTask" native-type="button"
        >刷新测试状态</ElButton
      >
      <ElButton
        v-if="taskId && terminal"
        :disabled="busy"
        @click="taskId = null"
        native-type="button"
        >返回测试</ElButton
      >
    </div>
    <p v-if="taskId" class="muted">
      任务 {{ taskId }}。{{
        terminal
          ? '测试记录保留在任务中心。'
          : '关闭面板后后台仍会执行，可在任务中心继续查看和控制。'
      }}
    </p>
  </section>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type {
  Accepted,
  AiModel,
  AiProvider,
  AiTest,
  AiTestInput,
  Task,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
const props = defineProps<{
  resource: AiModel | AiProvider
  model?: AiModel
  workspaceId: string | null
  actions: string[]
  blocked: boolean
}>()
const emit = defineEmits<{ pending: [boolean]; finished: [] }>()
const retryButton = ref<HTMLButtonElement>()
const busy = ref(false),
  unknown = ref(false),
  error = ref(''),
  notice = ref(''),
  taskId = ref<string | null>(null),
  terminal = ref(false)
const capability = ref<AiTestInput['capability']>(
  props.model?.kind === 'embedding'
    ? 'embedding'
    : props.model?.kind === 'rerank'
      ? 'rerank'
      : 'text'
)
const canTest = computed(
  () => props.actions.includes('ai.use') && props.actions.includes('ai.test')
)
const labels = {
  accepted: '已受理',
  running: '测试中',
  succeeded: '通过',
  failed: '失败',
  unsupported: '不支持',
}
const validityLabels = {
  pending: '待确认',
  valid: '证明有效',
  expired: '证明过期',
  invalidated: '配置已变化',
  not_proven: '未取得证明',
}
const formatTime = (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false })
const workspace = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})
let sent: { key: string; etag: string; body?: AiTestInput } | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let disposed = false
watch([busy, unknown], () => emit('pending', busy.value || unknown.value))

async function start() {
  if (busy.value || unknown.value || props.blocked || !canTest.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    // 写请求使用专用GET的ETag；待编辑草稿不进入测试，412时不覆盖用户输入。
    const current = await api.request<AiModel | AiProvider>(
      `/ai/${props.model ? 'models' : 'providers'}/${props.resource.id}`,
      { ...workspace(), schema: props.model ? 'AiModel' : 'AiProvider' }
    )
    if (!current.etag) throw new Error('未取得配置修订，请重新读取配置。')
    sent = {
      key: crypto.randomUUID(),
      etag: current.etag,
      ...(props.model ? { body: { capability: capability.value } } : {}),
    }
  } catch (value) {
    error.value = value instanceof Error ? value.message : '配置读取失败'
  } finally {
    busy.value = false
  }
  if (sent) await send()
}
async function send() {
  if (!sent || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await api.request<Accepted>(
      `/ai/${props.model ? 'models' : 'providers'}/${props.resource.id}/tests`,
      {
        method: 'POST',
        ...workspace(),
        etag: sent.etag,
        idempotencyKey: sent.key,
        ...(sent.body ? { body: sent.body } : {}),
        schema: 'Accepted',
      }
    )
    taskId.value = result.data.taskId
    unknown.value = false
    sent = null
    terminal.value = false
    notice.value = '测试已受理，正在读取任务状态。'
  } catch (value) {
    // 超时/限流无法证明原请求未受理；保留原键、修订和正文，避免再次发起收费测试。
    if (
      !(value instanceof ApiError) ||
      value.status >= 500 ||
      value.status === 408 ||
      value.status === 429 ||
      (unknown.value && [401, 403, 404].includes(value.status))
    ) {
      unknown.value = true
      error.value = '测试是否受理尚未确认，请核对原请求。'
    } else {
      unknown.value = false
      sent = null
      error.value =
        value.status === 412
          ? '保存配置已变化，请重新读取后发起测试；编辑草稿已保留。'
          : value.message
    }
  } finally {
    busy.value = false
    await nextTick()
    // 原测试按钮禁用后焦点会落回body；仅此时交给核对入口，不抢走用户已移开的焦点。
    if (!disposed && unknown.value && document.activeElement === document.body)
      retryButton.value?.focus()
  }
  if (taskId.value) await readTask()
}
async function readTask() {
  if (!taskId.value || busy.value || disposed) return
  clearTimeout(timer)
  busy.value = true
  error.value = ''
  try {
    const result = await api.request<Task>(`/tasks/${taskId.value}`, {
      ...workspace(),
      schema: 'Task',
    })
    const task = result.data
    terminal.value = ['succeeded', 'failed', 'cancelled', 'skipped'].includes(task.state)
    if (task.result && 'capability' in task.result && 'validity' in task.result) {
      const test = task.result as AiTest
      notice.value = `测试${labels[test.status]} · ${validityLabels[test.validity.state]}${test.error ? `：${test.error.message}` : ''}`
    } else
      notice.value =
        task.state === 'waiting'
          ? '请求结果未知，等待核对；恢复不会重发。可在任务中心暂停或取消。'
          : task.state === 'cancelled'
            ? '测试任务已取消。'
            : task.state === 'failed'
              ? '测试任务未完成，请在任务中心查看原因。'
              : '测试正在后台执行。'
    if (terminal.value) emit('finished')
    else if (task.state !== 'waiting' && !disposed) timer = setTimeout(() => void readTask(), 2000)
  } catch (value) {
    error.value = value instanceof Error ? value.message : '任务状态读取失败'
  } finally {
    busy.value = false
  }
}
onBeforeUnmount(() => {
  disposed = true
  clearTimeout(timer)
})
</script>
<style scoped>
.ai-test-section {
  margin-top: 28px;
  padding-top: 20px;
  border-top: 1px solid #dbe3f1;
}
</style>
