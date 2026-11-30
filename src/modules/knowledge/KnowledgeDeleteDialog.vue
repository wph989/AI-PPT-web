<template>
  <ModalDialog
    class="knowledge-delete-dialog resource-dialog"
    labelledby="knowledge-delete-title"
    @dismiss="close"
  >
    <header>
      <h2 id="knowledge-delete-title" tabindex="-1">删除知识库</h2>
      <ElButton :disabled="busy" @click="close" native-type="button">关闭</ElButton>
    </header>
    <p>{{ knowledge.name }}</p>
    <p>
      确认后立即停用库内全部资料，取消处理并异步清理原件与索引。文稿保留来源失效标识，不再交付摘录。
    </p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!canManage" class="design-notice" role="status">
      当前账号没有删除这个知识库的权限，不能读取版本、确认删除或核对原请求。
    </p>
    <template v-if="!pending">
      <p v-if="current">当前 {{ current.documentCount }} 份资料 · 修订 {{ current.revision }}</p>
      <p v-else-if="busy" role="status">正在读取知识库的当前版本…</p>
      <ElButton :disabled="busy || !canManage" @click="read" native-type="button"
        >刷新当前版本</ElButton
      >
      <label
        ><input
          v-model="confirmed"
          type="checkbox"
          :disabled="busy || !current || !canManage"
        />我确认删除此知识库及其中资料，并移除引用摘录</label
      >
      <ElButton
        :disabled="!!confirmBlock || !canManage"
        :title="confirmBlock || undefined"
        @click="submit"
        native-type="button"
        type="primary"
      >
        确认删除知识库
      </ElButton>
    </template>
    <template v-else>
      <p class="design-notice">
        删除原请求已保留。关闭页面后可以从“待核对知识库删除请求”继续，核对任务只读取状态。
      </p>
      <ElButton :disabled="busy || !canManage" @click="perform" native-type="button">
        {{ pending.receipt ? '核对知识库清理任务' : '核对删除原请求' }}
      </ElButton>
      <p v-if="pending.receipt">
        受影响引用 {{ pending.receipt.affectedCitationCount }} 条 · 任务
        {{ pending.receipt.taskId }}
      </p>
    </template>
  </ModalDialog>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElButton } from 'element-plus'
import ModalDialog from '../ui/ModalDialog.vue'
import type { KnowledgeBase, SourceDeletionAccepted, Task } from '@aippt/protocol/types'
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
<style scoped>
.knowledge-delete-dialog {
  width: min(600px, calc(100vw - 80px));
  padding: 26px;
  border: 1px solid var(--ui-border);
  border-radius: 10px;
  color: #263c60;
}
.knowledge-delete-dialog::backdrop {
  background: #263c6070;
}
header {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: 20px;
}
h2 {
  margin-top: 0;
}
label {
  display: flex;
  gap: 10px;
  margin: 20px 0;
  align-items: start;
}
input {
  width: auto;
  margin-top: 4px;
}
p {
  overflow-wrap: anywhere;
}
</style>
