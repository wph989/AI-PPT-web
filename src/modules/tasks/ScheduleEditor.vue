<template>
  <EditorDrawer
    class="schedule-editor"
    labelledby="schedule-editor-title"
    size="min(900px, calc(100vw - 80px))"
    :collapsed="collapsed"
    :aria-busy="editor.busy"
    @dismiss="close"
    @closed="emit('settled')"
  >
    <header>
      <div class="schedule-editor-title">
        <h2 id="schedule-editor-title" tabindex="-1">{{ title }}</h2>
        <!-- 状态放在固定的标题栏里：表单滚到哪里都看得到，出现和消失也不会把正在填写的表单顶来顶去。 -->
        <span v-if="editor.unknown" class="design-pill failed" role="status">保存结果待确认</span>
        <span v-else-if="editor.dirty && canManage" class="design-pill" role="status"
          >有未保存的修改</span
        >
      </div>
      <div class="row-actions">
        <ElButton
          :disabled="refreshing || editor.busy"
          title="重新核对权限，并刷新定时任务列表和可选文稿"
          native-type="button"
          @click="emit('refresh')"
        >
          刷新
        </ElButton>
        <ElButton
          :disabled="!!closeReason"
          :title="closeReason || undefined"
          native-type="button"
          @click="close"
        >
          关闭
        </ElButton>
      </div>
    </header>
    <template v-if="!editor.ready">
      <p v-if="editor.error" class="error" role="alert">{{ editor.error }}</p>
      <p v-if="editor.busy" class="muted">正在读取定时规则…</p>
      <ElButton v-else native-type="button" @click="run(editor.open)">重新读取定时规则</ElButton>
    </template>
    <template v-else>
      <p v-if="!canManage" class="design-notice" role="status">
        当前账号可查看定时任务，修改需要定时任务管理权限。
      </p>
      <form @submit.prevent="run(editor.save)">
        <fieldset class="schedule-fields" :disabled="editor.frozen">
          <legend class="sr-only">定时规则</legend>
          <label>任务名称<input v-model="editor.draft.name" maxlength="120" required /></label>
          <div class="deck-field">
            <label
              >目标文稿<select v-model="editor.draft.deckId" required>
                <option value="" disabled>选择我的文稿</option>
                <option v-if="editor.deckUnlisted" :value="editor.draft.deckId">
                  {{ decks.busy ? '正在读取文稿…' : '当前目标文稿（名称未读到）' }}
                </option>
                <option v-for="deck in decks.options" :key="deck.id" :value="deck.id">
                  {{ deck.title }}
                </option>
              </select></label
            >
            <LoadMoreButton v-if="decks.nextCursor" :disabled="decks.busy" @click="decks.more">
              加载更多文稿
            </LoadMoreButton>
            <p v-if="!canReadDecks" class="muted">没有读取文稿的权限，无法选择目标文稿。</p>
            <div v-else-if="decks.error" class="error" role="alert">
              <p>{{ decks.error }}</p>
              <ElButton :disabled="decks.busy" native-type="button" @click="decks.reload">
                重新读取文稿
              </ElButton>
            </div>
          </div>
          <label
            >任务功能<select v-model="editor.draft.capability">
              <option
                v-for="capability in scheduleCapabilities"
                :key="capability"
                :value="capability"
              >
                {{ taskCapabilityLabel(capability) }}
              </option>
            </select></label
          >
          <label
            >执行类型<select v-model="editor.draft.kind">
              <option value="cron">周期执行</option>
              <option value="once">执行一次</option>
            </select></label
          >
          <template v-if="editor.draft.kind === 'cron'">
            <label
              >重复规则<select v-model="editor.repeat">
                <option v-for="(name, preset) in repeatLabels" :key="preset" :value="preset">
                  {{ name }}
                </option>
                <option value="custom">高级 Cron 规则</option>
              </select></label
            >
            <label v-if="editor.repeat !== 'custom'"
              >执行时刻<input v-model="editor.repeatTime" type="time" required
            /></label>
            <label v-else
              >Cron 规则<input
                v-model="editor.draft.cron"
                placeholder="0 9 * * 1-5"
                required
              /><small>依次为分钟、小时、日、月、星期；示例为工作日 09:00。</small></label
            >
          </template>
          <label v-else
            >执行时间（本机时区）<input
              v-model="editor.localRunAt"
              type="datetime-local"
              step="1"
              required
            /><small>{{ browserTimezone }}；保存时转换为带时区的时间。</small></label
          >
          <label
            >周期规则时区<input
              v-model="editor.draft.timezone"
              list="schedule-timezones"
              placeholder="Asia/Shanghai"
              required
            /><small>周期规则按此时区计算；夏令时重复时刻执行一次，缺失时刻记录跳过。</small></label
          >
          <datalist id="schedule-timezones">
            <option value="Asia/Shanghai">中国标准时间</option>
            <option value="Asia/Singapore">新加坡时间</option>
            <option value="Asia/Tokyo">日本时间</option>
            <option value="Europe/London">伦敦时间</option>
            <option value="America/New_York">纽约时间</option>
            <option value="UTC">协调世界时</option>
          </datalist>
          <details class="wide" :open="editor.advancedOpen">
            <summary>高级规则：生效边界与冲突处理</summary>
            <div class="schedule-fields">
              <label
                >开始边界（可选）<input
                  v-model="editor.localStartsAt"
                  type="datetime-local"
                  step="1"
              /></label>
              <label
                >结束边界（可选）<input v-model="editor.localEndsAt" type="datetime-local" step="1"
              /></label>
              <label
                >漏跑处理<select v-model="editor.draft.misfirePolicy">
                  <option value="skip">跳过已错过的触发</option>
                  <option value="run_once">恢复时补最近一次</option>
                </select></label
              >
              <label
                >前次未结束时<select v-model="editor.draft.overlapPolicy">
                  <option value="skip">跳过本次</option>
                  <option value="queue_one">保留一个待执行任务</option>
                </select></label
              >
            </div>
            <p class="muted">
              边界按本机时区（{{
                browserTimezone
              }}）填写。已经设置的边界只能改成新的时间，不能清空。
            </p>
          </details>
          <label
            >作用范围<select v-model="editor.draft.scope">
              <option value="deck">整份文稿</option>
              <option value="page">指定页面</option>
              <option value="object">指定对象</option>
            </select></label
          >
          <template v-if="editor.draft.scope !== 'deck'">
            <label v-if="editor.target"
              >选择页面<select v-model="editor.pageSelection" multiple>
                <option v-for="page in editor.target.pages" :key="page.id" :value="page.id">
                  {{ page.label }}
                </option></select
              ><small>按住 Ctrl 点选可以选多页。</small></label
            >
            <label v-if="editor.target && editor.draft.scope === 'object'" class="wide"
              >选择对象<select v-model="editor.objectSelection" multiple>
                <option v-for="item in editor.targetObjects" :key="item.id" :value="item.id">
                  {{ item.label }}
                </option></select
              ><small v-if="!editor.targetObjects.length"
                >先选择页面，这里会列出所选页面里的对象。</small
              ></label
            >
            <p v-if="editor.targetBusy" class="muted wide">正在读取页面列表…</p>
            <div v-if="editor.targetError" class="target-error wide" role="status">
              <p class="muted">{{ editor.targetError }}</p>
              <ElButton native-type="button" @click="editor.readTarget">重新读取页面</ElButton>
            </div>
            <details class="wide">
              <summary>高级目标身份</summary>
              <label>页面 ID（用逗号分隔）<input v-model="editor.draft.pageIds" /></label>
              <label v-if="editor.draft.scope === 'object'"
                >对象 ID（用逗号分隔）<input v-model="editor.draft.objectIds"
              /></label>
            </details>
          </template>
          <label class="wide"
            >任务指令<textarea
              v-model="editor.draft.prompt"
              rows="3"
              placeholder="例如：核对数据单位与图表说明"
            ></textarea>
          </label>
          <label class="checkbox wide"
            ><input v-model="editor.draft.enabled" type="checkbox" />启用未来触发</label
          >
          <p class="muted wide">
            停用不取消已经受理的任务。每次触发读取当前资料范围并重新检查权限。
          </p>
        </fieldset>
        <!-- 操作的结果紧挨着操作按钮：点完保存，原因和下一步就在眼前，不必滚回抽屉顶部找。 -->
        <p v-if="editor.error" class="error" role="alert">{{ editor.error }}</p>
        <p v-if="editor.notice" class="design-notice" role="status">{{ editor.notice }}</p>
        <p v-if="editor.unknown" class="error">
          保存结果尚未确认。请{{ editor.scheduleId ? '核对当前规则' : '重试原创建请求' }}后继续。
        </p>
        <div class="editor-actions">
          <ElButton
            v-if="canManage"
            :disabled="!!editor.saveReason"
            :title="editor.saveReason || undefined"
            native-type="submit"
            type="primary"
          >
            {{ editor.scheduleId ? '保存定时规则' : '创建定时任务' }}
          </ElButton>
          <ElButton
            v-if="editor.unknown && !editor.scheduleId"
            :disabled="editor.busy"
            native-type="button"
            @click="run(editor.retryCreate)"
          >
            重试原创建请求
          </ElButton>
          <ElButton
            v-if="editor.scheduleId"
            :disabled="editor.busy"
            native-type="button"
            @click="run(editor.readCurrent)"
          >
            {{ editor.unknown ? '核对当前规则' : '读取当前规则并保留草稿' }}
          </ElButton>
        </div>
      </form>
      <div v-if="editor.current" class="schedule-current">
        <p>
          当前规则：{{ editor.current.name }} · {{ editor.current.enabled ? '已启用' : '已停用' }} ·
          {{ describeRule(editor.current) }}
        </p>
        <p>
          下次本地时间：{{
            editor.current.calculation.nextLocalTime?.replace('T', ' ') ?? '无未来触发'
          }}（{{ editor.current.timezone }}）
        </p>
      </div>
      <ScheduleHistory
        v-if="editor.scheduleId"
        :schedule-id="editor.scheduleId"
        :can-read-tasks="canReadTasks"
      />
    </template>
  </EditorDrawer>
