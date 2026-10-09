<template>
  <section class="schedule-center" aria-labelledby="schedule-title">
    <header class="page-heading">
      <div>
        <p class="eyebrow">后台工作 · 按时执行</p>
        <h1 id="schedule-title">定时任务</h1>
      </div>
      <button :disabled="busy" @click="refresh">刷新</button>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p class="notice" role="status">{{ notice }}</p>
    <div class="schedule-layout">
      <section class="panel" aria-label="定时定义列表">
        <form @submit.prevent="search">
          <label>搜索定时任务<input v-model="searchDraft" maxlength="200" type="search" /></label>
          <button :disabled="busy" type="submit">搜索</button>
        </form>
        <button v-if="canManage" class="primary" :disabled="busy || unknown" @click="newSchedule">
          新建定时任务
        </button>
        <p v-if="!items.length && !busy" class="muted">
          暂无定时任务。选择文稿，安排定期生成或内容检查。
        </p>
        <button
          v-for="item in items"
          :key="item.id"
          class="schedule-row"
          :aria-pressed="selectedId === item.id"
          :disabled="busy || unknown"
          @click="select(item.id)"
        >
          <strong>{{ item.name }}</strong
          ><span
            >{{ item.enabled ? '已启用' : '已停用' }} ·
            {{ item.kind === 'cron' ? '周期执行' : '执行一次' }}</span
          >
          <small>{{
            item.nextPlannedAt
              ? `下次：${date(item.nextPlannedAt)}`
              : item.calculation.nextLocalTime
                ? `待记录：${item.calculation.nextLocalTime}（本地时刻）`
                : '无未来触发'
          }}</small>
        </button>
        <button v-if="cursor" :disabled="busy" @click="more">加载更多定时任务</button>
      </section>
      <section class="panel" aria-labelledby="schedule-edit-title">
        <h2 id="schedule-edit-title" ref="heading" tabindex="-1">
          {{ selectedId ? '编辑定时任务' : '新建定时任务' }}
        </h2>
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
            <button v-if="deckCursor" type="button" :disabled="busy" @click="moreDecks">
              加载更多文稿
            </button>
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
            <label v-if="draft.kind === 'cron'"
              >Cron 规则<input v-model="cron" placeholder="0 9 * * 1-5" required /><small
                >依次为分钟、小时、日、月、星期；示例为工作日 09:00。</small
              ></label
            >
            <label v-else
              >执行时间（含时区）<input
                v-model="runAt"
                placeholder="2026-10-10T09:00:00+08:00"
                required
              /><small>精确到整秒，填写 Z 或时区偏移。</small></label
            >
            <label
              >时区<input v-model="draft.timezone" placeholder="Asia/Shanghai" required /><small
                >周期规则按此时区计算；夏令时重复时刻执行一次，缺失时刻记录跳过。</small
              ></label
            >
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
            <label
              >作用范围<select v-model="targetScope">
                <option value="deck">整份文稿</option>
                <option value="page">指定页面</option>
                <option value="object">指定对象</option>
              </select></label
            >
            <label v-if="targetScope !== 'deck'"
              >页面 ID（用逗号分隔）<input v-model="pageIds" required
            /></label>
            <label v-if="targetScope === 'object'"
              >对象 ID（用逗号分隔）<input v-model="objectIds" required
            /></label>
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
            <p class="muted">停用不取消已经受理的任务。每次触发读取当前资料范围并重新检查权限。</p>
          </fieldset>
          <div class="actions">
            <button
              v-if="canManage"
              class="primary"
              :disabled="busy || unknown || (!!selectedId && !etag)"
            >
              {{ selectedId ? '保存定时规则' : '创建定时任务' }}
            </button>
            <button
              v-if="unknown && !selectedId"
              type="button"
              :disabled="busy"
              @click="retryCreate"
            >
              重试原创建请求
            </button>
            <button v-if="selectedId" type="button" :disabled="busy" @click="readCurrent">
              {{ unknown ? '核对当前规则' : '读取当前规则并保留草稿' }}
            </button>
          </div>
        </form>
        <div v-if="current" class="calculation">
          <p>
            当前规则：{{ current.name }} · {{ current.enabled ? '已启用' : '已停用' }} ·
            {{ current.kind === 'cron' ? current.cron : current.runAt }}
          </p>
          <p>
            下次本地时间：{{ current.calculation.nextLocalTime ?? '无未来触发' }}（{{
              current.timezone
            }}）
          </p>
        </div>
      </section>
      <section v-if="selectedId" class="panel history" aria-labelledby="schedule-history-title">
        <header class="page-heading">
          <h2 id="schedule-history-title">触发记录</h2>
          <button :disabled="busy" @click="readHistory">刷新触发记录</button>
        </header>
        <p v-if="!occurrences.length" class="muted">尚无触发记录。</p>
        <ol class="occurrences">
          <li v-for="item in occurrences" :key="item.id">
            <strong>{{ item.localPlannedAt }} · {{ item.timezone }}</strong
            ><span>{{ states[item.status] }} · {{ decisions[item.decision] }}</span
            ><small>任务：{{ item.taskId }}</small
            ><small v-if="item.mergedIntoId">合并至：{{ item.mergedIntoId }}</small
            ><small v-if="item.coveredFrom"
              >覆盖：{{ date(item.coveredFrom) }} — {{ date(item.coveredTo) }}</small
            >
          </li>
        </ol>
        <button v-if="historyCursor" :disabled="busy" @click="moreHistory">加载更多触发记录</button>
      </section>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import type {
  Deck,
  DeckList,
  OccurrenceList,
  Schedule,
  ScheduleInput,
  ScheduleList,
  ScheduleOccurrence,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
const session = useSession()
const canManage = computed(() => session.me?.personalActions.includes('schedule.manage'))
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
let sent: { key: string; body: ScheduleInput } | null = null
const date = (value: string | null) => (value ? new Date(value).toLocaleString('zh-CN') : '—')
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
  runAt.value = item.runAt ?? ''
  startsAt.value = item.startsAt ?? ''
  endsAt.value = item.endsAt ?? ''
  prompt.value = item.payload.prompt ?? ''
  targetScope.value = item.payload.target.scope
  pageIds.value = item.payload.target.pageIds?.join(', ') ?? ''
  objectIds.value = item.payload.target.objectIds?.join(', ') ?? ''
}
async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '操作失败'
  } finally {
    busy.value = false
  }
}
async function loadItems(append = false) {
  const params = new URLSearchParams()
  if (searchQuery.value) params.set('query', searchQuery.value)
  if (append && cursor.value) params.set('cursor', cursor.value)
  const page = (
    await api.request<ScheduleList>(`/schedules${params.size ? `?${params}` : ''}`, {
      schema: 'ScheduleList',
    })
  ).data
  items.value = append ? [...items.value, ...page.items] : page.items
  cursor.value = page.nextCursor
}
async function search() {
  searchQuery.value = searchDraft.value.trim()
  await run(() => loadItems())
}
async function loadDecks(append = false) {
  const page = (
    await api.request<DeckList>(
      `/decks${append && deckCursor.value ? `?cursor=${encodeURIComponent(deckCursor.value)}` : ''}`,
      { schema: 'DeckList' }
    )
  ).data
  decks.value = append ? [...decks.value, ...page.items] : page.items
  deckCursor.value = page.nextCursor
}
async function refresh() {
  await run(async () => {
    await session.restore()
    await loadItems()
    await loadDecks()
  })
}
const more = () => run(() => loadItems(true)),
  moreDecks = () => run(() => loadDecks(true))
