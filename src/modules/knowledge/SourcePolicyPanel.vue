<template>
  <details
    class="source-policy-panel"
    ref="details"
    :open="initialOpen || undefined"
    @toggle="opened"
  >
    <summary>{{ factsOnly ? '知识库与资料范围' : '资料与配图来源' }}</summary>
    <p v-if="!canRead" role="status">当前账号没有文稿来源读取权限。</p>
    <p v-if="busy" role="status">正在核对资料范围…</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <form v-if="draft" @submit.prevent="save">
      <label
        >事实资料范围<select
          v-model="draft.mode"
          :disabled="!canEdit || busy || !!pending"
          @change="modeChanged"
        >
          <option value="selected_only">仅使用所选资料</option>
          <option value="mixed">允许所选资料与联网来源</option>
        </select></label
      >
      <fieldset :disabled="!canEdit || busy || !!pending">
        <legend>知识库范围</legend>
        <p v-if="knowledgeError" class="error">{{ knowledgeError }}</p>
        <p v-if="!libraries.length" class="muted">尚未加载到可选择的个人知识库。</p>
        <label v-for="library in libraries" :key="library.id" class="checkbox"
          ><input v-model="draft.knowledgeBaseIds" type="checkbox" :value="library.id" />{{
            library.name
          }}</label
        >
        <p
          v-for="id in draft.knowledgeBaseIds.filter(
            (id) => !libraries.some((item) => item.id === id)
          )"
          :key="id"
          class="muted"
        >
          已选知识库：{{ id }}（保留原选择）
        </p>
        <p v-if="draft.sourceVersionIds.length" class="muted">
          已固定 {{ draft.sourceVersionIds.length }} 个资料版本，本次更改保留原版本选择。
        </p>
        <LoadMoreButton v-if="libraryCursor" native-type="button" @click="loadLibraries(true)">
          加载更多知识库
        </LoadMoreButton>
      </fieldset>
      <fieldset v-if="!factsOnly" :disabled="!canEdit || busy || !!pending">
        <legend>独立渠道</legend>
        <label class="checkbox"
          ><input
            v-model="draft.webSearch"
            type="checkbox"
            :disabled="draft.mode !== 'mixed'"
          />联网检索事实资料</label
        >
        <label class="checkbox"
          ><input
            v-model="draft.knowledgeBaseImages"
            type="checkbox"
            :disabled="!draft.knowledgeBaseIds.length && !draft.sourceVersionIds.length"
          />从所选知识库或资料取图</label
        >
        <label class="checkbox"
          ><input
            v-model="draft.imageSearch"
            type="checkbox"
            :disabled="draft.mode !== 'mixed'"
          />联网搜索配图</label
        >
        <p class="muted">事实资料与两种图片渠道分别控制；许可不明的图片仍需手动确认。</p>
      </fieldset>
      <div class="row-actions">
        <ElButton native-type="button" :disabled="busy" @click="load">
          {{ pending ? '核对原来源设置' : '刷新来源设置' }}
        </ElButton>
        <ElButton
          v-if="pending && frozen"
          native-type="button"
          :disabled="busy || !canEdit"
          @click="save"
        >
          核对原来源保存请求
        </ElButton>
        <ElButton
          v-if="!pending"
          class="primary"
          :disabled="busy || !canEdit"
          native-type="submit"
          type="primary"
          >保存来源范围</ElButton
        >
      </div>
      <p v-if="pending" role="status" class="design-notice">
        保存结果待核对，原选择和请求身份已保留；可读取当前设置或按原身份核对保存请求。
      </p>
    </form>
    <ImageSearchPanel
      v-if="current && !factsOnly"
      :key="deckId"
      :deck-id="deckId"
      :policy="current"
      :replacement-target="imageTarget"
      @changed="emit('changed')"
    />
  </details>
</template>
<script setup lang="ts">
import { recoverySession } from '../shared/recovery-storage'

import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { ElButton } from 'element-plus'

