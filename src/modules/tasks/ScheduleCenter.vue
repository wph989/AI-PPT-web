<template>
  <section class="schedule-center" aria-label="定时任务">
    <header class="design-heading">
      <p class="muted">停用后停止后续触发，已受理任务继续执行。</p>
      <div ref="toolbar" class="row-actions">
        <ElButton :disabled="refreshing" native-type="button" @click="refresh">刷新列表</ElButton>
        <ElButton
          v-if="canManage"
          :disabled="!!switchReason"
          :title="switchReason || undefined"
          native-type="button"
          type="primary"
          @click="open(null, $event.currentTarget)"
        >
          新建定时任务
        </ElButton>
        <!-- 抽屉收起后草稿和待核对的结果都还在，这里是回去的入口。 -->
        <ElButton
          v-if="editing && collapsed"
          data-resume
          native-type="button"
          @click="collapsed = false"
        >
          {{ status.unknown ? '继续核对结果' : '继续编辑草稿' }}
        </ElButton>
      </div>
    </header>
    <p v-if="storeBroken" class="error" role="alert">
      本机保存的原定时创建请求无法读取，新建和编辑已暂停。请检查浏览器存储后刷新列表。
    </p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <section class="schedule-list" aria-label="定时定义列表" :aria-busy="list.busy">
      <form class="resource-toolbar" @submit.prevent="list.search(searchDraft)">
        <!-- 读取途中不置灰：回车搜索后焦点留在输入框里。 -->
        <label class="search-field"
          >搜索定时任务<input
            v-model="searchDraft"
            :disabled="!canRead"
            maxlength="200"
            type="search"
        /></label>
        <ElButton :disabled="!canRead" native-type="submit">搜索</ElButton>
        <ElButton
          v-if="searchDraft || list.query"
          :disabled="!canRead"
          native-type="button"
          @click="clearSearch"
        >
          清除搜索
        </ElButton>
      </form>
      <p v-if="list.busy && !list.items.length" role="status">正在读取定时任务…</p>
      <p v-if="list.error" class="error" role="alert">
        {{ list.error }}{{ list.items.length ? '；当前为上次成功读取的快照。' : '' }}
      </p>
      <ResourceTable v-if="list.items.length" :data="list.items" :selected="isEditing" hide-empty>
        <ScheduleColumn min-width="200">
          <template #header>定时定义</template>
          <template #default="{ row: item }">
            <strong class="schedule-name" :title="item.name">{{ item.name }}</strong><small
              >修订 {{ item.revision }}</small
            >
          </template>
        </ScheduleColumn>
        <ScheduleColumn min-width="160">
          <template #header>规则 / 时区</template>
          <template #default="{ row: item }">
            {{ describeRule(item) }}<small>{{ item.timezone }}</small>
          </template>
        </ScheduleColumn>
        <ScheduleColumn min-width="160">
          <template #header>下一计划</template>
          <template #default="{ row: item }">{{
            formatDateTime(item.nextPlannedAt, '无未来触发')
          }}</template>
        </ScheduleColumn>
        <ScheduleColumn min-width="160">
          <template #header>状态</template>
          <template #default="{ row: item }">
            <span class="design-pill">{{ item.enabled ? '已启用' : '已停用' }}</span>
          </template>
        </ScheduleColumn>
        <ScheduleColumn min-width="240">
          <template #header>操作</template>
          <template #default="{ row: item }">
            <ElButton
              :disabled="!!switchReason"
              :title="switchReason || undefined"
              :aria-label="`${item.name} ${item.enabled ? '已启用' : '已停用'} ${entryLabel}`"
              native-type="button"
              @click="open(item.id, $event.currentTarget)"
            >
              {{ entryLabel }}
            </ElButton>
          </template>
        </ScheduleColumn>
      </ResourceTable>
      <p v-else-if="!list.busy && !list.error" class="design-empty">{{ emptyText }}</p>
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
      @status="status = $event"
      @unavailable="unavailable"
      @settled="settleFocus"
    />
    <ModalDialog
      v-if="discardTarget"
      class="schedule-discard resource-dialog"
      labelledby="schedule-discard-heading"
      :trigger="trigger"
      @dismiss="keepDraft"
    >
      <h2 id="schedule-discard-heading" tabindex="-1">放弃未保存的定时规则？</h2>
      <p>当前草稿尚未保存，切换定义会丢弃这些修改。</p>
      <div class="page-actions">
        <ElButton autofocus native-type="button" @click="keepDraft">继续编辑</ElButton>
        <ElButton native-type="button" @click="discardAndSwitch">放弃草稿并切换</ElButton>
      </div>
    </ModalDialog>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onActivated, onMounted, ref, shallowRef, watch } from 'vue'
import { ElButton, ElTableColumn } from 'element-plus'
import type { Schedule } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { holdFocus } from '../shared/focus'
import { formatDateTime } from '../shared/format'
import { useUnloadGuard } from '../shared/unload-guard'
import CursorPager from '../ui/CursorPager.vue'
import ModalDialog from '../ui/ModalDialog.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import { readScheduleCreation, type ScheduleCreation } from './schedule-create-recovery'
import { describeRule } from './schedule-rule'
import ScheduleEditor from './ScheduleEditor.vue'
import { useScheduleAccess } from './task-access'
import { useScheduleDecks } from './use-schedule-decks'
import type { ScheduleEditorStatus } from './use-schedule-editor'
import { useScheduleList } from './use-schedule-list'

/**
 * 定时任务：规则列表，以及在抽屉里新建、查看和修改一条规则。
 * 页面被缓存：切到别处再回来，收起的草稿和待核对的请求都还在。
 */
const session = useSession()
const { ownerId, canRead, canManage, canReadDecks } = useScheduleAccess()
const list = useScheduleList(() => canRead.value)
const decks = useScheduleDecks(() => canReadDecks.value)
// 列组件不随表格推导行类型，显式绑定协议类型才能保留单元格的严格检查。
const ScheduleColumn = ElTableColumn<Schedule>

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
const searchDraft = ref(''),
  refreshing = ref(false),
  /** 编辑被迫结束（规则已不可读）的原因。 */
  error = ref(''),
  /** 本机保存的原创建请求读不出来：弄清它之前不能再建，免得重复安排。 */
  storeBroken = ref(false)
let keys = 0

const entryLabel = computed(() => (canManage.value ? '详情 / 编辑' : '详情'))
const emptyText = computed(() => {
  if (!canRead.value) return '当前没有读取定时任务的权限。'
  return list.query
    ? '没有匹配的定时任务，请调整搜索。'
    : '暂无定时任务。选择文稿，安排定期生成或内容检查。'
})
/** 现在不能新建、也不能换一条规则编辑的原因；可以时为空。 */
const switchReason = computed(() => {
  if (storeBroken.value) return '本机保存的原创建请求无法读取，请检查浏览器存储后刷新列表'
  if (status.value.busy) return '正在处理，请稍候'
  return status.value.unknown ? '上次保存的结果待确认，请先核对' : ''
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
<style scoped>
.schedule-center,
.schedule-list {
  min-width: 0;
}
.schedule-name {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.schedule-discard {
  width: min(560px, calc(100vw - 96px));
  padding: 24px 28px 28px;
}
.schedule-discard h2 {
  margin: 0 0 12px;
  font-size: 21px;
}
.schedule-discard .page-actions {
  margin-top: 20px;
}
</style>