</template>
<script setup lang="ts">
import { computed, watch } from 'vue'
import { ElButton } from 'element-plus'
import { holdFocus } from '../shared/focus'
import EditorDrawer from '../ui/EditorDrawer.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import type { ScheduleCreation } from './schedule-create-recovery'
import { browserTimezone, describeRule, repeatLabels, scheduleCapabilities } from './schedule-rule'
import ScheduleHistory from './ScheduleHistory.vue'
import { useScheduleAccess } from './task-access'
import { taskCapabilityLabel } from './task-labels'
import type { ScheduleDecks } from './use-schedule-decks'
import { useScheduleEditor, type ScheduleEditorStatus } from './use-schedule-editor'

/**
 * 定时规则的编辑抽屉：新建，或查看并修改一条已有规则，下方是它的触发记录。
 * 每次打开都是新的实例（调用方用 key 区分）；收起时实例留着，草稿和待核对的请求原样回来。
 */
const props = defineProps<{
  /** 要编辑的规则；null 表示新建。 */
  scheduleId: string | null
  /** 从本机接回的、结果未知的创建请求。 */
  recovered?: ScheduleCreation
  /** 页面持有的可选文稿和页面清单。 */
  decks: ScheduleDecks
  /** 暂时收起。 */
  collapsed: boolean
  /** 页面正在刷新。 */
  refreshing: boolean
}>()
const emit = defineEmits<{
  /** 用户要关闭抽屉；留着草稿收起还是整个丢弃，由页面按上报的状态决定。 */
  close: []
  /** 重新核对权限，并刷新列表和可选文稿。 */
  refresh: []
  /** 规则已创建或保存。 */
  saved: []
  status: [status: ScheduleEditorStatus]
  /** 规则对当前账号已不可读。 */
  unavailable: [message: string]
  /** 抽屉收起的过渡结束。 */
  settled: []
}>()

