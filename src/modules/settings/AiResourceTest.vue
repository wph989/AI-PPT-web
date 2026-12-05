<template>
  <section
    class="mt-7 space-y-3 border-t border-border pt-5"
    :aria-label="translate('连接与能力测试')"
    :aria-busy="busy"
  >
    <div class="space-y-1">
      <h3 class="text-sm font-semibold text-foreground">
        {{ model ? translate('能力测试') : translate('连接测试') }}
      </h3>
      <p class="text-[13px] text-muted-foreground">
        {{ translate('测试当前已保存配置，使用固定样本，只发起一次请求。测试可能产生费用。') }}
      </p>
      <p v-if="resource.lastTest" class="text-xs text-muted-foreground">
        {{ translate('最近测试：') }}{{ statusLabels[resource.lastTest.status] }} ·
        {{ resource.lastTest.capability }} ·
        {{ validityLabels[resource.lastTest.validity.state] }}
        <span v-if="resource.lastTest.validity.expiresAt">
          {{ translate('· 有效至') }} {{ formatDateTime(resource.lastTest.validity.expiresAt) }}
        </span>
      </p>
    </div>

    <FormField
      v-if="model"
      class="grid max-w-[280px] gap-1.5"
      :id="capabilityId"
      :label="translate('测试能力')"
    >
      <Select
        :id="capabilityId"
        v-model="capability"
        size="sm"
        class="w-full"
        :options="capabilityOptions"
        :disabled="busy || unknown || !!taskId"
      />
    </FormField>

    <p v-if="unavailable" class="text-[13px] text-muted-foreground">{{ unavailable }}</p>
    <Alert v-if="error" tone="error" class="my-0">{{ error }}</Alert>
    <Alert v-if="notice" tone="info" live-role="status" class="my-0">{{ notice }}</Alert>

    <div class="flex flex-wrap items-center gap-2">
      <Button
        v-if="canTest && !unsupported"
        variant="outline"
        size="sm"
        :disabled="busy || unknown || blocked || !!taskId || !resource.enabled"
        :title="blocked ? translate('当前配置正在保存或等待核对，完成后才能测试') : undefined"
        type="button"
        @click="start"
      >
        {{ model ? translate('测试已保存模型') : translate('开始测试') }}
      </Button>
      <Button
        v-if="unknown"
        ref="retryButton"
        size="sm"
        type="button"
        :disabled="busy"
        @click="retry"
      >
        {{ translate('核对测试受理结果') }}
      </Button>
      <Button
        v-if="taskId"
        variant="outline"
        size="sm"
        :disabled="refreshing"
        type="button"
        @click="readTask()"
      >
        {{ translate('刷新测试状态') }}
      </Button>
      <Button
        v-if="taskId && terminal"
        variant="ghost"
        size="sm"
        :disabled="refreshing"
        type="button"
        @click="taskId = null"
      >
        {{ translate('返回测试') }}
      </Button>
    </div>

    <p v-if="taskId" class="text-xs text-muted-foreground">
      {{ translate('任务') }} {{ taskId }}。{{
        terminal
          ? translate('测试记录保留在任务中心。')
          : translate('关闭面板后后台仍会执行，可在任务中心继续查看和控制。')
      }}
    </p>
  </section>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import type {
  Accepted,
  AiModel,
  AiProvider,
  AiTest,
  AiTestInput,
  Task,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Select from '@/components/ui/Select.vue'
import { api, isAccessDenied } from '../shared/api'
import { useBackgroundPolling } from '../shared/background-polling'
import { formatDateTime } from '../shared/format'
import { useAiAccess } from './ai-access'
import { testCapabilityOf } from './ai-model-kinds'
import { useGuardedWrite } from './guarded-write'

const props = defineProps<{
  resource: AiModel | AiProvider
  /** 测的是模型时传入；不传就是供应商的连接测试。 */
  model?: AiModel
  workspaceId: string | null
  actions: string[]
  /** 宿主的配置正在保存或待核对：期间不能发起测试。 */
  blocked: boolean
}>()
const emit = defineEmits<{
  /** 测试请求在途或受理结果待核对：宿主据此锁住表单和关闭。读取任务状态不算。 */
  pending: [boolean]
  finished: []
}>()
interface TestCommand {
  key: string
  etag: string
  body?: AiTestInput
}
const statusLabels = {
  get accepted() {
    return translate('已受理')
  },
  get running() {
    return translate('测试中')
  },
  get succeeded() {
    return translate('通过')
  },
  get failed() {
    return translate('失败')
  },
  get unsupported() {
    return translate('不支持')
  },
}
const validityLabels = {
  get pending() {
    return translate('待确认')
  },
  get valid() {
    return translate('证明有效')
  },
  get expired() {
    return translate('证明过期')
  },
  get invalidated() {
    return translate('配置已变化')
  },
  get not_proven() {
    return translate('未取得证明')
  },
}

const { canTest } = useAiAccess(() => props.actions)
// 超时或限流证明不了原请求没有被受理：留着原来的键、版本和正文去核对，避免再发起一次收费测试。
const writes = useGuardedWrite<TestCommand>({
  get unknown() {
    return translate('测试是否受理尚未确认，请核对原请求。')
  },
  get conflict() {
    return translate('保存配置已变化，请重新读取后发起测试；编辑草稿已保留。')
  },
  get denied() {
    return translate('测试是否受理尚未确认，请核对原请求。')
  },
})
const { unknown, error } = writes
const retryButton = ref<InstanceType<typeof Button>>(),
  capabilityId = useId()
const preparing = ref(false),
  refreshing = ref(false),
  notice = ref(''),
  taskId = ref<string | null>(null),
  terminal = ref(false)
const capability = ref<AiTestInput['capability']>(testCapabilityOf(props.model?.kind))
const capabilityOptions = computed<Array<{ label: string; value: AiTestInput['capability'] }>>(
  () => {
    if (!props.model) return []
    if (props.model.kind === 'language') {
      return [
        {
          get label() {
            return translate('文本输出')
          },
          value: 'text',
        },
        ...(props.model.capabilities.includes('image_input')
          ? [
              {
                get label() {
                  return translate('图片输入')
                },
                value: 'vision' as const,
              },
            ]
          : []),
      ]
    }
    if (props.model.kind === 'embedding')
      return [
        {
          get label() {
            return translate('文本向量')
          },
          value: 'embedding',
        },
      ]
    if (props.model.kind === 'rerank')
      return [
        {
          get label() {
            return translate('资料重排')
          },
          value: 'rerank',
        },
      ]
    return []
  }
)
const busy = computed(() => preparing.value || writes.saving.value)
const unsupported = computed(() => props.model?.kind === 'image_generation')
/** 不能测试的原因；能测试时为空。 */
const unavailable = computed(() =>
  unsupported.value
    ? translate('生图测试等待资产保存功能接入。')
    : !canTest.value
      ? translate('当前没有模型测试权限。')
      : !props.resource.enabled
        ? translate('{value1}已停用，启用并保存后才能测试。', {
            value1: props.model ? translate('模型') : translate('供应商'),
          })
        : ''
)
const path = () => `/ai/${props.model ? 'models' : 'providers'}/${props.resource.id}`
const scope = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})
let disposed = false,
  reading = false,
  following = false,
  followFailed = false
