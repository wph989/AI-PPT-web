<template>
  <details class="citation-panel" aria-label="当前引用状态" @toggle="toggle">
    <summary>当前引用状态</summary>
    <p class="muted">按当前正文核对；演讲备注保留采用时的来源记录。</p>
    <p v-if="busy" role="status">正在核对引用状态…</p>
    <p v-else-if="error" class="error" role="alert">{{ error }}</p>
    <p v-else-if="!canRead" role="status">当前账号没有文稿引用读取权限。</p>
    <template v-else-if="checkedAt">
      <p v-if="!items.length" role="status">当前正文没有来源引用。</p>
      <p v-else role="status">
        已核对 {{ items.length }} 条{{ cursor ? '，还有更多引用' : '' }} · {{ checkedAt }}
      </p>
      <ul>
        <li v-for="item in items" :key="item.id">
          <strong>{{ item.sourceMetadata.title }}</strong>
          <p :class="{ 'citation-attention': item.status !== 'valid' }">
            {{ statuses[item.status] }}
          </p>
          <p class="muted">{{ item.location }}</p>
          <details>
            <summary>查看关联正文</summary>
            <p>{{ item.claim }}</p>
          </details>
        </li>
      </ul>
    </template>
    <div v-if="canRead" class="row-actions">
      <ElButton native-type="button" :aria-disabled="busy" @click="load(false)"
        >刷新引用状态</ElButton
      >
      <LoadMoreButton v-if="cursor" native-type="button" :aria-disabled="busy" @click="load(true)">
        加载更多引用
      </LoadMoreButton>
    </div>
  </details>
</template>
<script setup lang="ts">
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { ElButton } from 'element-plus'

import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import type { Citation, CitationList, Workspace } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useSession } from '../identity/session'

const props = defineProps<{ deckId: string; revision: number; workspaceId?: string }>()
const session = useSession()
const owner = session.me?.user.id
const teamActions = ref<string[]>([])
const sameOwner = () => !!owner && session.me?.user.id === owner
const canRead = computed(
  () =>
    sameOwner() &&
    ['deck.read', 'source.read'].every((action) =>
      (props.workspaceId ? teamActions.value : session.me!.personalActions).includes(action)
    )
)
const statuses: Record<Citation['status'], string> = {
  valid: '当前引用有效',
  needs_review: '待复核：正文或证据已变化',
  source_removed: '来源已移除',
  policy_changed: '来源权限或使用策略已变化',
}
const opened = ref(false),
  busy = ref(false),
  error = ref(''),
  checkedAt = ref('')
const items = ref<Citation[]>([]),
  cursor = ref<string | null>(null)
let generation = 0,
  active = true

function clear() {
  items.value = []
  cursor.value = null
  checkedAt.value = ''
}
async function load(more = false) {
  // 使用aria-disabled保留刷新入口的键盘焦点，实际请求仍由busy阻止重复触发。
  if (!active || !opened.value || !sameOwner() || busy.value) return
  if (!props.workspaceId && !canRead.value) return
  const current = ++generation
  const { deckId, revision, workspaceId } = props
  const valid = () =>
    active &&
    opened.value &&
    sameOwner() &&
    current === generation &&
    props.deckId === deckId &&
    props.revision === revision &&
    props.workspaceId === workspaceId
  const query = new URLSearchParams({ limit: '20' })
  if (more && cursor.value) query.set('cursor', cursor.value)
  if (!more) clear()
  busy.value = true
  error.value = ''
  try {
    if (workspaceId) {
      // 列表只缓存已加载团队，不能据第一页或个人权限推断当前团队的来源授权。
      const { data } = await api.request<Workspace>(`/workspaces/${workspaceId}`, {
        schema: 'Workspace',
        workspaceId,
      })
      if (!valid()) return
      if (data.id !== workspaceId) throw new Error('团队授权范围不一致，请刷新重试。')
      teamActions.value = data.actions
    }
    if (!canRead.value) {
      clear()
      return
    }
    const { data } = await api.request<CitationList>(`/decks/${deckId}/citations?${query}`, {
      schema: 'CitationList',
      workspaceId,
    })
    if (!valid() || !canRead.value) return
    items.value = more ? [...items.value, ...data.items] : data.items
    cursor.value = data.nextCursor
    checkedAt.value = new Date(data.snapshotAt).toLocaleTimeString('zh-CN', { hour12: false })
  } catch (failure) {
    if (!valid()) return
    // 失败或撤权后移除旧状态，避免旧的“有效”结论继续为当前正文背书。
    clear()
    error.value = failure instanceof Error ? failure.message : '引用读取失败，请刷新重试。'
  } finally {
    if (valid()) busy.value = false
  }
}
function toggle(event: Event) {
  opened.value = (event.currentTarget as HTMLDetailsElement).open
}
function refreshVisible() {
  if (document.visibilityState === 'visible') void load()
}
watch(
  [
    opened,
    () => session.me,
    () => session.me?.session?.authorizationRevision,
    () => session.me?.personalActions.join(','),
    () => session.workspaces.find((team) => team.id === props.workspaceId)?.actions.join(','),
    () => props.deckId,
    () => props.revision,
    () => props.workspaceId,
  ],
  () => {
    // 来源授权、页面修订、主体或范围变化立即隔离旧分页及迟到响应。
    generation++
    busy.value = false
    error.value = ''
    teamActions.value = []
    clear()
    void load()
  }
)
onMounted(() => {
  window.addEventListener('focus', refreshVisible)
  document.addEventListener('visibilitychange', refreshVisible)
})
onDeactivated(() => {
  active = false
  generation++
  busy.value = false
  teamActions.value = []
  clear()
})
onActivated(() => {
  if (active) return
  active = true
  void load()
})
onBeforeUnmount(() => {
  active = false
  generation++
  window.removeEventListener('focus', refreshVisible)
  document.removeEventListener('visibilitychange', refreshVisible)
})
</script>
<style scoped>
.citation-panel {
  margin-block: 24px;
  padding-block: 18px;
  border-block: 1px solid #dbe3f1;
  overflow-wrap: anywhere;
}
summary {
  cursor: pointer;
  font-weight: 600;
}
ul {
  padding: 0;
  list-style: none;
}
li {
  padding-block: 14px;
  border-bottom: 1px solid #dbe3f1;
}
li:last-child {
  border-bottom: 0;
}
li p {
  margin-block: 6px;
}
.citation-attention {
  color: #8a3b08;
  font-weight: 600;
}
button[aria-disabled='true'] {
  cursor: progress;
  opacity: 0.65;
}
</style>