const { ownerId, canManage, canReadDecks, canReadTasks } = useScheduleAccess()
const editor = useScheduleEditor({
  scheduleId: props.scheduleId,
  recovered: props.recovered,
  ownerId,
  canManage: () => canManage.value,
  canReadDecks: () => canReadDecks.value,
  decks: props.decks,
  onSaved: () => emit('saved'),
  onUnavailable: (message) => emit('unavailable', message),
})

const title = computed(() => {
  if (!editor.scheduleId) return '新建定时任务'
  return canManage.value ? '编辑定时任务' : '定时任务详情'
})
/** 现在不能关闭的原因：写入途中离开，回来就不知道它有没有发出。 */
const closeReason = computed(() => (editor.saving ? '正在保存，完成后才能关闭' : ''))
function close() {
  if (!closeReason.value) emit('close')
}
/** 操作期间表单和按钮会置灰：结束后把焦点交还给发起它的控件，交不回去时落到抽屉标题。 */
async function run(action: () => Promise<unknown>) {
  const releaseFocus = holdFocus(() => document.getElementById('schedule-editor-title'))
  await action()
  void releaseFocus()
}

watch(
  (): ScheduleEditorStatus => ({
    scheduleId: editor.scheduleId,
    dirty: editor.dirty,
    unknown: editor.unknown,
    busy: editor.busy,
    saving: editor.saving,
  }),
  (status) => emit('status', status)
)
void editor.open()
</script>
<style scoped>
.schedule-editor-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  min-width: 0;
}
.schedule-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.schedule-fields > .wide {
  grid-column: 1 / -1;
}
.schedule-fields small {
  color: var(--ui-muted);
  font-size: 14px;
  line-height: 1.6;
}
.schedule-fields select[multiple] {
  min-height: 132px;
}
.schedule-fields summary {
  padding: 10px 0;
  color: var(--ui-muted);
  cursor: pointer;
}
.schedule-fields details > :is(label, .schedule-fields) {
  margin-top: 12px;
}
.schedule-fields details > p {
  margin: 12px 0 0;
}
.deck-field {
  display: grid;
  gap: 8px;
  align-content: start;
  min-width: 0;
}
.deck-field > p {
  margin: 0;
}
.target-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}
.target-error p {
  margin: 0;
}
.schedule-current {
  padding: 12px 16px;
  margin: 24px 0 0;
  border-radius: 6px;
  background: #edf3fc;
  font-size: 15px;
  line-height: 1.7;
}
.schedule-current p {
  margin: 0;
}
</style>
