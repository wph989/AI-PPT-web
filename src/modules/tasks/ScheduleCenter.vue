<template>
  <section class="min-w-0 space-y-4" :aria-label="translate('task.schedule.title')">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2.5">
        <h2 class="m-0 text-[15px] font-semibold tracking-[-0.015em] text-foreground">
          {{ translate('task.schedule.title') }}
        </h2>
        <span
          v-if="canRead && list.total !== null && list.total !== undefined"
          class="rounded-md border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums"
        >
          {{ list.total }}
        </span>
      </div>
      <div ref="toolbar" class="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" :disabled="refreshing" @click="refresh">
          <RefreshCw class="size-3.5" aria-hidden="true" />
          {{ translate('task.schedule.refresh') }}
        </Button>
        <Button
          v-if="canManage"
          size="sm"
          :disabled="!!switchReason"
          :title="switchReason || undefined"
          @click="open(null, $event.currentTarget)"
        >
          <Plus class="size-3.5" aria-hidden="true" />{{ translate('task.schedule.create') }}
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
    </header>

    <Alert v-if="storeBroken" tone="error">
      {{ translate('task.scheduleForm.scheduleStoreBroken') }}
    </Alert>
    <Alert v-if="error" tone="error">{{ error }}</Alert>

    <section
      class="min-w-0 space-y-3.5"
      :aria-label="translate('task.scheduleForm.scheduleList')"
      :aria-busy="list.busy"
    >
      <form
        role="search"
        class="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2.5"
        @submit.prevent="list.search(searchDraft)"
      >
        <!-- 读取途中不置灰：回车搜索后焦点留在输入框里。 -->
        <SearchField
          :id="searchId"
          v-model="searchDraft"
          class="min-w-[240px] flex-1"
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
          size="sm"
          :disabled="!canRead"
          @click="clearSearch"
        >
          {{ translate('task.schedule.clear') }}
        </Button>
      </form>

      <p v-if="list.busy && !list.items.length" class="text-xs text-muted-foreground" role="status">
        {{ translate('task.schedule.loading') }}
      </p>
      <Alert v-if="list.error" tone="error">
        {{ list.error }}{{ list.items.length ? translate('task.label.staleSnapshot') : '' }}
      </Alert>

      <div v-if="list.items.length" class="data-table-frame">
        <Table class="data-table rounded-none border-0" :label="translate('task.schedule.table')">
          <TableHeader>
            <TableRow>
              <TableHead class="min-w-[220px]">{{
                translate('task.schedule.definition')
              }}</TableHead>
              <TableHead class="min-w-[200px]">{{ translate('task.schedule.rule') }}</TableHead>
              <TableHead class="w-44">{{ translate('task.schedule.next') }}</TableHead>
              <TableHead class="w-28">{{ translate('task.schedule.status') }}</TableHead>
              <TableHead class="w-px whitespace-nowrap text-right">{{
                translate('task.schedule.actions')
              }}</TableHead>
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
                  class="block max-w-[320px] truncate text-[13px] font-semibold text-foreground"
                  :title="item.name"
                >
                  {{ item.name }}
                </strong>
              </TableCell>
              <TableCell>
                <div class="flex flex-wrap items-center gap-1.5 text-[13px]">
                  <span class="text-foreground">{{ describeRule(item) }}</span>
                  <span
                    class="rounded bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
                  >
                    {{ item.timezone }}
                  </span>
                </div>
              </TableCell>
              <TableCell class="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                {{ formatDateTime(item.nextPlannedAt, translate('task.schedule.noFuture')) }}
              </TableCell>
              <TableCell class="whitespace-nowrap">
                <Badge :tone="item.enabled ? 'success' : 'neutral'">
                  {{ translate(item.enabled ? 'task.schedule.enabled' : 'task.schedule.disabled') }}
                </Badge>
              </TableCell>
              <TableCell class="whitespace-nowrap text-right">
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
      </div>

      <EmptyState
        v-else-if="!list.busy && !list.error"
        :title="emptyText"
        :visual="!canRead ? 'locked' : list.query ? 'no-match' : 'tray'"
      >
        <template v-if="canRead && list.query" #actions>
          <Button variant="outline" size="sm" @click="clearSearch">{{
            translate('task.schedule.showAll')
          }}</Button>
        </template>
        <template v-else-if="canRead && canManage && !editing" #actions>
          <Button
            variant="outline"
            size="sm"
            :disabled="!!switchReason"
            :title="switchReason || undefined"
            @click="open(null, $event.currentTarget)"
          >
            <Plus class="size-3.5" aria-hidden="true" />{{ translate('task.schedule.firstCreate') }}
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
        @first="list.first"
        @previous="list.previous"
        @next="list.next"
      />
    </section>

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

interface Editing {
  key: number
  scheduleId: string | null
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
  collapsed = ref(false),
  status = shallowRef(idle)
const discardTarget = shallowRef<Pick<Editing, 'scheduleId'> | null>(null),
  trigger = shallowRef<HTMLElement | null>(null),
  toolbar = ref<HTMLElement>()
const searchId = useId()
const searchDraft = ref(''),
  refreshing = ref(false),
  error = ref(''),
  storeBroken = ref(false)
let keys = 0

const entryLabel = computed(() =>
  translate(canManage.value ? 'task.schedule.entry' : 'task.schedule.entryDetails')
)
const emptyText = computed(() => {
  if (!canRead.value) return translate('task.schedule.readDenied')
  return list.query ? translate('task.schedule.noMatch') : translate('task.schedule.empty')
})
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
  else if (scheduleId !== null && scheduleId === status.value.scheduleId) collapsed.value = false
  else discardTarget.value = { scheduleId }
}
async function closeEditor() {
  if (status.value.dirty || status.value.unknown) {
    collapsed.value = true
    return
  }
  discard()
  await nextTick()
  settleFocus()
}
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

function recover() {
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
async function refresh() {
  if (refreshing.value) return
  const releaseFocus = holdFocus()
  refreshing.value = true
  try {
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
async function unavailable(message: string) {
  discard()
  await refresh()
  error.value = message
}

watch(
  canRead,
  (allowed) => {
    if (allowed) return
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
onActivated(() => void refresh())
</script>
