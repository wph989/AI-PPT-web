<template>
  <section
    class="knowledge-editor"
    role="region"
    aria-labelledby="knowledge-editor-title"
    @keydown.esc.stop="close"
  >
    <header>
      <div>
        <h2 id="knowledge-editor-title" ref="heading" tabindex="-1">
          {{ knowledgeId ? '知识库详情' : '新建知识库' }}
        </h2>
        <p class="muted">{{ workspaceId ? '团队共享资源' : '个人资源' }}</p>
      </div>
      <button :disabled="busy || unknown" @click="close">关闭</button>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <form @submit.prevent="save">
      <label
        >知识库名称<input
          v-model="draft.name"
          maxlength="120"
          required
          :disabled="busy || unknown || !canManage"
      /></label>
      <label
        >知识库说明<textarea
          v-model="draft.description"
          rows="5"
          maxlength="2000"
          :disabled="busy || unknown || !canManage"
        ></textarea>
      </label>
      <p v-if="current" class="muted">
        资源身份 {{ current.id }} · 修订 {{ current.revision }} · {{ current.documentCount }} 份资料
      </p>
      <p v-if="conflict" class="design-notice">
        服务器名称：{{ current?.name }}。草稿已保留，请比较后再保存。
      </p>
      <div class="page-actions">
        <button
          v-if="canManage"
          class="primary"
          :disabled="busy || unknown || (!!knowledgeId && !etag)"
        >
          {{ knowledgeId ? '保存知识库' : '创建知识库' }}</button
        ><button v-if="knowledgeId || unknown" type="button" :disabled="busy" @click="recover">
          {{ unknown ? '核对知识库保存结果' : '读取当前知识库并保留草稿' }}
        </button>
      </div>
    </form>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, onBeforeUnmount, reactive, ref } from 'vue'
import type { KnowledgeBase, KnowledgeInput, KnowledgePatch } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import {
  readKnowledgeCreation,
  saveKnowledgeCreation,
  removeKnowledgeCreation,
  type KnowledgeCreation,
} from './knowledge-create-recovery'
const props = defineProps<{
  knowledgeId: string | null
  workspaceId: string | null
  actions: string[]
}>()
const emit = defineEmits<{ close: []; changed: [] }>()
const session = useSession(),
  current = ref<KnowledgeBase | null>(null),
  etag = ref<string | null>(null),
  busy = ref(false),
  unknown = ref(false),
  conflict = ref(false),
  error = ref(''),
  notice = ref(''),
  heading = ref<HTMLElement>()
const draft = reactive({ name: '', description: '' })
const ownerId = session.me?.user.id ?? ''
let active = true
let initialized = false
let creation: KnowledgeCreation | null = null
const accessLost = ref(false)
const valid = () => active && session.me?.user.id === ownerId
const canManage = computed(
  () =>
    !accessLost.value &&
    (props.knowledgeId
      ? props.actions.includes('knowledge.manage') &&
        !!current.value &&
        (current.value.ownerId === session.me?.user.id ||
          (current.value.visibility === 'workspace' &&
            [
              'workspace.read',
              'workspace.manage',
              'workspace.members.manage',
              'workspace.roles.assign',
            ].every((action) => props.actions.includes(action))))
      : props.actions.includes('knowledge.create'))
)
const options = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})
let sent:
  | { kind: 'create'; body: KnowledgeInput; key: string }
  | { kind: 'patch'; body: KnowledgePatch; etag: string }
  | null = null
