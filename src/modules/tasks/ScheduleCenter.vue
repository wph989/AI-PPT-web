<template>
  <section class="schedule-center" aria-label="定时任务">
    <div class="schedule-toolbar">
      <p class="muted">停用后停止后续触发，已受理任务继续执行。</p>
      <div class="row-actions">
        <ElButton :disabled="busy" @click="refresh">刷新列表</ElButton
        ><ElButton
          v-if="canManage"
          type="primary"
          :disabled="busy || unknown"
          @click="newSchedule()"
          >新建定时任务</ElButton
        >
        <!-- 恢复的未知请求已成为草稿基线，重新核对入口不能只依赖 dirty。 -->
        <ElButton
          v-if="(dirty || unknown) && !editorOpen"
          :disabled="busy"
          @click="editorOpen = true"
          >{{ unknown ? '继续核对结果' : '继续编辑草稿' }}</ElButton
        >
      </div>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p class="notice" role="status">{{ notice }}</p>
    <div class="schedule-layout">
      <SurfaceCard as="section" variant="panel" class="panel" aria-label="定时定义列表">
        <form @submit.prevent="search">
          <label
            >搜索定时任务<input
              v-model="searchDraft"
              :disabled="busy || !canRead"
              maxlength="200"
              type="search"
          /></label>
          <ElButton :disabled="busy" native-type="submit">搜索</ElButton>
          <ElButton
            v-if="searchDraft || searchQuery"
            :disabled="busy"
            native-type="button"
            @click="clearSearch"
          >
            清除搜索
          </ElButton>
        </form>

        <p v-if="!items.length && !busy && !listError" class="muted">
          {{
            !canRead
              ? '当前没有读取定时任务的权限。'
              : searchQuery
                ? '没有匹配的定时任务，请调整搜索。'
                : '暂无定时任务。选择文稿，安排定期生成或内容检查。'
          }}
        </p>
        <p v-if="busy && !items.length" role="status">正在读取定时任务…</p>
        <ResourceTable
          v-if="items.length"
          class="design-table"
          :data="items"
          :row-class-name="uiTableRowClass0"
          ><UiTableColumn0 min-width="200"
            ><template #header>定时定义</template
            ><template #default="{ row: item }">
              <strong class="schedule-name" :title="item.name">{{ item.name }}</strong
              ><small>修订 {{ item.revision }}</small>
            </template></UiTableColumn0
          ><UiTableColumn0 min-width="160"
            ><template #header>规则 / 时区</template
            ><template #default="{ row: item }">
              {{ ruleDescription(item) }}<small>{{ item.timezone }}</small>
            </template></UiTableColumn0
          ><UiTableColumn0 min-width="160"
            ><template #header>下一计划</template
            ><template #default="{ row: item }">{{
              item.nextPlannedAt ? date(item.nextPlannedAt) : '无未来触发'
            }}</template></UiTableColumn0
          ><UiTableColumn0 min-width="160"
            ><template #header>状态</template
            ><template #default="{ row: item }">
              <span class="design-pill">{{ item.enabled ? '已启用' : '已停用' }}</span>
            </template></UiTableColumn0
          ><UiTableColumn0 min-width="240"
            ><template #header>操作</template
            ><template #default="{ row: item }">
              <ElButton
                :disabled="busy || unknown"
                @click="requestSelect(item.id)"
                :aria-label="item.name + ' ' + (item.enabled ? '已启用' : '已停用')"
                native-type="button"
              >
                详情 / 编辑
              </ElButton>
            </template></UiTableColumn0
          ><template #empty><span class="table-empty-placeholder" /></template
        ></ResourceTable>
        <p v-if="listError" class="error" role="alert">{{ listError }}</p>
        <CursorPager
          id="schedule-page-size"
          :page="pageHistory.length + 1"
          :count="items.length"
          :total="total"
          v-model:size="limit"
          :has-next="!!cursor"
          :disabled="busy"
          @size="resetPage"
          @previous="previousPage"
          @next="more"
        />
      </SurfaceCard>
    </div>
    <ElDrawer
      v-model="editorOpen"
      :with-header="false"
      :show-close="false"
      :close-on-click-modal="false"
      :before-close="closeEditor"
      :append-to-body="false"
      size="min(900px, calc(100vw - 80px))"
      aria-labelledby="schedule-edit-title"
      @opened="heading?.focus()"
      ><div class="schedule-editor">
        <header>
          <h2 id="schedule-edit-title" class="sr-only">定时任务编辑</h2>
          <div class="row-actions">
            <ElButton :disabled="busy" @click="refresh">刷新</ElButton>
            <ElButton :disabled="busy" @click="closeEditor">关闭</ElButton>
          </div>
        </header>
        <SurfaceCard
          as="section"
          variant="panel"
          class="panel"
          aria-labelledby="schedule-edit-heading"
        >
          <h2 id="schedule-edit-heading" ref="heading" tabindex="-1">
            {{ canManage ? (selectedId ? '编辑定时任务' : '新建定时任务') : '定时任务详情' }}
          </h2>
          <p v-if="canRead && !canManage" class="design-notice" role="status">
            当前账号可查看定时任务，修改需要定时任务管理权限。
          </p>
          <p v-if="dirty && canManage" class="design-notice" role="status">
            有未保存的修改；切换定义前请保存或放弃草稿。
          </p>
          <p v-if="!session.me?.personalActions.includes('deck.read')" class="muted">
            没有读取文稿的权限，无法选择目标文稿。
          </p>
          <p v-if="unknown" class="error">
            保存结果尚未确认。请{{ selectedId ? '核对当前规则' : '重试原创建请求' }}后继续。
          </p>
          <form @submit.prevent="save">
            <fieldset :disabled="busy || unknown || !canManage">
              <legend class="sr-only">定时规则</legend>
              <label>任务名称<input v-model="draft.name" maxlength="120" required /></label>
              <label
                >目标文稿<select v-model="draft.payload.deckId" required>
                  <option value="" disabled>选择我的文稿</option>
                  <option v-for="deck in decks" :key="deck.id" :value="deck.id">
                    {{ deck.title }}
                  </option>
                </select></label
              >
              <LoadMoreButton
                v-if="deckCursor"
                native-type="button"
                :disabled="busy"
                @click="moreDecks"
              >
                加载更多文稿
              </LoadMoreButton>
              <div class="form-grid">
                <label
                  >任务功能<select v-model="draft.payload.capability">
                    <option value="quality.check">内容检查</option>
                    <option value="ppt.author">AI 创作</option>
                  </select></label
                >
                <label
                  >执行类型<select v-model="draft.kind">
                    <option value="cron">周期执行</option>
                    <option value="once">执行一次</option>
                  </select></label
                >
              </div>
              <div v-if="draft.kind === 'cron'" class="form-grid">
                <label
                  >重复规则<select v-model="repeatRule" @change="applyRepeat">
                    <option value="weekdays">每个工作日</option>
                    <option value="daily">每天</option>
                    <option value="weekly">每周一</option>
                    <option value="custom">高级 Cron 规则</option>
                  </select></label
                >
                <label v-if="repeatRule !== 'custom'"
                  >执行时刻<input v-model="repeatTime" type="time" required @input="applyRepeat"
                /></label>
              </div>
              <label v-if="draft.kind === 'cron' && repeatRule === 'custom'"
                >Cron 规则<input v-model="cron" placeholder="0 9 * * 1-5" required /><small
                  >依次为分钟、小时、日、月、星期；示例为工作日 09:00。</small
                ></label
              >
              <label v-if="draft.kind === 'once'"
                >执行时间（本机时区）<input
                  v-model="localRunAt"
                  type="datetime-local"
                  step="1"
                  required
                /><small>{{ browserTimezone }}；保存时转换为带时区的时间。</small></label
              >
              <label
                >周期规则时区<input
                  v-model="draft.timezone"
                  list="schedule-timezones"
                  placeholder="Asia/Shanghai"
                  required
                /><small
                  >周期规则按此时区计算；夏令时重复时刻执行一次，缺失时刻记录跳过。</small
                ></label
              >
              <datalist id="schedule-timezones">
                <option value="Asia/Shanghai">中国标准时间</option>
                <option value="Asia/Singapore">新加坡时间</option>
                <option value="Asia/Tokyo">日本时间</option>
                <option value="Europe/London">伦敦时间</option>
                <option value="America/New_York">纽约时间</option>
                <option value="UTC">协调世界时</option>
              </datalist>
              <details :open="!!startsAt || !!endsAt">
                <summary>高级规则：生效边界与冲突处理</summary>
                <div class="form-grid">
                  <label
                    >开始边界（可选）<input v-model="startsAt" placeholder="2026-10-10T00:00:00Z"
                  /></label>
                  <label
                    >结束边界（可选）<input v-model="endsAt" placeholder="2026-12-31T23:59:59Z"
                  /></label>
                  <label
                    >漏跑处理<select v-model="draft.misfirePolicy">
                      <option value="skip">跳过已错过的触发</option>
                      <option value="run_once">恢复时补最近一次</option>
                    </select></label
                  >
                  <label
                    >前次未结束时<select v-model="draft.overlapPolicy">
                      <option value="skip">跳过本次</option>
                      <option value="queue_one">保留一个待执行任务</option>
                    </select></label
                  >
                </div>
              </details>
              <label
                >作用范围<select v-model="targetScope">
                  <option value="deck">整份文稿</option>
                  <option value="page">指定页面</option>
                  <option value="object">指定对象</option>
                </select></label
              >
              <label v-if="targetScope !== 'deck' && targetModel"
                >选择页面<select multiple v-model="selectedPageIds">
                  <option v-for="(id, index) in targetModel.slideOrder" :key="id" :value="id">
                    第 {{ index + 1 }} 页
                  </option>
                </select></label
              >
              <label v-if="targetScope === 'object' && targetModel"
                >选择对象<select multiple v-model="selectedObjectIds">
                  <option v-for="item in targetObjects" :key="item.id" :value="item.id">
                    {{ item.label }}
                  </option>
                </select></label
              >
              <p v-if="targetReadError" class="muted" role="status">{{ targetReadError }}</p>
              <details v-if="targetScope !== 'deck'">
                <summary>高级目标身份</summary>
                <label>页面 ID（用逗号分隔）<input v-model="pageIds" required /></label>
                <label v-if="targetScope === 'object'"
                  >对象 ID（用逗号分隔）<input v-model="objectIds" required
                /></label>
              </details>
              <label
                >任务指令<textarea
                  v-model="prompt"
                  rows="3"
                  placeholder="例如：核对数据单位与图表说明"
                />
              </label>
              <label class="checkbox"
                ><input v-model="draft.enabled" type="checkbox" />启用未来触发</label
              >
              <p class="muted">
                停用不取消已经受理的任务。每次触发读取当前资料范围并重新检查权限。
              </p>
            </fieldset>
            <div class="actions">
              <ElButton
                v-if="canManage"
                class="primary"
                :disabled="busy || unknown || (!!selectedId && !etag)"
                native-type="submit"
                type="primary"
              >
                {{ selectedId ? '保存定时规则' : '创建定时任务' }}
              </ElButton>
              <ElButton
                v-if="unknown && !selectedId"
                native-type="button"
                :disabled="busy"
                @click="retryCreate"
              >
                重试原创建请求
              </ElButton>
              <ElButton
                v-if="selectedId"
                native-type="button"
                :disabled="busy"
                @click="readCurrent"
              >
                {{ unknown ? '核对当前规则' : '读取当前规则并保留草稿' }}
              </ElButton>
            </div>
          </form>
          <div v-if="current" class="calculation">
            <p>
              当前规则：{{ current.name }} · {{ current.enabled ? '已启用' : '已停用' }} ·
              {{ ruleDescription(current) }}
            </p>
            <p>
              下次本地时间：{{
                current.calculation.nextLocalTime?.replace('T', ' ') ?? '无未来触发'
              }}（{{ current.timezone }}）
            </p>
          </div>
        </SurfaceCard>
        <SurfaceCard
          as="section"
          variant="panel"
          v-if="selectedId"
          class="panel history"
          aria-labelledby="schedule-history-title"
        >
          <header class="page-heading">
            <h2 id="schedule-history-title">触发记录</h2>
            <ElButton :disabled="busy" @click="readHistory" native-type="button"
              >刷新触发记录</ElButton
            >
          </header>
          <p v-if="!occurrences.length && !historyError" class="muted">尚无触发记录。</p>
          <p v-if="historyError" class="error" role="alert">{{ historyError }}</p>
          <ResourceTable v-if="occurrences.length" class="design-table" :data="occurrences"
            ><UiTableColumn1 min-width="200"
              ><template #header>实例 / 任务</template
              ><template #default="{ row: item }">
                <strong class="record-id">{{ item.id }}</strong
                ><small>任务：{{ item.taskId }}</small>
                <TaskLink
                  v-if="item.taskId"
                  :task-id="item.taskId"
                  :can-read="!!session.me?.personalActions.includes('task.read')"
                  label="查看触发任务"
                /> </template></UiTableColumn1
            ><UiTableColumn1 min-width="160"
              ><template #header>计划触发</template
              ><template #default="{ row: item }">
                {{ item.localPlannedAt }}<small>{{ item.timezone }}</small
                ><small v-if="item.coveredFrom"
                  >覆盖：{{ date(item.coveredFrom) }} — {{ date(item.coveredTo) }}</small
                >
              </template></UiTableColumn1
            ><UiTableColumn1 min-width="160"
              ><template #header>实际投递</template
              ><template #default="{ row: item }">{{
                item.dispatchedAt ? date(item.dispatchedAt) : '尚未投递'
              }}</template></UiTableColumn1
            ><UiTableColumn1 min-width="160"
              ><template #header>开始执行</template
              ><template #default="{ row: item }">{{
                item.startedAt ? date(item.startedAt) : '尚未执行'
              }}</template></UiTableColumn1
            ><UiTableColumn1 min-width="240"
              ><template #header>状态</template
              ><template #default="{ row: item }">
                <span class="design-pill">{{ states[item.status] }}</span
                ><small>{{ decisions[item.decision] }}</small
                ><small v-if="item.mergedIntoId">合并至：{{ item.mergedIntoId }}</small>
              </template></UiTableColumn1
            ><template #empty><span class="table-empty-placeholder" /></template
          ></ResourceTable>
          <LoadMoreButton
            v-if="historyCursor"
            :disabled="busy"
            @click="moreHistory"
            native-type="button"
            >加载更多触发记录</LoadMoreButton
          >
        </SurfaceCard>
      </div></ElDrawer
    >
    <dialog
      v-if="discardTarget !== undefined"
      ref="discardDialog"
      class="schedule-discard resource-dialog"
      aria-labelledby="schedule-discard-heading"
      @cancel.prevent="dismissDiscard"
    >
      <h2 id="schedule-discard-heading" tabindex="-1" ref="discardHeading">
        放弃未保存的定时规则？
      </h2>
      <p>当前草稿尚未保存，切换定义会丢弃这些修改。</p>
      <div class="actions">
        <ElButton @click="dismissDiscard" native-type="button">继续编辑</ElButton
        ><ElButton @click="discardAndSwitch" native-type="button">放弃草稿并切换</ElButton>
      </div>
    </dialog>
  </section>