import { computed, onBeforeUnmount, ref, watch, nextTick } from 'vue'
import type {
  KnowledgeBase,
  KnowledgeList,
  SourcePolicy,
  SourcePolicyRevision,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import ImageSearchPanel from './ImageSearchPanel.vue'
import {
  readSourcePolicyRequest,
  sourcePolicyRecoveryKey,
  type SourcePolicyRequest,
} from './source-policy-recovery'
const props = defineProps<{
    deckId: string
    imageTarget?: { slideId: string; elementId: string; altText: string }
    initialOpen?: boolean
    factsOnly?: boolean
  }>(),
  emit = defineEmits<{ changed: [] }>(),
  session = useSession(),
  owner = session.me!.user.id
const canRead = computed(
    () => session.me?.user.id === owner && session.me.personalActions.includes('deck.read')
  ),
  canEdit = computed(() => canRead.value && session.me?.personalActions.includes('deck.edit'))
const current = ref<SourcePolicyRevision | null>(null),
  draft = ref<SourcePolicy | null>(null),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  pending = ref(false),
  libraries = ref<KnowledgeBase[]>([]),
  libraryCursor = ref<string | null>(null),
  knowledgeError = ref('')
const details = ref<HTMLDetailsElement>()
watch(
  [() => props.imageTarget, current],
  async ([target]) => {
    if (!target) return
    await nextTick()
    if (details.value) details.value.open = true
    if (current.value) {
      const input = details.value?.querySelector<HTMLInputElement>('.image-search-panel input')
      input?.focus()
      input?.scrollIntoView({ block: 'nearest' })
    }
  },
  { immediate: true }
)
const frozen = ref<SourcePolicyRequest | null>(null)
let recoveryError = ''
try {
  const restored = readSourcePolicyRequest(owner, props.deckId)
  frozen.value = restored
  if (restored) {
    pending.value = true
    draft.value = structuredClone(restored.body)
  }
} catch (failure) {
  recoveryError = failure instanceof Error ? failure.message : '原来源保存请求无法恢复。'
  pending.value = true
}
let active = true
const valid = () => active && canRead.value
function modeChanged() {
  if (draft.value?.mode === 'selected_only') {
    draft.value.webSearch = false
    draft.value.imageSearch = false
  }
}
function same(a: SourcePolicy, b: SourcePolicy) {
  return (
    a.mode === b.mode &&
    a.webSearch === b.webSearch &&
    !!a.imageSearch === !!b.imageSearch &&
    !!a.knowledgeBaseImages === !!b.knowledgeBaseImages &&
    JSON.stringify(a.knowledgeBaseIds) === JSON.stringify(b.knowledgeBaseIds) &&
    JSON.stringify(a.sourceVersionIds) === JSON.stringify(b.sourceVersionIds) &&
    JSON.stringify(a.priority) === JSON.stringify(b.priority)
  )
}
async function loadLibraries(append = false) {
  if (!session.me?.personalActions.includes('knowledge.read')) return
  try {
    const { data } = await api.request<KnowledgeList>(
      `/knowledge-bases?limit=50${append && libraryCursor.value ? `&cursor=${encodeURIComponent(libraryCursor.value)}` : ''}`,
      { schema: 'KnowledgeList' }
    )
    if (!valid()) return
    libraries.value = append ? [...libraries.value, ...data.items] : data.items
    libraryCursor.value = data.nextCursor
    knowledgeError.value = ''
  } catch (failure) {
    if (valid())
      knowledgeError.value = failure instanceof Error ? failure.message : '知识库加载失败。'
  }
}
async function load() {
  if (busy.value || !valid()) return
  busy.value = true
  error.value = ''
  try {
    const { data } = await api.request<SourcePolicyRevision>(
      `/decks/${props.deckId}/source-policy`,
      { schema: 'SourcePolicyRevision' }
    )
    if (!valid()) return
    if (data.deckId !== props.deckId) throw new Error('来源设置与文稿不一致。')
    current.value = data
    if (recoveryError) error.value = recoveryError
    else if (pending.value) {
      notice.value =
        draft.value && same(data.policy, draft.value)
          ? '当前来源设置已符合本次选择。'
          : '当前设置与草稿不同，请比较后重新确认保存。'
      if (draft.value && same(data.policy, draft.value)) {
        draft.value = structuredClone(data.policy)
        clearRequest()
      }
      if (!frozen.value) pending.value = false
    } else draft.value = structuredClone(data.policy)
    await loadLibraries()
  } catch (failure) {
    if (valid()) error.value = failure instanceof Error ? failure.message : '来源设置读取失败。'
  } finally {
    if (active) busy.value = false
  }
}
async function save() {
  if (!draft.value || !current.value || busy.value || recoveryError || !canEdit.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    // Vue的响应式代理不能交给structuredClone；只复制协议中的JSON值。
    const body = JSON.parse(JSON.stringify(draft.value)) as SourcePolicy
    if (!body.knowledgeBaseIds.length && !body.sourceVersionIds.length)
      body.knowledgeBaseImages = false
    const request = frozen.value ?? {
      version: 1 as const,
      ownerId: owner,
      deckId: props.deckId,
      key: crypto.randomUUID(),
      etag: `"${current.value.revision}"`,
      body,
    }
    // 先存原键、正文与ETag再外呼；刷新和未知重放不能变成新一次来源修改。
    recoverySession.setItem(sourcePolicyRecoveryKey(owner, props.deckId), JSON.stringify(request))
    frozen.value = request
    pending.value = true
    const { data } = await api.request<SourcePolicyRevision>(
      `/decks/${props.deckId}/source-policies`,
      {
        method: 'POST',
        body: request.body,
        idempotencyKey: request.key,
        etag: request.etag,
        schema: 'SourcePolicyRevision',
      }
    )
    if (!valid()) return
    if (data.deckId !== props.deckId) throw new Error('来源保存回执不一致。')
    clearRequest()
    current.value = data
    draft.value = structuredClone(data.policy)
    notice.value = `来源范围已保存${data.affectedCitationCount ? `，${data.affectedCitationCount} 处已有引用需关注` : ''}。`
    emit('changed')
  } catch (failure) {
    if (!valid()) return
    if (failure instanceof ApiError && failure.status < 500) {
      clearRequest()
      // 明确拒绝后仍保留选择；先读取当前修订，再由用户决定是否提交新命令。
      pending.value = failure.status === 412
    }
    error.value = failure instanceof Error ? failure.message : '来源设置保存未确认。'
  } finally {
    if (active) busy.value = false
  }
}
function clearRequest() {
  recoverySession.removeItem(sourcePolicyRecoveryKey(owner, props.deckId))
  frozen.value = null
  pending.value = false
}
function opened(event: Event) {
  if ((event.currentTarget as HTMLDetailsElement).open && !current.value) void load()
}
watch(canRead, (value) => {
  if (!value) {
    current.value = null
    draft.value = null
    libraries.value = []
    pending.value = false
    frozen.value = null
  }
})
onBeforeUnmount(() => {
  active = false
})
</script>
<style scoped>
.source-policy-panel {
  margin-top: 24px;
  padding-top: 18px;
  border-top: 1px solid #dbe3f1;
}
summary {
  cursor: pointer;
  font-weight: 600;
}
form {
  display: grid;
  gap: 16px;
  margin-top: 20px;
}
form > label {
  display: grid;
  gap: 8px;
}
select {
  /* 选择器也在全局Drawer中使用，不能依赖页面壳层的表单样式来保证可读与可点击尺寸。 */
  width: 100%;
  min-height: 40px;
  padding: 6px 10px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  background: var(--el-bg-color, #fff);
  color: var(--el-text-color-primary);
  font: inherit;
}
fieldset {
  border: 1px solid #dbe3f1;
  border-radius: 10px;
  min-width: 0;
  padding: 12px;
}
legend {
  padding: 0 6px;
  font-weight: 600;
}
.checkbox {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin: 10px 0;
}
.checkbox input {
  width: auto;
  margin-top: 5px;
}
</style>
