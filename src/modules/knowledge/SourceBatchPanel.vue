<template>
  <section
    ref="panel"
    tabindex="-1"
    class="batch-panel"
    aria-label="批量资料操作"
    :aria-busy="busy"
  >
    <p>
      已选择 {{ selected.length }} 份资料。逐项核对当前版本，成功项保留，失败项可重新选择后重试。
    </p>
    <div class="resource-toolbar">
      <label
        >批量操作<select v-model="action" :disabled="busy || !!pending || !canManage">
          <option value="enable">启用</option>
          <option value="disable">停用</option>
          <option value="retry_failed" :disabled="!canRetry">重试失败解析</option>
          <option value="delete">删除资料</option>
        </select></label
      >
      <ElButton
        type="primary"
        native-type="submit"
        class="primary"
        :disabled="
          busy ||
          disabled ||
          blocked ||
          !!pending ||
          !canManage ||
          !selected.length ||
          selected.length > 100 ||
          (action === 'delete' && !confirmed) ||
          (action === 'retry_failed' && !canRetry)
        "
        @click="submit"
      >
        执行批量操作
      </ElButton>
    </div>
    <label v-if="action === 'delete' && !pending" class="batch-confirm"
      ><input
        v-model="confirmed"
        type="checkbox"
        :disabled="busy"
      />确认删除所选资料并移除摘录；原件将异步清理，引用保留失效标识。</label
    >
    <p v-if="pending" class="design-notice" role="status">
      上次批量请求共
      {{ pending.body.items.length }} 项，结果待核对；原请求和各项版本已保留。<ElButton
        native-type="submit"
        :disabled="busy || !canManage"
        @click="perform"
      >
        核对批量原请求
      </ElButton>
    </p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <ul v-if="result" aria-label="批量逐项结果">
      <li v-for="item in result.items" :key="item.sourceId">
        {{ item.sourceId }} · {{ statuses[item.status]
        }}<span v-if="item.code"> · {{ item.code }}</span
        ><span v-if="item.taskId"> · 任务 {{ item.taskId }}</span>
        <TaskLink v-if="item.taskId" :task-id="item.taskId" :can-read="canReadTask ?? false" />
      </li>
    </ul>
  </section>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type {
  KnowledgeBase,
  SourceBatchInput,
  SourceBatchResult,
  SourceDocument,
} from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import TaskLink from '../tasks/TaskLink.vue'
import {
  readKnowledgeCommand,
  removeKnowledgeCommand,
  saveKnowledgeCommand,
  type KnowledgeCommand,
} from './knowledge-command-recovery'
const props = defineProps<{
  knowledge: KnowledgeBase
  selected: SourceDocument[]
  canManage: boolean
  canRetry: boolean
  disabled: boolean
  canReadTask?: boolean
}>()
const emit = defineEmits<{ completed: [failedIds: string[]]; locked: [value: boolean] }>()
const session = useSession()
const action = ref<SourceBatchInput['action']>('disable'),
  confirmed = ref(false),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  result = ref<SourceBatchResult | null>(null)
const pending = ref<Extract<KnowledgeCommand, { kind: 'batch' }> | null>(null)
const blocked = ref(false)
const panel = ref<HTMLElement>()
// 行内删除/重试复用同一确认和持久回执流程，避免单项入口绕过批量的并发保护。
async function choose(value: SourceBatchInput['action']) {
  if (busy.value || pending.value || props.disabled) return
  action.value = value
  confirmed.value = false
  await nextTick()
  panel.value?.focus()
  panel.value?.scrollIntoView({ block: 'nearest' })
}
defineExpose({ choose })
watch(
  () => props.selected.map((item) => `${item.id}:${item.revision}`).join(','),
  () => {
    confirmed.value = false
  }
)
const owner = computed(() => session.me?.user.id ?? '')
const statuses = {
  updated: '已更新',
  accepted: '已受理清理或重试',
  skipped: '状态已符合',
  failed: '失败',
}
let alive = true,
  epoch = 0