async function history(append = false) {
  if (!selectedId.value) return
  const page = (
    await api.request<OccurrenceList>(
      `/schedules/${selectedId.value}/occurrences${append && historyCursor.value ? `?cursor=${encodeURIComponent(historyCursor.value)}` : ''}`,
      { schema: 'OccurrenceList' }
    )
  ).data
  occurrences.value = append ? [...occurrences.value, ...page.items] : page.items
  historyCursor.value = page.nextCursor
}
const readHistory = () => run(() => history()),
  moreHistory = () => run(() => history(true))
async function newSchedule() {
  if (busy.value || unknown.value) return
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
    const result = await api.request<Schedule>(`/schedules/${id}`, { schema: 'Schedule' })
    selectedId.value = id
    current.value = result.data
    etag.value = result.etag
    setDraft(result.data)
    sent = null
    notice.value = ''
    occurrences.value = []
    // 目标文稿可能不在列表首批，保留已选身份，避免保存时误换到其他文稿。
    if (!decks.value.some((item) => item.id === result.data.payload.deckId)) {
      decks.value.push(
        (await api.request<Deck>(`/decks/${result.data.payload.deckId}`, { schema: 'Deck' })).data
      )
    }
    await history()
    await nextTick()
    heading.value?.focus()
  })
}
async function readCurrent() {
  if (!selectedId.value) return
  await run(async () => {
    const result = await api.request<Schedule>(`/schedules/${selectedId.value}`, {
      schema: 'Schedule',
    })
    current.value = result.data
    etag.value = result.etag
    unknown.value = false
    sent = null
    notice.value = '已读取当前规则。草稿已保留，请与下方当前规则比较后保存。'
  })
}
function failed(failure: unknown) {
  if (!(failure instanceof ApiError) || failure.status >= 500 || failure.status === 408) {
    unknown.value = true
    throw new Error('尚未确认保存结果，请先核对或重试原创建请求。')
  }
  if (failure.status === 412 || failure.status === 403) etag.value = null
  if (!selectedId.value) sent = null
  throw failure
}
async function createOriginal() {
  if (!sent) return
  let result
  try {
    result = await api.request<Schedule>('/schedules', {
      method: 'POST',
      body: sent.body,
      idempotencyKey: sent.key,
      schema: 'Schedule',
    })
  } catch (failure) {
    return failed(failure)
  }
  selectedId.value = result.data.id
  current.value = result.data
  etag.value = result.etag
  unknown.value = false
  sent = null
  notice.value = '定时任务已创建。'
  await loadItems()
  await history()
}
const retryCreate = () => run(createOriginal)
async function save() {
  if (!canManage.value || unknown.value || busy.value || (selectedId.value && !etag.value)) return
  await run(async () => {
    if (
      selectedId.value &&
      ((current.value?.startsAt && !startsAt.value) || (current.value?.endsAt && !endsAt.value))
    )
      throw new Error('已有时间边界须填写新的时间；当前规则不支持清空边界。')
    if (!selectedId.value) {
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
      return failed(failure)
    }
    current.value = result.data
    etag.value = result.etag
    sent = null
    notice.value = '定时规则已保存。'
    await loadItems()
  })
}
onMounted(refresh)
</script>
<style scoped>
.schedule-center {
  max-width: 1320px;
  margin: auto;
  padding: 24px 32px 40px;
  color: #172949;
}
.page-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}
h1 {
  font-size: 28px;
  margin: 4px 0;
}
h2 {
  font-size: 18px;
  margin: 0 0 18px;
}
.eyebrow,
.muted,
small {
  color: #586881;
  font-size: 13px;
  line-height: 1.7;
}
.eyebrow {
  margin: 0;
}
.schedule-layout {
  display: grid;
  grid-template-columns: minmax(240px, 1fr) minmax(0, 2fr);
  gap: 20px;
}
.panel {
  background: #fff;
  border: 1px solid #e2e7f0;
  border-radius: 10px;
  padding: 24px;
  min-width: 0;
}
.history {
  grid-column: 1/-1;
}
button {
  border: 1px solid #ccd5e3;
  background: #fff;
  border-radius: 6px;
  color: #172949;
  padding: 10px 14px;
  cursor: pointer;
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
.primary {
  background: #3157d5;
  color: #fff;
  border-color: #3157d5;
}
.schedule-row {
  display: block;
  width: 100%;
  text-align: left;
  margin-top: 12px;
  padding: 16px;
}
.schedule-row[aria-pressed='true'] {
  background: #eef2ff;
  border-color: #3157d5;
}
.schedule-row span,
.schedule-row small {
  display: block;
  margin-top: 6px;
}
.schedule-row strong {
  overflow-wrap: anywhere;
}
label {
  display: block;
  font-size: 13px;
  margin-bottom: 16px;
}
input,
select,
textarea {
  display: block;
  width: 100%;
  border: 1px solid #ccd5e3;
  background: #fff;
  color: #172949;
  border-radius: 5px;
  padding: 10px;
  margin-top: 6px;
  min-width: 0;
}
textarea {
  resize: vertical;
}
small {
  display: block;
  margin-top: 5px;
}
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 16px;
}
fieldset {
  padding: 0;
  border: 0;
  min-width: 0;
}
.checkbox {
  display: flex;
  align-items: center;
  gap: 10px;
}
.checkbox input {
  width: auto;
  margin: 0;
}
.actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.error,
.notice {
  line-height: 1.7;
  font-size: 13px;
}
.error {
  color: #9b2c26;
  background: #fff1ef;
  padding: 12px;
  border-radius: 6px;
}
.notice {
  color: #244e8c;
  min-height: 20px;
}
.calculation {
  background: #f6f8fc;
  padding: 12px 16px;
  margin-top: 20px;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.occurrences {
  list-style: none;
  padding: 0;
  margin: 0;
}
.occurrences li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
  padding: 16px 0;
  border-top: 1px solid #e2e7f0;
  font-size: 13px;
}
.occurrences small {
  width: 100%;
  overflow-wrap: anywhere;
}
button:focus-visible,
input:focus-visible,
select:focus-visible,
textarea:focus-visible,
h2:focus-visible {
  outline: 3px solid #8da4f0;
  outline-offset: 3px;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
@media (max-width: 700px) {
  .schedule-center {
    padding: 20px 14px;
  }
  .schedule-layout,
  .form-grid {
    grid-template-columns: 1fr;
  }
  .panel {
    padding: 18px;
  }
  .history {
    grid-column: auto;
  }
  .page-heading {
    align-items: flex-start;
  }
}
</style>
