<template>
  <section
    class="citation-panel my-6 break-words"
    :aria-label="translate('knowledge.detail.citationStatus')"
  >
    <Accordion v-model="panelExpanded">
      <AccordionItem value="citations" :title="translate('knowledge.detail.citationStatus')">
        <div class="space-y-3">
          <p v-if="list.busy && !quietly" class="text-sm text-muted-foreground" role="status">
            {{ translate('knowledge.detail.checkingCitations') }}
          </p>
          <Alert v-else-if="list.error" tone="error">{{ list.error }}</Alert>
          <p v-else-if="!canRead" class="text-sm text-muted-foreground" role="status">
            {{ translate('knowledge.detail.citationDenied') }}
          </p>
          <template v-else-if="checkedAt">
            <p v-if="!list.items.length" class="text-sm text-muted-foreground" role="status">
              {{ translate('knowledge.detail.noCitations') }}
            </p>
            <p v-else class="text-xs text-muted-foreground" role="status">
              {{ translate('knowledge.detail.verifiedCount', { count: list.items.length })
              }}{{ list.nextCursor ? translate('knowledge.detail.moreCitationsRemain') : '' }}
              ·
              {{ checkedAt }}
            </p>
            <ul class="divide-y divide-border/80">
              <li
                v-for="item in list.items"
                :key="item.id"
                class="space-y-1.5 py-3.5 first:pt-1 last:pb-1"
              >
                <strong class="block text-sm font-semibold text-foreground">
                  {{ item.sourceMetadata.title }}
                </strong>
                <p
                  class="text-xs font-medium"
                  :class="
                    item.status !== 'valid'
                      ? 'text-[var(--status-warning-fg)]'
                      : 'text-[var(--status-success-fg)]'
                  "
                >
                  {{ statuses[item.status] }}
                </p>
                <p class="text-xs text-muted-foreground">{{ item.location }}</p>
                <Accordion>
                  <AccordionItem
                    value="claim"
                    :title="translate('knowledge.detail.viewCitedContent')"
                  >
                    <p class="text-sm leading-relaxed text-foreground">{{ item.claim }}</p>
                  </AccordionItem>
                </Accordion>
              </li>
            </ul>
          </template>
          <div v-if="canRead || list.error" class="flex flex-wrap items-center gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              :aria-disabled="list.busy"
              :class="list.busy ? 'cursor-progress opacity-65' : ''"
              @click="check()"
            >
              {{ translate('knowledge.detail.refreshCitations') }}
            </Button>
            <Button
              v-if="list.nextCursor"
              variant="outline"
              size="sm"
              type="button"
              :aria-disabled="list.busy"
              :class="list.busy ? 'cursor-progress opacity-65' : ''"
              @click="more"
            >
              {{ translate('knowledge.detail.moreCitations') }}
            </Button>
          </div>
        </div>
      </AccordionItem>
    </Accordion>
  </section>
</template>
<script setup lang="ts">
import { translate } from './messages'

import {
  computed,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue'
import type { Citation, CitationList, Workspace } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import { api } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import { formatClock } from '../shared/format'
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
  get valid() {
    return translate('knowledge.detail.citationValid')
  },
  get needs_review() {
    return translate('knowledge.detail.citationReview')
  },
  get source_removed() {
    return translate('knowledge.detail.citationRemoved')
  },
  get policy_changed() {
    return translate('knowledge.detail.citationAccessChanged')
  },
}
const panelExpanded = ref<string[]>([]),
  opened = computed(() => panelExpanded.value.includes('citations')),
  // 这次读取不显示“正在核对”：已核对的列表留到新结果到达。
  quietly = ref(false),
  checkedAt = ref('')
// 来源授权、正文修订、主体或范围每变一次加一；在途读取读到的团队授权和核对时间不再写回。
let epoch = 0,
  active = true
// 团队范围要先读到当前团队的授权才知道能不能读，所以这里不看团队的 canRead。
const readable = () =>
  active && opened.value && sameOwner() && (!!props.workspaceId || canRead.value)
const none = () => ({ items: [], nextCursor: null })
const list = reactive(
  useAppendList<Citation>({
    canRead: readable,
    key: (item) => item.id,
    get failureText() {
      return translate('knowledge.detail.citationReadFailed')
    },
    async read(cursor) {
      const current = epoch
      const { deckId, revision, workspaceId } = props
      const valid = () =>
        readable() &&
        current === epoch &&
        props.deckId === deckId &&
        props.revision === revision &&
        props.workspaceId === workspaceId
      if (workspaceId) {
        // 列表只缓存已加载团队，不能据第一页或个人权限推断当前团队的来源授权。
        const { data } = await api.request<Workspace>(`/workspaces/${workspaceId}`, {
          schema: 'Workspace',
          workspaceId,
        })
        if (!valid()) return none()
        if (data.id !== workspaceId)
          throw new Error(translate('knowledge.detail.teamScopeMismatch'))
        teamActions.value = data.actions
      }
      if (!canRead.value) {
        forget()
        return none()
      }
      const query = new URLSearchParams({ limit: '20' })
      if (cursor) query.set('cursor', cursor)
      const { data } = await api.request<CitationList>(`/decks/${deckId}/citations?${query}`, {
        schema: 'CitationList',
        workspaceId,
      })
      if (!valid() || !canRead.value) return none()
      checkedAt.value = formatClock(data.snapshotAt)
      return data
    },
    // 失败或撤权后移除旧状态，避免旧的“有效”结论继续为当前正文背书。
    onFailure: forget,
  })
)
function forget() {
  list.items = []
  list.nextCursor = null
  checkedAt.value = ''
}
// quiet：回到窗口时的重新核对。已核对的列表留到新结果到达，只有读取失败才撤下。
function check(quiet = false) {
  // 使用aria-disabled保留刷新入口的键盘焦点，实际请求仍由busy阻止重复触发。
  if (!readable() || list.busy) return
  // 没有可保留的结果时照常显示读取中。
  quietly.value = quiet && !!checkedAt.value
  if (!quietly.value) forget()
  void list.reload()
}
function more() {
  if (!readable() || list.busy) return
  // 追加下一页时已核对的引用留在原处。
  quietly.value = true
  void list.more()
}
function refreshVisible() {
  if (document.visibilityState === 'visible') check(true)
}
// 作废在途读取并撤下已显示的引用。
function reset() {
  epoch++
  teamActions.value = []
  list.clear()
  checkedAt.value = ''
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
    reset()
    check()
  }
)
onMounted(() => {
  window.addEventListener('focus', refreshVisible)
  document.addEventListener('visibilitychange', refreshVisible)
})
onDeactivated(() => {
  active = false
  reset()
})
onActivated(() => {
  if (active) return
  active = true
  check()
})
onBeforeUnmount(() => {
  active = false
  epoch++
  window.removeEventListener('focus', refreshVisible)
  document.removeEventListener('visibilitychange', refreshVisible)
})
</script>
<style scoped>
button[aria-disabled='true'] {
  cursor: progress;
  opacity: 0.65;
}
</style>