function current(actor: string, generation: number) {
  return alive && owner.value === actor && epoch === generation && props.canManage
}
watch([busy, pending], () => emit('locked', busy.value || !!pending.value), { immediate: true })
watch(
  () => props.canManage,
  (allowed) => {
    if (!allowed) {
      epoch++
      result.value = null
      error.value = '当前没有管理资料的权限。'
    }
  }
)
watch(owner, () => {
  epoch++
  pending.value = null
  result.value = null
})
async function submit() {
  if (
    busy.value ||
    blocked.value ||
    pending.value ||
    props.disabled ||
    !props.canManage ||
    !owner.value ||
    !props.selected.length ||
    props.selected.length > 100
  )
    return
  if (
    (action.value === 'delete' && !confirmed.value) ||
    (action.value === 'retry_failed' && !props.canRetry)
  )
    return
  busy.value = true
  error.value = ''
  notice.value = ''
  result.value = null
  const actor = owner.value,
    generation = epoch
  const selected = props.selected.map((source) => ({ id: source.id, revision: source.revision }))
  try {
    const items: SourceBatchInput['items'] = []
    for (const source of selected) {
      const latest = await api.request<SourceDocument>(`/source-documents/${source.id}`, {
        schema: 'SourceDocument',
        ...(props.knowledge.workspaceId ? { workspaceId: props.knowledge.workspaceId } : {}),
      })
      if (!current(actor, generation)) return
      if (
        latest.data.knowledgeBaseId !== props.knowledge.id ||
        latest.data.revision !== source.revision ||
        !latest.etag
      )
        throw new Error('所选资料已变化，请刷新后重新确认。')
      items.push({ sourceId: source.id, etag: latest.etag })
    }
    const value: Extract<KnowledgeCommand, { kind: 'batch' }> = {
      version: 1,
      kind: 'batch',
      ownerId: actor,
      knowledgeId: props.knowledge.id,
      workspaceId: props.knowledge.workspaceId,
      key: crypto.randomUUID(),
      body: {
        action: action.value,
        items,
        ...(action.value === 'delete' ? { excerptPolicy: 'remove_excerpts' } : {}),
      },
    }
    // 发包前持久冻结整批身份；存储失败时不发写请求，避免部分成功后无法核对。
    saveKnowledgeCommand(value)
    pending.value = value
  } catch (failure) {
    if (current(actor, generation))
      error.value = failure instanceof Error ? failure.message : '批量确认失败'
  } finally {
    busy.value = false
  }
  if (current(actor, generation) && pending.value) await perform()
}
async function perform() {
  const saved = pending.value
  if (!saved || busy.value || !props.canManage || props.disabled || saved.ownerId !== owner.value)
    return
  busy.value = true
  error.value = ''
  const generation = epoch,
    actor = owner.value
  try {
    const value = (
      await api.request<SourceBatchResult>(
        `/knowledge-bases/${saved.knowledgeId}/document-actions`,
        {
          method: 'POST',
          schema: 'SourceBatchResult',
          body: saved.body,
          idempotencyKey: saved.key,
          ...(saved.workspaceId ? { workspaceId: saved.workspaceId } : {}),
        }
      )
    ).data
    if (!current(actor, generation)) return
    const ids = saved.body.items.map((item) => item.sourceId)
    if (
      value.items.length !== ids.length ||
      value.items.some((item, i) => item.sourceId !== ids[i])
    )
      throw new Error('批量回执身份与原请求不一致，请保留原请求核对。')
    removeKnowledgeCommand(saved)
    pending.value = null
    result.value = value
    const failed = value.items
      .filter((item) => item.status === 'failed')
      .map((item) => item.sourceId)
    notice.value = `已核对 ${value.items.length} 项，${failed.length} 项失败。受理不代表清理或重试已经完成。`
    emit('completed', failed)
  } catch (failure) {
    if (!current(actor, generation)) return
    if (failure instanceof ApiError && [401, 403].includes(failure.status)) result.value = null
    error.value = failure instanceof Error ? failure.message : '批量操作结果未知，请核对原请求'
  } finally {
    if (alive) busy.value = false
  }
}
onMounted(() => {
  try {
    const saved = owner.value
      ? readKnowledgeCommand(owner.value, props.knowledge.id, 'batch')
      : null
    if (saved?.kind === 'batch' && saved.workspaceId === props.knowledge.workspaceId) {
      pending.value = saved
      action.value = saved.body.action
    }
  } catch (failure) {
    blocked.value = true
    error.value = failure instanceof Error ? failure.message : '原请求恢复失败'
  }
})
onBeforeUnmount(() => {
  alive = false
  epoch++
})
</script>
<style scoped>
.batch-panel {
  margin: 20px 0;
  padding: 18px;
  border: 1px solid #dbe3f1;
  border-radius: 8px;
  background: #f7f9fd;
}
.batch-panel .resource-toolbar {
  justify-content: flex-start;
  flex-wrap: wrap;
}
.batch-panel .resource-toolbar label {
  display: grid;
  gap: 8px;
  flex: none;
  width: 220px;
}
.batch-panel label {
  display: flex;
  align-items: center;
  gap: 10px;
}
.batch-panel select {
  width: 220px;
}
.batch-panel ul {
  padding-left: 20px;
  overflow-wrap: anywhere;
}
.batch-confirm input {
  width: auto;
}
</style>