</template>
<script setup lang="ts">
import SurfaceCard from '../ui/SurfaceCard.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import { ElTableColumn, ElButton, ElDrawer } from 'element-plus'
import CursorPager from '../ui/CursorPager.vue'

import {
  computed,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue'
import type {
  Deck,
  DeckList,
  OccurrenceList,
  Schedule,
  ScheduleInput,
  ScheduleList,
  ScheduleOccurrence,
  DocumentModel,
  WorkspaceSnapshot,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import TaskLink from './TaskLink.vue'
import {
  readScheduleCreation,
  saveScheduleCreation,
  clearScheduleCreation,
} from './schedule-create-recovery'
const session = useSession()
const ownerId = session.me?.user.id
const editorOpen = ref(false)
function closeEditor() {
  if (busy.value) return
  // 未知创建已持久化原请求，收起不会换键；切换规则仍须核对原结果。
  editorOpen.value = false
}
let alive = true,
  accessEpoch = 0,
  mounted = false
const canRead = computed(
  () => session.me?.user.id === ownerId && !!session.me?.personalActions.includes('schedule.read')
)
const valid = (epoch = accessEpoch) => alive && canRead.value && epoch === accessEpoch
const limit = ref(10),
  total = ref<number | null>(null),
  pageCursor = ref<string | null>(null),
  pageHistory = ref<(string | null)[]>([]),
  listError = ref(''),
  historyError = ref('')
function clearDenied() {
  accessEpoch++
  // 明确撤权后同时清除列表、规则草稿和触发历史，旧入口不能继续操作资源。
  items.value = []
  cursor.value = null
  pageCursor.value = null
  pageHistory.value = []
  total.value = null
  decks.value = []
  deckCursor.value = null
  selectedId.value = null
  current.value = null
  etag.value = null
  occurrences.value = []
  historyCursor.value = null
  unknown.value = false
  sent = null
  setDraft(empty())
  discardTarget.value = undefined
}
const denied = (failure: unknown) =>
  failure instanceof ApiError && [401, 403, 404].includes(failure.status)
function resetPage() {
  items.value = []
  cursor.value = null
  total.value = null
  pageCursor.value = null
  pageHistory.value = []
  void run(() => loadItems())
}
async function previousPage() {
  await run(async () => {
    if (pageHistory.value.length) {
      await loadItems(pageHistory.value[pageHistory.value.length - 1] ?? null)
      pageHistory.value.pop()
    }
  })
}
const canManage = computed(
  () => canRead.value && !!session.me?.personalActions.includes('schedule.manage')
)
const items = ref<Schedule[]>([]),
  decks = ref<Deck[]>([]),
  occurrences = ref<ScheduleOccurrence[]>([])
const cursor = ref<string | null>(null),
  deckCursor = ref<string | null>(null),
  historyCursor = ref<string | null>(null)
const busy = ref(false),
  unknown = ref(false),
  error = ref(''),
  notice = ref('')
const searchDraft = ref(''),
  searchQuery = ref('')
const selectedId = ref<string | null>(null),
  etag = ref<string | null>(null),
  current = ref<Schedule | null>(null),
  heading = ref<HTMLElement>()
const empty = (): ScheduleInput => ({
  name: '',
  kind: 'cron',
  timezone: 'Asia/Shanghai',
  enabled: true,
  overlapPolicy: 'skip',
  misfirePolicy: 'skip',
  dstPolicy: 'once_skip_missing',
  payload: {
    capability: 'quality.check',
    deckId: '',
    target: { scope: 'deck' },
    sourcePolicyMode: 'current_at_trigger',
  },
})
const draft = ref(empty()),
  cron = ref('0 9 * * 1-5'),
  runAt = ref(''),
  startsAt = ref(''),
  endsAt = ref(''),
  prompt = ref('')
const targetScope = ref<'deck' | 'page' | 'object'>('deck'),
  pageIds = ref(''),
  objectIds = ref('')
const repeatRule = ref('weekdays'),
  repeatTime = ref('09:00')
const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
const localRunAt = computed({
  get: () => {
    const date = new Date(runAt.value)
    return Number.isNaN(date.getTime())
      ? ''
      : new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19)
  },
  set: (value) => {
    runAt.value = value ? new Date(value).toISOString() : ''
  },
})
function applyRepeat() {
  if (repeatRule.value === 'custom') return
  const [hour, minute] = repeatTime.value.split(':').map(Number)
  cron.value = `${minute} ${hour} * * ${repeatRule.value === 'weekdays' ? '1-5' : repeatRule.value === 'weekly' ? '1' : '*'}`
}
function syncRepeat() {
  const match = /^(\d{1,2}) (\d{1,2}) \* \* (1-5|1|\*)$/.exec(cron.value)
  repeatRule.value = match
    ? match[3] === '1-5'
      ? 'weekdays'
      : match[3] === '1'
        ? 'weekly'
        : 'daily'
    : 'custom'
  if (match) repeatTime.value = `${match[2].padStart(2, '0')}:${match[1].padStart(2, '0')}`
}
const targetModel = shallowRef<DocumentModel>(),
  targetReadError = ref('')
let targetEpoch = 0
const selectedPageIds = computed({
  get: () => ids(pageIds.value),
  set: (value) => {
    pageIds.value = value.join(', ')
  },
})
const selectedObjectIds = computed({
  get: () => ids(objectIds.value),
  set: (value) => {
    objectIds.value = value.join(', ')
  },
})
const targetObjects = computed(
  () =>
    targetModel.value?.pages
      .filter((page) => selectedPageIds.value.includes(page.slideId))
      .flatMap((page) =>
        page.elements.map((element, index) => ({
          id: element.elementId,
          label: `第 ${targetModel.value!.slideOrder.indexOf(page.slideId) + 1} 页 · ${element.kind}对象 ${index + 1}`,
        }))
      ) ?? []
)
watch([() => draft.value.payload.deckId, targetScope], async ([deckId, scope]) => {
  const epoch = ++targetEpoch
  targetModel.value = undefined
  targetReadError.value = ''
  if (
    !deckId ||
    scope === 'deck' ||
    !canRead.value ||
    !session.me?.personalActions.includes('deck.read')
  )
    return
  try {
    const response = await api.request<WorkspaceSnapshot>(`/decks/${deckId}/workspace`, {
      schema: 'WorkspaceSnapshot',
    })
    if (epoch === targetEpoch && valid() && canRead.value)
      targetModel.value = response.data.documentModel
  } catch {
    if (epoch === targetEpoch && valid())
      targetReadError.value = '页面列表暂未读到，可重选文稿后重试，或展开高级目标身份。'
  }
})
let sent: { key: string; body: ScheduleInput } | null = null
const baseline = ref(''),
  dirty = computed(() => !!baseline.value && JSON.stringify(body()) !== baseline.value)
const discardTarget = ref<string | null | undefined>(undefined),
  discardDialog = ref<HTMLDialogElement>(),
  discardHeading = ref<HTMLElement>()
watch(
  canRead,
  (allowed) => {
    if (!allowed) {
      clearDenied()
      busy.value = false
      notice.value = ''
      error.value = ''
    }
  },
  { flush: 'sync' }
)
watch(
  canManage,
  (allowed) => {
    if (allowed) restoreCreation()
  },
  { flush: 'sync' }
)
function restoreCreation() {
  if (!valid() || !canManage.value || !ownerId) return false
  try {
    const saved = readScheduleCreation(ownerId)
    if (!saved) return false
    // 撤权只清内存；恢复权限后必须先接回原请求，不能用新幂等键覆盖未知创建。
    selectedId.value = null
    current.value = null
    etag.value = null
    occurrences.value = []
    historyCursor.value = null
    editorOpen.value = true
    sent = saved
    setDraft(saved.body)
    unknown.value = true
    notice.value = '已恢复原定时创建请求，请重试原创建请求核对。'
  } catch (failure) {
    unknown.value = true
    // 列表刷新会清除普通操作错误；恢复失败也须阻止新建并保留原因。
    notice.value = failure instanceof Error ? failure.message : '原创建请求恢复失败'
  }
  return true
}
function protectExit(event: BeforeUnloadEvent) {
  if (dirty.value || unknown.value || busy.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}
async function requestSelect(id: string) {
  if (dirty.value && canManage.value) await confirmDiscard(id)
  else await select(id)
}
async function confirmDiscard(id: string | null) {
  discardTarget.value = id
  await nextTick()
  discardDialog.value?.showModal()
  discardHeading.value?.focus()
}
async function dismissDiscard() {
  discardDialog.value?.close()
  discardTarget.value = undefined
  await nextTick()
  editorOpen.value = true
  await nextTick()
  heading.value?.focus()
}
async function discardAndSwitch() {
  const target = discardTarget.value
  await dismissDiscard()
  if (target === undefined) return
  baseline.value = JSON.stringify(body())
  if (target === null) await newSchedule()
  else await select(target)
}
const date = (value: string | null) => (value ? new Date(value).toLocaleString('zh-CN') : '—')
function ruleDescription(rule: Schedule) {
  if (rule.kind !== 'cron') return date(rule.runAt ?? null)
  const match = /^(\d{1,2}) (\d{1,2}) \* \* (1-5|1|\*)$/.exec(rule.cron ?? '')
  if (!match) return `自定义：${rule.cron}`
  const repeat = match[3] === '1-5' ? '每个工作日' : match[3] === '1' ? '每周一' : '每天'
  return `${repeat} ${match[2].padStart(2, '0')}:${match[1].padStart(2, '0')}`
}
const states: Record<string, string> = {
  queued: '已排队',
  running: '执行中',
  waiting: '等待处理',
  pausing: '暂停中',
  paused: '已暂停',
  cancelling: '取消中',
  cancelled: '已取消',
  succeeded: '已完成',
  failed: '失败',
  skipped: '已跳过',
}
const decisions: Record<ScheduleOccurrence['decision'], string> = {
  execute: '按时执行',
  overlap_skip: '前次未结束，跳过',
  queued_one: '等待前次结束',
  merged: '合并到待执行任务',
  misfire_skip: '漏跑跳过',
  misfire_run_once: '补最近一次',
  dst_missing: '夏令时缺失时刻',
  boundary_skip: '超过结束边界',
  permission_failed: '当前权限不足',
}
const ids = (value: string) => value.split(/[,，\s]+/).filter(Boolean)
function body(): ScheduleInput {
  return {
    ...draft.value,
    name: draft.value.name.trim(),
    ...(draft.value.kind === 'cron' ? { cron: cron.value.trim() } : { runAt: runAt.value.trim() }),
    ...(startsAt.value ? { startsAt: startsAt.value.trim() } : {}),
    ...(endsAt.value ? { endsAt: endsAt.value.trim() } : {}),
    payload: {
      capability: draft.value.payload.capability,
      deckId: draft.value.payload.deckId,
      sourcePolicyMode: 'current_at_trigger',
      ...(prompt.value ? { prompt: prompt.value } : {}),
      target: {
        scope: targetScope.value,
        ...(targetScope.value !== 'deck' ? { pageIds: ids(pageIds.value) } : {}),
        ...(targetScope.value === 'object' ? { objectIds: ids(objectIds.value) } : {}),
      },
    },
  }
}
function setDraft(item: ScheduleInput) {
  draft.value = {
    name: item.name,
    kind: item.kind,
    timezone: item.timezone,
    enabled: item.enabled,
    overlapPolicy: item.overlapPolicy,
    misfirePolicy: item.misfirePolicy,
    dstPolicy: item.dstPolicy,
    payload: structuredClone(item.payload),
  }
  cron.value = item.cron ?? '0 9 * * 1-5'
  syncRepeat()
  runAt.value = item.runAt ?? ''
  startsAt.value = item.startsAt ?? ''
  endsAt.value = item.endsAt ?? ''
  prompt.value = item.payload.prompt ?? ''
  targetScope.value = item.payload.target.scope
  pageIds.value = item.payload.target.pageIds?.join(', ') ?? ''
  objectIds.value = item.payload.target.objectIds?.join(', ') ?? ''
  baseline.value = JSON.stringify(body())
}
async function run(action: () => Promise<void>) {
  if (busy.value || !valid()) return
  const epoch = accessEpoch
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch (failure) {
    if (!valid(epoch)) return
    if (denied(failure)) clearDenied()
    error.value =
      (failure instanceof Error ? failure.message : '操作失败') +
      (!denied(failure) && current.value ? '；当前规则为上次读取的快照，编辑草稿已保留。' : '')
  } finally {
    busy.value = false
  }
}
async function loadItems(targetCursor: string | null = pageCursor.value) {
  if (!valid()) return
  const epoch = accessEpoch
  listError.value = ''
  const params = new URLSearchParams({ limit: String(limit.value) })
  if (searchQuery.value) params.set('query', searchQuery.value)
  if (targetCursor) params.set('cursor', targetCursor)
  try {
    const page = (
      await api.request<ScheduleList>(`/schedules${params.size ? `?${params}` : ''}`, {
        schema: 'ScheduleList',
      })
    ).data
    if (!valid(epoch)) return
    items.value = page.items
    cursor.value = page.nextCursor
    total.value = page.totalCount
    pageCursor.value = targetCursor
  } catch (failure) {
    if (!valid(epoch)) return
    listError.value = denied(failure)
      ? '当前没有读取定时任务的权限。'
      : items.value.length
        ? '定时任务读取失败，当前为上次成功读取的快照。'
        : '定时任务读取失败，请重试。'
    throw failure
  }
}
async function search() {
  if (busy.value || !valid()) return
  searchQuery.value = searchDraft.value.trim()
  items.value = []
  cursor.value = null
  pageCursor.value = null
  pageHistory.value = []
  total.value = null
  await run(() => loadItems())
}
async function clearSearch() {
  searchDraft.value = ''
  await search()
}
async function loadDecks(append = false) {
  if (!valid() || !session.me?.personalActions.includes('deck.read')) return
  const epoch = accessEpoch
  const page = (
    await api.request<DeckList>(
      `/decks${append && deckCursor.value ? `?cursor=${encodeURIComponent(deckCursor.value)}` : ''}`,
      { schema: 'DeckList' }
    )
  ).data
  if (!valid(epoch) || !session.me?.personalActions.includes('deck.read')) return
  decks.value = append ? [...decks.value, ...page.items] : page.items
  deckCursor.value = page.nextCursor
}
async function refresh() {
  await run(async () => {
    await session.restore()
    if (!valid()) return
    if (!sent) restoreCreation()
    await loadItems()
    await loadDecks()
  })
}
const more = () =>
    run(async () => {
      const previous = pageCursor.value
      if (cursor.value) {
        await loadItems(cursor.value)
        pageHistory.value.push(previous)
      }
    }),
  moreDecks = () => run(() => loadDecks(true))
async function history(append = false) {
  if (!selectedId.value) return
  const epoch = accessEpoch,
    id = selectedId.value
  historyError.value = ''
  try {
    const page = (
      await api.request<OccurrenceList>(
        `/schedules/${selectedId.value}/occurrences${append && historyCursor.value ? `?cursor=${encodeURIComponent(historyCursor.value)}` : ''}`,
        { schema: 'OccurrenceList' }
      )
    ).data
    if (!valid(epoch) || selectedId.value !== id) return
    if (page.items.some((item) => item.scheduleId !== id))
      throw new Error('触发记录与当前定时定义不一致。')
    occurrences.value = append ? [...occurrences.value, ...page.items] : page.items
    historyCursor.value = page.nextCursor
  } catch (failure) {
    if (!valid(epoch) || selectedId.value !== id) return
    historyError.value = '触发记录读取失败，请重试。'
    if (denied(failure)) clearDenied()
    throw failure
  }
}
const readHistory = () => run(() => history()),
  moreHistory = () => run(() => history(true))
async function newSchedule() {
  if (busy.value || unknown.value) return
  if (dirty.value && canManage.value) {
    await confirmDiscard(null)
    return
  }
  editorOpen.value = true
  selectedId.value = null
  current.value = null
  etag.value = null
  sent = null
  setDraft(empty())
  occurrences.value = []
  notice.value = ''
  await nextTick()
  heading.value?.focus()
}
async function select(id: string) {
  if (busy.value || unknown.value) return
  await run(async () => {
    const epoch = accessEpoch
    const result = await api.request<Schedule>(`/schedules/${id}`, { schema: 'Schedule' })
    if (!valid(epoch)) return
    if (result.data.id !== id) throw new Error('定时定义回执身份不一致。')
    editorOpen.value = true
    selectedId.value = id
    current.value = result.data
    etag.value = result.etag
    setDraft(result.data)
    sent = null
    notice.value = ''
    occurrences.value = []
    // 目标文稿可能不在列表首批，保留已选身份，避免保存时误换到其他文稿。
    if (
      session.me?.personalActions.includes('deck.read') &&
      !decks.value.some((item) => item.id === result.data.payload.deckId)
    ) {
      const deck = (
        await api.request<Deck>(`/decks/${result.data.payload.deckId}`, { schema: 'Deck' })
      ).data
      if (!valid(epoch)) return
      decks.value.push(deck)
    }
    await history()
    if (!valid(epoch)) return
    await nextTick()
    heading.value?.focus()
  })
}
async function readCurrent() {
  if (!selectedId.value) return
  await run(async () => {
    const epoch = accessEpoch,
      id = selectedId.value
    const result = await api.request<Schedule>(`/schedules/${selectedId.value}`, {
      schema: 'Schedule',
    })
    if (!valid(epoch) || selectedId.value !== id) return
    if (result.data.id !== id) throw new Error('定时定义回执身份不一致。')
    current.value = result.data
    etag.value = result.etag
    unknown.value = false
    sent = null
    notice.value = '已读取当前规则。草稿已保留，请与下方当前规则比较后保存。'
  })
}
function failed(failure: unknown) {
  if (
    !(failure instanceof ApiError) ||
    failure.status >= 500 ||
    [408, 429].includes(failure.status)
  ) {
    unknown.value = true
    throw new Error('尚未确认保存结果，请先核对或重试原创建请求。')
  }
  if (failure.status === 412 || failure.status === 403) etag.value = null
  if (!selectedId.value) {
    clearScheduleCreation(ownerId!)
    sent = null
  }
  throw failure
}
async function createOriginal() {
  if (!sent || !valid() || !canManage.value) return
  const epoch = accessEpoch,
    replaying = unknown.value
  let result
  try {
    saveScheduleCreation(ownerId!, sent)
    result = await api.request<Schedule>('/schedules', {
      method: 'POST',
      body: sent.body,
      idempotencyKey: sent.key,
      schema: 'Schedule',
    })
  } catch (failure) {
    if (!valid(epoch)) return
    // 原创建曾未知时，再次4xx不能证明上次未受理，继续保留原正文与原键。
    if (replaying) {
      unknown.value = true
      throw failure
    }
    return failed(failure)
  }
  if (!valid(epoch) || !canManage.value) return
  clearScheduleCreation(ownerId!)
  selectedId.value = result.data.id
  current.value = result.data
  etag.value = result.etag
  unknown.value = false
  sent = null
  setDraft(result.data)
  notice.value = '定时任务已创建。'
  await loadItems()
  await history()
}
const retryCreate = () => run(createOriginal)
async function save() {
  if (!canManage.value || unknown.value || busy.value || (selectedId.value && !etag.value)) return
  await run(async () => {
    const epoch = accessEpoch
    if (
      selectedId.value &&
      ((current.value?.startsAt && !startsAt.value) || (current.value?.endsAt && !endsAt.value))
    )
      throw new Error('已有时间边界须填写新的时间；当前规则不支持清空边界。')
    if (!selectedId.value) {
      if (restoreCreation()) return
      sent = { key: crypto.randomUUID(), body: body() }
      await createOriginal()
      return
    }
    sent = { key: '', body: body() }
    let result
    try {
      result = await api.request<Schedule>(`/schedules/${selectedId.value}`, {
        method: 'PATCH',
        body: sent.body,
        etag: etag.value!,
        schema: 'Schedule',
      })
    } catch (failure) {
      if (!valid(epoch)) return
      return failed(failure)
    }
    if (!valid(epoch) || !canManage.value) return
    current.value = result.data
    etag.value = result.etag
    sent = null
    setDraft(result.data)
    notice.value = '定时规则已保存。'
    await loadItems()
  })
}
onMounted(() => {
  setDraft(empty())
  restoreCreation()
  window.addEventListener('beforeunload', protectExit)
  void refresh()
  mounted = true
})
onActivated(() => {
  if (mounted && !busy.value) void refresh()
})
onBeforeUnmount(() => {
  alive = false
  accessEpoch++
  discardDialog.value?.close()
  window.removeEventListener('beforeunload', protectExit)
})
const uiTableRows0 = () => items.value
type UiTableRow0 = ReturnType<typeof uiTableRows0>[number]
const uiTableRows1 = () => occurrences.value
type UiTableRow1 = ReturnType<typeof uiTableRows1>[number]
function uiTableRowClass0({ row: item }: { row: UiTableRow0 }) {
  return selectedId.value === item.id ? 'is-selected' : ''
}
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const UiTableColumn0 = ElTableColumn<UiTableRow0>
const UiTableColumn1 = ElTableColumn<UiTableRow1>
</script>
<style scoped>
.page-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}
.schedule-layout {
  display: grid;
  gap: 24px;
  align-items: start;
}
.schedule-layout > .panel {
  margin: 0;
  min-width: 0;
}
.panel > form:first-child {
  display: flex;
  gap: 12px;
  align-items: end;
  margin-bottom: 16px;
}
.panel > form:first-child > label {
  flex: 0 1 480px;
}
.panel > .primary {
  margin-bottom: 18px;
}
label {
  display: grid;
  gap: 7px;
}
.panel fieldset {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin: 18px 0;
}
.panel fieldset > .form-grid {
  display: contents;
}
.panel fieldset > label:has(textarea),
.panel fieldset > p {
  grid-column: 1/-1;
}
.checkbox {
  display: flex;
  flex-direction: row;
  align-items: center;
}
.panel small {
  font-size: 15px;
  color: #52647d;
}
.panel input,
.panel select {
  height: 44px;
}
.actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 20px;
}
.schedule-name {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.schedule-center table {
  table-layout: fixed;
}
.schedule-center td {
  overflow-wrap: anywhere;
}
.schedule-discard {
  width: min(560px, calc(100vw - 96px));
}
.calculation,
.notice {
  background: #eef4ff;
  padding: 12px 16px;
  border-radius: 8px;
  font-size: 15px;
  margin: 12px 0;
}
.notice:empty {
  display: none;
}
.record-id {
  overflow-wrap: anywhere;
  font-size: 15px;
}
.design-table td:first-child {
  max-width: 230px;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.schedule-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  margin-bottom: 20px;
}
.schedule-toolbar p {
  margin: 0;
}
.schedule-editor > header {
  display: flex;
  justify-content: flex-end;
  padding-top: 20px;
}
.schedule-editor > .panel {
  padding: 20px 0;
  border: 0;
  margin: 0;
}
</style>
