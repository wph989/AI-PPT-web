<template>
  <section class="min-w-0 space-y-5" :aria-label="translate('task.schedule.title')">
    <PageHeader tag="h2" :title="translate('task.schedule.title')">
      <template #actions>
        <div ref="toolbar" class="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" :disabled="refreshing" @click="refresh">
            <RefreshCw class="size-4" aria-hidden="true" />
            {{ translate('task.schedule.refresh') }}
          </Button>
          <Button
            v-if="canManage"
            size="sm"
            :disabled="!!switchReason"
            :title="switchReason || undefined"
            @click="open(null, $event.currentTarget)"
          >
            <Plus class="size-4" aria-hidden="true" />{{ translate('task.schedule.create') }}
          </Button>
          <!-- 抽屉收起后草稿和待核对的结果都还在，这里是回去的入口。 -->
          <Button
            v-if="editing && collapsed"
            data-resume
            variant="secondary"
            size="sm"
            @click="collapsed = false"
          >
            {{
              translate(status.unknown ? 'task.schedule.resumeVerify' : 'task.schedule.resumeDraft')
            }}
          </Button>
        </div>
      </template>
    </PageHeader>
    <Alert v-if="storeBroken" tone="error">
      {{ translate('task.scheduleForm.scheduleStoreBroken') }}
    </Alert>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <Card
      as="section"
      class="min-w-0 space-y-4 p-5"
      :aria-label="translate('task.scheduleForm.scheduleList')"
      :aria-busy="list.busy"
    >
      <form role="search" class="workspace-toolbar" @submit.prevent="list.search(searchDraft)">
        <!-- 读取途中不置灰：回车搜索后焦点留在输入框里。 -->
        <SearchField
          :id="searchId"
          v-model="searchDraft"
          :aria-label="translate('task.schedule.search')"
          :clear-label="translate('task.schedule.clear')"
          :disabled="!canRead"
          maxlength="200"
          :placeholder="translate('task.schedule.searchPlaceholder')"
          :submit-label="translate('task.schedule.submit')"
          @clear="clearSearch"
        />
        <Button
          v-if="!searchDraft && list.query"
          variant="ghost"
          :disabled="!canRead"
          @click="clearSearch"
        >
          {{ translate('task.schedule.clear') }}
        </Button>
      </form>
      <p v-if="list.busy && !list.items.length" class="text-sm text-muted-foreground" role="status">
        {{ translate('task.schedule.loading') }}
      </p>
      <Alert v-if="list.error" tone="error">
        {{ list.error }}{{ list.items.length ? translate('task.label.staleSnapshot') : '' }}
      </Alert>
      <Table v-if="list.items.length" :label="translate('task.schedule.table')">
        <TableHeader>
          <TableRow>
            <TableHead class="min-w-[200px]">{{ translate('task.schedule.definition') }}</TableHead>
            <TableHead class="min-w-[160px]">{{ translate('task.schedule.rule') }}</TableHead>
            <TableHead class="min-w-[160px]">{{ translate('task.schedule.next') }}</TableHead>
            <TableHead class="min-w-[120px]">{{ translate('task.schedule.status') }}</TableHead>
            <TableHead class="min-w-[140px]">{{ translate('task.schedule.actions') }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow
            v-for="item in list.items"
            :key="item.id"
            :data-selected="isEditing(item) || undefined"
          >
            <TableCell>
              <strong
                class="line-clamp-2 break-words text-sm font-semibold text-foreground"
                :title="item.name"
              >
                {{ item.name }}
              </strong>
              <small class="block text-xs text-muted-foreground tabular-nums"
                >{{ translate('task.schedule.revision') }} {{ item.revision }}</small
              >
            </TableCell>
            <TableCell>
              <span class="block text-sm text-foreground">{{ describeRule(item) }}</span>
              <small class="block text-xs text-muted-foreground">{{ item.timezone }}</small>
            </TableCell>
            <TableCell class="whitespace-nowrap text-muted-foreground tabular-nums">
              {{ formatDateTime(item.nextPlannedAt, translate('task.schedule.noFuture')) }}
            </TableCell>
            <TableCell class="whitespace-nowrap">
              <Badge :tone="item.enabled ? 'success' : 'neutral'">
                {{ translate(item.enabled ? 'task.schedule.enabled' : 'task.schedule.disabled') }}
              </Badge>
            </TableCell>
            <TableCell class="whitespace-nowrap">
              <Button
                variant="outline"
                size="sm"
                :disabled="!!switchReason"
                :title="switchReason || undefined"
                :aria-label="`${item.name} ${translate(item.enabled ? 'task.schedule.enabled' : 'task.schedule.disabled')} ${entryLabel}`"
                @click="open(item.id, $event.currentTarget)"
              >
                {{ entryLabel }}
              </Button>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <EmptyState
        v-else-if="!list.busy && !list.error"
        :title="emptyText"
        :visual="!canRead ? 'locked' : list.query ? 'no-match' : 'tray'"
      >
        <template v-if="canRead && list.query" #actions>
          <Button variant="outline" @click="clearSearch">{{
            translate('task.schedule.showAll')
          }}</Button>
        </template>
        <template v-else-if="canRead && canManage && !editing" #actions>
          <Button
            variant="outline"
            :disabled="!!switchReason"
            :title="switchReason || undefined"
            @click="open(null, $event.currentTarget)"
          >
            <Plus class="size-4" aria-hidden="true" />{{ translate('task.schedule.firstCreate') }}
          </Button>
        </template>
      </EmptyState>
      <CursorPager
        id="schedule-page-size"
        :page="list.pageIndex + 1"
        :count="list.items.length"
        :total="list.total"
        :size="list.limit"
        :has-next="!!list.nextCursor"
        :disabled="list.busy || !canRead"
        @size="list.resize"
        @previous="list.previous"
        @next="list.next"
      />
    </Card>
    <ScheduleEditor
      v-if="editing"
      :key="editing.key"
      :schedule-id="editing.scheduleId"
      :recovered="editing.recovered"
      :decks="decks"
      :collapsed="collapsed"
      :refreshing="refreshing"
      @close="closeEditor"
      @refresh="refresh"
      @saved="list.refresh"
      @deleted="deleted"
      @status="status = $event"
      @unavailable="unavailable"
      @settled="settleFocus"
    />
    <Dialog
      v-if="discardTarget"
      class="w-[min(520px,calc(100vw-48px))]"
      labelledby="schedule-discard-heading"
      :trigger="trigger"
      @dismiss="keepDraft"
    >
      <div class="space-y-4">
        <DialogTitle
          as="h2"
          id="schedule-discard-heading"
          tabindex="-1"
          class="text-lg font-semibold text-foreground focus:outline-none"
        >
          {{ translate('task.schedule.discardTitle') }}
        </DialogTitle>
        <p class="text-sm text-muted-foreground">{{ translate('task.schedule.discardHint') }}</p>
        <div class="flex flex-wrap items-center justify-end gap-2 pt-2">
          <Button autofocus @click="keepDraft">{{ translate('task.schedule.continue') }}</Button>
          <Button variant="outline" @click="discardAndSwitch">{{
            translate('task.schedule.discard')
          }}</Button>
        </div>
      </div>
    </Dialog>
  </section>
</template>
<script setup lang="ts">
import { Plus, RefreshCw } from '@lucide/vue'
import { computed, nextTick, onActivated, onMounted, ref, shallowRef, useId, watch } from 'vue'
import type { Schedule } from '@aippt/protocol/types'
import { DialogTitle } from 'reka-ui'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dialog from '@/components/ui/Dialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import SearchField from '@/components/ui/SearchField.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import { useSession } from '../identity/session'
import { holdFocus } from '../shared/focus'
import { formatDateTime } from '../shared/format'
import { useUnloadGuard } from '../shared/unload-guard'
import CursorPager from '../ui/CursorPager.vue'
import PageHeader from '../ui/PageHeader.vue'
import { readScheduleCreation, type ScheduleCreation } from './schedule-create-recovery'
import { describeRule } from './schedule-rule'
import ScheduleEditor from './ScheduleEditor.vue'
import { useScheduleAccess } from './task-access'
import { useScheduleDecks } from './use-schedule-decks'
import type { ScheduleEditorStatus } from './use-schedule-editor'
import { useScheduleList } from './use-schedule-list'
import { useLocale } from './messages'

/**
 * 定时任务：规则列表，以及在抽屉里新建、查看和修改一条规则。
 * 页面被缓存：切到别处再回来，收起的草稿和待核对的请求都还在。
 */
const session = useSession()
const { ownerId, canRead, canManage, canReadDecks } = useScheduleAccess()
const list = useScheduleList(() => canRead.value)
const { translate } = useLocale()
const decks = useScheduleDecks(() => canReadDecks.value)

/** 一次编辑。每次开始都换一个 key，抽屉随之换成新的实例。 */
interface Editing {
  key: number
  /** 要编辑的规则；null 表示新建。 */
  scheduleId: string | null
  /** 从本机接回的、结果未知的创建请求。 */
  recovered?: ScheduleCreation
}
const idle: ScheduleEditorStatus = {
  scheduleId: null,
  dirty: false,
  unknown: false,
  busy: false,
  saving: false,
}
const editing = shallowRef<Editing | null>(null),
  /** 抽屉收起但没有丢弃：里面有未保存的草稿或待核对的结果。 */
  collapsed = ref(false),
  /** 抽屉上报的状态。 */
  status = shallowRef(idle)
/** 等用户确认是否放弃草稿、换去编辑的目标。 */
const discardTarget = shallowRef<Pick<Editing, 'scheduleId'> | null>(null),
  /** 打开抽屉或确认窗口的按钮：关闭后焦点回到它上面。 */
  trigger = shallowRef<HTMLElement | null>(null),
  toolbar = ref<HTMLElement>()
const searchId = useId()
const searchDraft = ref(''),
  refreshing = ref(false),
  /** 编辑被迫结束（规则已不可读）的原因。 */
  error = ref(''),
  /** 本机保存的原创建请求读不出来：弄清它之前不能再建，免得重复安排。 */
  storeBroken = ref(false)
let keys = 0

const entryLabel = computed(() =>
  translate(canManage.value ? 'task.schedule.entry' : 'task.schedule.entryDetails')
)
const emptyText = computed(() => {
  if (!canRead.value) return translate('task.schedule.readDenied')
  return list.query ? translate('task.schedule.noMatch') : translate('task.schedule.empty')
})
/** 现在不能新建、也不能换一条规则编辑的原因；可以时为空。 */
const switchReason = computed(() => {
  if (storeBroken.value) return translate('task.scheduleForm.scheduleRecoveryBroken')
  if (status.value.busy) return translate('task.scheduleForm.busy')
  return status.value.unknown ? translate('task.scheduleForm.verifyLastSave') : ''
})
const isEditing = (row: Schedule) => !!editing.value && row.id === status.value.scheduleId

function start(target: Omit<Editing, 'key'>) {
  editing.value = { key: ++keys, ...target }
  collapsed.value = false
  discardTarget.value = null
  status.value = { ...idle, scheduleId: target.scheduleId, unknown: !!target.recovered }
  error.value = ''
}
function discard() {
  editing.value = null
  collapsed.value = false
  status.value = idle
}
function open(scheduleId: string | null, origin: EventTarget | null) {
  if (!canRead.value || switchReason.value || (scheduleId === null && !canManage.value)) return
  trigger.value = origin instanceof HTMLElement ? origin : null
  if (!editing.value || !status.value.dirty || !canManage.value) start({ scheduleId })
  // 收起的草稿就是这条规则的：直接回到它，不必先放弃再重填。
  else if (scheduleId !== null && scheduleId === status.value.scheduleId) collapsed.value = false
  else discardTarget.value = { scheduleId }
}
/** 抽屉里点了“关闭”或按了 Esc：有草稿或待核对的结果就收起留着，否则整个丢弃。 */
async function closeEditor() {
  if (status.value.dirty || status.value.unknown) {
    collapsed.value = true
    return
  }
  discard()
  await nextTick()
  settleFocus()
}
/** 抽屉关掉之后焦点没有着落（打开它的按钮已经不在或被置灰）时，交给工具栏里眼下的入口。 */
function settleFocus() {
  if (document.activeElement !== document.body) return
  const origin = trigger.value
  const target =
    origin?.isConnected && !origin.matches(':disabled')
      ? origin
      : (toolbar.value?.querySelector<HTMLElement>('[data-resume]') ??
        toolbar.value?.querySelector<HTMLElement>('button:not(:disabled)'))
  target?.focus({ preventScroll: true })
}
function keepDraft() {
  discardTarget.value = null
  collapsed.value = false
}
function discardAndSwitch() {
  const target = discardTarget.value
  discardTarget.value = null
  if (target) start(target)
}
function clearSearch() {
  searchDraft.value = ''
  document.getElementById(searchId)?.focus()
  list.search('')
}

/**
 * 接回本机保存的、结果未知的创建请求：刷新过浏览器，或权限被收回时编辑被整个丢弃，原请求都还在本机。
 * 接回后只能按原请求重试核对，不能换一个幂等键再建一条。
 */
function recover() {
  // 抽屉里已经有待核对的结果，或创建请求正在发出：那一份就是本机保存的，不重复接回。
  if (!canManage.value || !ownerId || status.value.unknown || status.value.saving) return
  let stored: ScheduleCreation | null
  try {
    stored = readScheduleCreation(ownerId)
  } catch {
    storeBroken.value = true
    return
  }
  storeBroken.value = false
  if (stored) start({ scheduleId: null, recovered: stored })
}
/** 重新核对账号权限，并刷新列表和可选文稿。 */
async function refresh() {
  if (refreshing.value) return
  // 按钮在刷新期间置灰：结束后把焦点交还给它。
  const releaseFocus = holdFocus()
  refreshing.value = true
  try {
    // 权限、列表和可选文稿互不依赖，一起读；权限有变化时，各自的监听会清空或重读。
    await Promise.all([session.verify(), list.refresh(), decks.refresh()])
    recover()
  } finally {
    refreshing.value = false
    void releaseFocus()
  }
}
async function deleted() {
  discard()
  await refresh()
  await nextTick()
  settleFocus()
}
/** 正在编辑的规则已不可读（权限被收回，或规则已不存在）：结束编辑，重新核对权限和列表。 */
async function unavailable(message: string) {
  discard()
  await refresh()
  error.value = message
}

watch(
  canRead,
  (allowed) => {
    if (allowed) return
    // 读取权限被收回：正在编辑的规则、草稿和确认窗口都不留。结果未知的创建请求还在本机，权限恢复后接回。
    discard()
    discardTarget.value = null
    error.value = ''
  },
  { flush: 'sync' }
)
watch(
  canManage,
  (allowed) => {
    if (allowed) recover()
  },
  { flush: 'sync' }
)
// 列表重新读取之后，上一次“编辑已结束”的说明不再对应眼前的内容。
watch(
  () => list.busy,
  (busy) => {
    if (busy) error.value = ''
  }
)
useUnloadGuard(() => status.value.dirty || status.value.unknown || status.value.saving)
onMounted(() => {
  recover()
  void refresh()
})
// 每次回到这个页面都重新核对；首次挂载时两个钩子先后触发，刷新自己会合并成一次。
onActivated(() => void refresh())
</script>
