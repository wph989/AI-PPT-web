<template>
  <Dialog
    class="w-[min(560px,calc(100vw-48px))]"
    labelledby="knowledge-delete-title"
    @dismiss="close"
  >
    <div class="space-y-4">
      <header class="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <h2
            id="knowledge-delete-title"
            tabindex="-1"
            class="text-lg font-semibold text-foreground focus:outline-none"
          >
            删除知识库
          </h2>
          <p class="mt-1 break-words text-sm font-medium text-foreground">{{ knowledge.name }}</p>
        </div>
        <Button variant="outline" size="sm" :disabled="busy" @click="close">关闭</Button>
      </header>
      <p class="text-sm leading-relaxed text-muted-foreground">
        确认后立即停用库内全部资料，取消处理并异步清理原件与索引。文稿保留来源失效标识，不再交付摘录。
      </p>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
      <Alert v-if="!canManage" tone="warning" role="status">
        当前账号没有删除这个知识库的权限，不能读取版本、确认删除或核对原请求。
      </Alert>
      <template v-if="!pending">
        <p v-if="current" class="text-sm text-muted-foreground">
          当前 {{ current.documentCount }} 份资料 · 修订 {{ current.revision }}
        </p>
        <p v-else-if="busy" class="text-sm text-muted-foreground" role="status">
          正在读取知识库的当前版本…
        </p>
        <div class="space-y-4 pt-1">
          <Button variant="outline" size="sm" :disabled="busy || !canManage" @click="read">
            刷新当前版本
          </Button>
          <Checkbox
            v-model="confirmed"
            :disabled="busy || !current || !canManage"
            class="items-start"
          >
            我确认删除此知识库及其中资料，并移除引用摘录
          </Checkbox>
          <div>
            <Button
              variant="destructive"
              :disabled="!!confirmBlock || !canManage"
              :title="confirmBlock || undefined"
              @click="submit"
            >
              确认删除知识库
            </Button>
          </div>
        </div>
      </template>
      <template v-else>
        <Alert tone="warning" live-role="status">
          删除原请求已保留。关闭页面后可以从“待核对知识库删除请求”继续，核对任务只读取状态。
        </Alert>
        <div class="flex flex-wrap items-center gap-3">
          <Button variant="secondary" :disabled="busy || !canManage" @click="perform">
            {{ pending.receipt ? '核对知识库清理任务' : '核对删除原请求' }}
          </Button>
          <span v-if="pending.receipt" class="text-sm text-muted-foreground">
            受影响引用 {{ pending.receipt.affectedCitationCount }} 条 · 任务
            {{ pending.receipt.taskId }}
          </span>
        </div>
      </template>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { KnowledgeBase, SourceDeletionAccepted, Task } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import type { KnowledgeCommand } from './knowledge-command-recovery'
import { neverExecuted, usePendingCommand } from './use-pending-command'
type DeleteCommand = Extract<KnowledgeCommand, { kind: 'delete' }>
const props = defineProps<{ knowledge: KnowledgeBase; canManage: boolean; canReadTask: boolean }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const session = useSession(),
  current = ref<KnowledgeBase | null>(null),
  etag = ref<string | null>(null)
const busy = ref(false),
  blocked = ref(false),
  error = ref(''),
  notice = ref(''),
  confirmed = ref(false)
const original = usePendingCommand<DeleteCommand>('delete', () => props.knowledge),
  pending = original.pending
const owner = computed(() => session.me?.user.id ?? '')
// 确认按钮置灰时的原因；没有权限另有可见说明。
const confirmBlock = computed(() => {
  if (blocked.value) return '本地保存的删除请求读不出来，暂时不能发起新的删除'
  if (busy.value) return '正在处理'
  if (!current.value || !etag.value) return '请先读取到知识库的当前版本'
  return confirmed.value ? '' : '请先勾选确认'
})
let alive = true,
  epoch = 0
const options = () =>
  props.knowledge.workspaceId ? { workspaceId: props.knowledge.workspaceId } : {}