watch([busy, unknown], () => emit('pending', busy.value || unknown.value))
const polling = useBackgroundPolling({
  nextDelay: () => (following ? (followFailed ? 5000 : 2000) : null),
  read: () => readTask(true),
})

async function start() {
  if (busy.value || unknown.value || props.blocked || !canTest.value) return
  preparing.value = true
  error.value = ''
  notice.value = ''
  let command: TestCommand | null = null
  try {
    // 测试针对已保存的配置：单独读取它的保存版本，表单里没保存的草稿不进入测试，版本过期时也不覆盖用户的输入。
    const saved = await api.request<AiModel | AiProvider>(path(), {
      ...scope(),
      schema: props.model ? 'AiModel' : 'AiProvider',
    })
    if (!saved.etag) throw new Error(translate('未取得配置修订，请重新读取配置。'))
    command = {
      key: crypto.randomUUID(),
      etag: saved.etag,
      ...(props.model ? { body: { capability: capability.value } } : {}),
    }
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : translate('配置读取失败')
  } finally {
    preparing.value = false
  }
  if (command) await send(command)
}
async function send(command: TestCommand) {
  const outcome = await writes.send(
    command,
    () =>
      api.request<Accepted>(`${path()}/tests`, {
        method: 'POST',
        ...scope(),
        etag: command.etag,
        idempotencyKey: command.key,
        ...(command.body ? { body: command.body } : {}),
        schema: 'Accepted',
      }),
    true
  )
  if (outcome.state === 'done') {
    taskId.value = outcome.result.data.taskId
    terminal.value = false
    // 刚受理的任务一直跟进到读出终态、等待核对或失去读取资格为止。
    following = true
    followFailed = false
    notice.value = translate('测试已受理，正在读取任务状态。')
  }
  await nextTick()
  // 原测试按钮禁用后焦点会落回 body：只在这时交给核对入口，不抢走用户已经移开的焦点。
  if (!disposed && unknown.value && document.activeElement === document.body) {
    retryButton.value?.el?.focus()
  }
  if (outcome.state === 'done') await readTask(true)
}
function retry() {
  const held = writes.pending.value
  if (held) void send(held)
}
// quiet：自动跟进。不占用按钮；临时失败只留一句说明，稍后自动再读。
async function readTask(quiet = false) {
  const id = taskId.value
  if (!id || reading || disposed) return
  reading = true
  refreshing.value = !quiet
  try {
    const task = (await api.request<Task>(`/tasks/${id}`, { ...scope(), schema: 'Task' })).data
    // 期间已返回测试或面板已关闭时，这份状态不再写回。
    if (disposed || taskId.value !== id) return
    error.value = ''
    followFailed = false
    terminal.value = ['succeeded', 'failed', 'cancelled', 'skipped'].includes(task.state)
    if (task.result && 'capability' in task.result && 'validity' in task.result) {
      const test = task.result as AiTest
      notice.value = translate('测试{value1} · {value2}{value3}', {
        value1: statusLabels[test.status],
        value2: validityLabels[test.validity.state],
        value3: test.error ? `：${test.error.message}` : '',
      })
    } else
      notice.value =
        task.state === 'waiting'
          ? translate('请求结果未知，等待核对；恢复不会重发。可在任务中心暂停或取消。')
          : task.state === 'cancelled'
            ? translate('测试任务已取消。')
            : task.state === 'failed'
              ? translate('测试任务未完成，请在任务中心查看原因。')
              : translate('测试正在后台执行。')
    // waiting 表示请求结果未知、等待人工核对，继续自动读取没有意义。
    following = !terminal.value && task.state !== 'waiting'
    if (terminal.value) emit('finished')
  } catch (failure) {
    if (disposed || taskId.value !== id) return
    const denied = isAccessDenied(failure)
    if (denied) following = false
    followFailed = true
    error.value =
      quiet && !denied
        ? translate('任务状态暂时没有读到，稍后会自动再读。')
        : failure instanceof Error
          ? failure.message
          : translate('任务状态读取失败')
  } finally {
    reading = false
    refreshing.value = false
    polling.schedule()
  }
}
onBeforeUnmount(() => {
  disposed = true
})
</script>