function close() {
  if (!busy.value && !unknown.value) emit('close')
}
function matches(value: KnowledgeBase) {
  return (
    value.name === sent?.body.name &&
    (sent?.body.description === undefined || value.description === sent.body.description)
  )
}
function handleFailure(failure: unknown) {
  if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
    current.value = null
    etag.value = null
    Object.assign(draft, { name: '', description: '' })
    initialized = false
    accessLost.value = true
    conflict.value = false
    if (!creation) sent = null
    unknown.value = !!creation
  }
  error.value = failure instanceof Error ? failure.message : '知识库读取失败'
}
async function read() {
  const result = await api.request<KnowledgeBase>(`/knowledge-bases/${props.knowledgeId}`, {
    schema: 'KnowledgeBase',
    ...options(),
  })
  if (!valid()) throw new Error('当前账号已变化。')
  current.value = result.data
  accessLost.value = false
  etag.value = result.etag
  // 第一次成功读取必须初始化完整字段；之后才保留用户已有的草稿。
  if (!initialized) {
    Object.assign(draft, { name: result.data.name, description: result.data.description ?? '' })
    initialized = true
  }
  return result.data
}
async function perform() {
  if (!sent || !valid()) return
  if (creation) saveKnowledgeCreation(creation)
  const result =
    sent.kind === 'create'
      ? await api.request<KnowledgeBase>('/knowledge-bases', {
          method: 'POST',
          body: sent.body,
          idempotencyKey: sent.key,
          schema: 'KnowledgeBase',
          ...options(),
        })
      : await api.request<KnowledgeBase>(`/knowledge-bases/${props.knowledgeId}`, {
          method: 'PATCH',
          body: sent.body,
          etag: sent.etag,
          schema: 'KnowledgeBase',
          ...options(),
        })
  if (!valid()) return
  if (creation) removeKnowledgeCreation(creation)
  creation = null
  current.value = result.data
  etag.value = result.etag
  unknown.value = false
  sent = null
  emit('changed')
  notice.value = '知识库已保存。'
  if (!props.knowledgeId) emit('close')
}
async function save() {
  if (busy.value || unknown.value || !canManage.value || !valid()) return
  error.value = ''
  notice.value = ''
  conflict.value = false
  if (!draft.name.trim()) {
    error.value = '知识库名称不能为空。'
    return
  }
  if (props.knowledgeId && current.value?.description && !draft.description.trim()) {
    error.value = '当前接口不支持清空已有知识库说明，请填写说明后再保存。'
    return
  }
  // 协议中的说明可省略，但提供时不能为空；空白创建不能保存成无法恢复的非法请求。
  const description = draft.description.trim()
  sent = props.knowledgeId
    ? {
        kind: 'patch',
        body: { name: draft.name.trim(), ...(description ? { description } : {}) },
        etag: etag.value!,
      }
    : {
        kind: 'create',
        body: {
          name: draft.name.trim(),
          ...(description ? { description } : {}),
          visibility: props.workspaceId ? 'workspace' : 'private',
          workspaceId: props.workspaceId,
        },
        key: crypto.randomUUID(),
      }
  busy.value = true
  try {
    if (sent.kind === 'create') {
      creation = { ownerId, workspaceId: props.workspaceId, body: sent.body, key: sent.key }
      saveKnowledgeCreation(creation)
    }
    await perform()
  } catch (failure) {
    if (!valid()) return
    // 超时无法证明服务端未受理；保留原正文和原键，刷新后仍核对同一次创建。
    unknown.value =
      !(failure instanceof ApiError) || failure.status >= 500 || [408, 429].includes(failure.status)
    conflict.value = failure instanceof ApiError && failure.status === 412
    if (!unknown.value && creation) {
      removeKnowledgeCreation(creation)
      creation = null
    }
    error.value = unknown.value
      ? '保存尚未确认，请先核对结果；草稿和原请求已保留。'
      : failure instanceof Error
        ? failure.message
        : '保存失败'
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status))
      handleFailure(failure)
  } finally {
    busy.value = false
  }
}
async function recover() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (unknown.value && sent?.kind === 'create') {
      await perform()
      return
    }
    const value = await read()
    if (unknown.value && sent?.kind === 'patch') {
      if (matches(value)) {
        unknown.value = false
        sent = null
        emit('changed')
        notice.value = '已核对知识库保存结果。'
      } else if (etag.value === sent.etag) {
        unknown.value = false
        sent = null
        notice.value = '当前修订未变化，原保存未生效，可重新保存。'
      } else {
        unknown.value = false
        conflict.value = true
        sent = null
        notice.value = '当前知识库已变化，请比较保留草稿后保存。'
      }
    } else {
      notice.value = '已读取当前知识库，编辑草稿已保留。'
    }
  } catch (failure) {
    handleFailure(failure)
    if (current.value && failure instanceof ApiError && failure.status >= 500)
      error.value += '；当前显示上次读取的快照，编辑草稿已保留。'
  } finally {
    busy.value = false
  }
}
onMounted(async () => {
  await nextTick()
  heading.value?.focus()
  if (props.knowledgeId) {
    busy.value = true
    try {
      await read()
    } catch (failure) {
      handleFailure(failure)
    } finally {
      busy.value = false
    }
  } else {
    try {
      creation = readKnowledgeCreation(ownerId, props.workspaceId)
      if (creation) {
        sent = { kind: 'create', body: creation.body, key: creation.key }
        Object.assign(draft, creation.body)
        unknown.value = true
        notice.value = '已恢复原创建请求，请核对知识库保存结果。'
      }
    } catch (failure) {
      unknown.value = true
      handleFailure(failure)
    }
  }
})
onBeforeUnmount(() => {
  active = false
})
</script>
<style scoped>
.knowledge-editor {
  position: fixed;
  inset: 70px 0 0 auto;
  width: min(540px, calc(100vw - 250px));
  padding: 26px;
  background: white;
  box-shadow: -8px 0 35px #2439581f;
  z-index: 20;
  overflow-y: auto;
  border-left: 1px solid #dbe3f1;
}
.knowledge-editor header {
  display: flex;
  justify-content: space-between;
  align-items: start;
  gap: 16px;
}
.knowledge-editor label {
  display: grid;
  gap: 8px;
  margin: 24px 0;
}
.knowledge-editor textarea {
  width: 100%;
  padding: 12px;
  border: 1px solid #cad6e9;
  border-radius: 6px;
  font: inherit;
  resize: vertical;
}
.knowledge-editor .page-actions {
  flex-wrap: wrap;
  margin-top: 24px;
}
.knowledge-editor .muted {
  overflow-wrap: anywhere;
}
</style>