function valid(actor: string, generation: number) {
  return alive && actor === owner.value && epoch === generation && props.canManage
}
watch(
  () => props.canManage,
  (allowed) => {
    if (!allowed) {
      epoch++
      current.value = null
      confirmed.value = false
      notice.value = ''
      error.value = ''
    }
  }
)
watch(owner, () => {
  epoch++
  current.value = null
  original.detach()
  confirmed.value = false
  notice.value = ''
})
async function read() {
  if (busy.value || pending.value || !props.canManage) return
  busy.value = true
  error.value = ''
  confirmed.value = false
  const actor = owner.value,
    generation = epoch
  try {
    const value = await api.request<KnowledgeBase>(`/knowledge-bases/${props.knowledge.id}`, {
      schema: 'KnowledgeBase',
      ...options(),
    })
    if (valid(actor, generation)) {
      if (
        value.data.id !== props.knowledge.id ||
        value.data.workspaceId !== props.knowledge.workspaceId
      )
        throw new Error('知识库回执与删除目标不一致。')
      current.value = value.data
      etag.value = value.etag
    }
  } catch (failure) {
    if (valid(actor, generation)) {
      current.value = null
      etag.value = null
      error.value = failure instanceof Error ? failure.message : '读取知识库失败'
    }
  } finally {
    if (alive) busy.value = false
  }
}
async function submit() {
  if (
    busy.value ||
    pending.value ||
    blocked.value ||
    !props.canManage ||
    !confirmed.value ||
    !current.value ||
    !etag.value ||
    !owner.value
  )
    return
  try {
    const value: DeleteCommand = {
      version: 1,
      kind: 'delete',
      ownerId: owner.value,
      knowledgeId: props.knowledge.id,
      workspaceId: props.knowledge.workspaceId,
      etag: etag.value,
      body: { excerptPolicy: 'remove_excerpts' },
      snapshot: JSON.parse(JSON.stringify(current.value)) as KnowledgeBase,
    }
    original.freeze(value)
    await perform()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '原请求无法保存，尚未发送删除'
  }
}
async function perform() {
  const saved = pending.value
  if (busy.value || !saved || saved.ownerId !== owner.value || !props.canManage) return
  busy.value = true
  error.value = ''
  const actor = owner.value,
    generation = epoch
  let first = false
  try {
    if (!saved.receipt) {
      first = original.sending()
      const value = (
        await api.request<SourceDeletionAccepted>(`/knowledge-bases/${saved.knowledgeId}`, {
          method: 'DELETE',
          schema: 'SourceDeletionAccepted',
          etag: saved.etag,
          body: saved.body,
          ...options(),
        })
      ).data
      if (!valid(actor, generation)) return
      if (value.resourceId !== saved.knowledgeId)
        throw new Error('删除回执不属于原知识库，请保留原请求核对。')
      saved.receipt = value
      original.update(saved)
      emit('changed')
      notice.value = '知识库已停用，清理任务已受理；稍后核对实际清理结果。'
      return
    }
    if (!props.canReadTask) {
      notice.value = '知识库删除已受理，当前没有读取清理任务的权限。'
      return
    }
    const task = (
      await api.request<Task>(`/tasks/${saved.receipt.taskId}`, { schema: 'Task', ...options() })
    ).data
    if (!valid(actor, generation)) return
    if (task.id !== saved.receipt.taskId || task.capability !== 'knowledge.cleanup')
      throw new Error('任务回执与知识库清理不一致。')
    if (task.state === 'succeeded') {
      original.release()
      current.value = null
      etag.value = null
      confirmed.value = false
      notice.value = '知识库资料与索引清理已完成。'
      emit('changed')
    } else
      notice.value = ['failed', 'cancelled'].includes(task.state)
        ? '资料已停用，清理尚未完成。请在任务中心核对并按权限重试。'
        : '资料已停用，清理仍在进行或等待原处理安全结束。'
  } catch (failure) {
    if (!valid(actor, generation)) return
    // 受理前的明确拒绝可以放开原请求：412是版本已变化，读取最新版本后重新确认；
    // 第一次发出就被明确拒绝，或者根本没有发出，同样说明删除没有执行。网络及5xx保留原身份。
    if (
      !saved.receipt &&
      ((failure instanceof ApiError && failure.status === 412) || neverExecuted(failure, first))
    ) {
      original.release()
      current.value = null
      etag.value = null
      confirmed.value = false
    }
    error.value = failure instanceof Error ? failure.message : '知识库删除结果未知'
  } finally {
    if (alive) busy.value = false
  }
}
function close() {
  if (!busy.value) emit('close')
}
onMounted(async () => {
  try {
    if (original.restore(owner.value)) return
  } catch (failure) {
    blocked.value = true
    error.value = failure instanceof Error ? failure.message : '原请求无法恢复'
    return
  }
  await read()
})
onBeforeUnmount(() => {
  alive = false
  epoch++
})
</script>
