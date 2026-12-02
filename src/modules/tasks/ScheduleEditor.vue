<template>
  <Sheet
    class="max-w-[min(900px,calc(100vw-80px))]"
    labelledby="schedule-editor-title"
    :collapsed="collapsed"
    :aria-busy="editor.busy"
    @dismiss="close"
    @closed="emit('settled')"
  >
    <div class="space-y-5">
      <header class="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div class="flex flex-wrap items-center gap-2.5 min-w-0">
          <h2
            id="schedule-editor-title"
            tabindex="-1"
            class="text-lg font-semibold text-foreground focus:outline-none"
          >
            {{ title }}
          </h2>
          <!-- 状态放在固定的标题栏里：表单滚到哪里都看得到，出现和消失也不会把正在填写的表单顶来顶去。 -->
          <Badge v-if="editor.unknown" tone="danger" role="status">保存结果待确认</Badge>
          <Badge v-else-if="editor.dirty && canManage" tone="brand" role="status">
            有未保存的修改
          </Badge>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            :disabled="refreshing || editor.busy"
            title="重新核对权限，并刷新定时任务列表和可选文稿"
            @click="emit('refresh')"
          >
            刷新
          </Button>
          <Button
            variant="outline"
            size="sm"
            :disabled="!!closeReason"
            :title="closeReason || undefined"
            @click="close"
          >
            关闭
          </Button>
        </div>
      </header>
      <template v-if="!editor.ready">
        <Alert v-if="editor.error" tone="error">{{ editor.error }}</Alert>
        <p v-if="editor.busy" class="text-sm text-muted-foreground">正在读取定时规则…</p>
        <Button v-else variant="outline" size="sm" @click="run(editor.open)">
          重新读取定时规则
        </Button>
      </template>
      <template v-else>
        <Alert v-if="!canManage" tone="info" role="status">
          当前账号可查看定时任务，修改需要定时任务管理权限。
        </Alert>
        <form class="space-y-4" @submit.prevent="submitSchedule">
          <fieldset class="grid grid-cols-1 gap-4 sm:grid-cols-2" :disabled="editor.frozen">
            <legend class="sr-only">定时规则</legend>
            <div class="min-w-0 space-y-1.5">
              <label :for="ids.name" class="block text-xs font-medium text-muted-foreground">
                任务名称
              </label>
              <Input
                :id="ids.name"
                v-model="editor.draft.name"
                :disabled="editor.frozen"
                maxlength="120"
                required
              />
            </div>
            <div class="min-w-0 space-y-2">
              <div class="space-y-1.5">
                <label :for="ids.deck" class="block text-xs font-medium text-muted-foreground">
                  目标文稿
                </label>
                <Select
                  :id="ids.deck"
                  v-model="editor.draft.deckId"
                  :disabled="editor.frozen"
                  :options="deckOptions"
                  placeholder="选择我的文稿"
                  class="w-full"
                />
              </div>
              <LoadMoreButton v-if="decks.nextCursor" :disabled="decks.busy" @click="decks.more">
                加载更多文稿
              </LoadMoreButton>
              <p v-if="!canReadDecks" class="text-xs text-muted-foreground">
                没有读取文稿的权限，无法选择目标文稿。
              </p>
              <Alert v-else-if="decks.error" tone="error">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span>{{ decks.error }}</span>
                  <Button variant="outline" size="sm" :disabled="decks.busy" @click="decks.reload">
                    重新读取文稿
                  </Button>
                </div>
              </Alert>
            </div>
            <div class="min-w-0 space-y-1.5">
              <label :for="ids.capability" class="block text-xs font-medium text-muted-foreground">
                任务功能
              </label>
              <Select
                :id="ids.capability"
                v-model="editor.draft.capability"
                :disabled="editor.frozen"
                :options="capabilityOptions"
                class="w-full"
              />
            </div>
            <div class="min-w-0 space-y-1.5">
              <label :for="ids.kind" class="block text-xs font-medium text-muted-foreground">
                执行类型
              </label>
              <Select
                :id="ids.kind"
                v-model="editor.draft.kind"
                :disabled="editor.frozen"
                :options="kindOptions"
                class="w-full"
              />
            </div>
            <template v-if="editor.draft.kind === 'cron'">
              <div class="min-w-0 space-y-1.5">
                <label :for="ids.repeat" class="block text-xs font-medium text-muted-foreground">
                  重复规则
                </label>
                <Select
                  :id="ids.repeat"
                  v-model="editor.repeat"
                  :disabled="editor.frozen"
                  :options="repeatOptions"
                  class="w-full"
                />
              </div>
              <div v-if="editor.repeat !== 'custom'" class="min-w-0 space-y-1.5">
                <label
                  :for="ids.repeatTime"
                  class="block text-xs font-medium text-muted-foreground"
                >
                  执行时刻
                </label>
                <Input
                  :id="ids.repeatTime"
                  v-model="editor.repeatTime"
                  :disabled="editor.frozen"
                  type="time"
                  required
                />
              </div>
              <div v-else class="min-w-0 space-y-1.5">
                <label :for="ids.cron" class="block text-xs font-medium text-muted-foreground">
                  Cron 规则
                </label>
                <Input
                  :id="ids.cron"
                  v-model="editor.draft.cron"
                  :disabled="editor.frozen"
                  placeholder="0 9 * * 1-5"
                  required
                />
                <small class="block text-xs leading-relaxed text-muted-foreground">
                  依次为分钟、小时、日、月、星期；示例为工作日 09:00。
                </small>
              </div>
            </template>
            <div v-else class="min-w-0 space-y-1.5">
              <label :for="ids.runAt" class="block text-xs font-medium text-muted-foreground">
                执行时间（本机时区）
              </label>
              <Input
                :id="ids.runAt"
                v-model="editor.localRunAt"
                :disabled="editor.frozen"
                type="datetime-local"
                step="1"
                required
              />
              <small class="block text-xs leading-relaxed text-muted-foreground">
                {{ browserTimezone }}；保存时转换为带时区的时间。
              </small>
            </div>
            <div class="min-w-0 space-y-1.5">
              <label :for="ids.timezone" class="block text-xs font-medium text-muted-foreground">
                周期规则时区
              </label>
              <Input
                :id="ids.timezone"
                v-model="editor.draft.timezone"
                :disabled="editor.frozen"
                list="schedule-timezones"
                placeholder="Asia/Shanghai"
                required
              />
              <small class="block text-xs leading-relaxed text-muted-foreground">
                周期规则按此时区计算；夏令时重复时刻执行一次，缺失时刻记录跳过。
              </small>
            </div>
            <datalist id="schedule-timezones">
              <option value="Asia/Shanghai">中国标准时间</option>
              <option value="Asia/Singapore">新加坡时间</option>
              <option value="Asia/Tokyo">日本时间</option>
              <option value="Europe/London">伦敦时间</option>
              <option value="America/New_York">纽约时间</option>
              <option value="UTC">协调世界时</option>
            </datalist>
            <Accordion v-model="advancedRuleOpen" class="sm:col-span-2">
              <AccordionItem value="advanced" title="高级规则：生效边界与冲突处理">
                <div class="space-y-3">
                  <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div class="min-w-0 space-y-1.5">
                      <div class="flex items-center justify-between gap-2">
                        <label
                          :for="ids.startsAt"
                          class="block text-xs font-medium text-muted-foreground"
                        >
                          开始边界（可选）
                        </label>
                        <Button
                          v-if="editor.localStartsAt && canManage"
                          variant="ghost"
                          size="sm"
                          :disabled="editor.frozen"
                          @click="editor.localStartsAt = ''"
                        >
                          清空开始时间
                        </Button>
                      </div>
                      <Input
                        :id="ids.startsAt"
                        v-model="editor.localStartsAt"
                        :disabled="editor.frozen"
                        type="datetime-local"
                        step="1"
                      />
                    </div>
                    <div class="min-w-0 space-y-1.5">
                      <div class="flex items-center justify-between gap-2">
                        <label
                          :for="ids.endsAt"
                          class="block text-xs font-medium text-muted-foreground"
                        >
                          结束边界（可选）
                        </label>
                        <Button
                          v-if="editor.localEndsAt && canManage"
                          variant="ghost"
                          size="sm"
                          :disabled="editor.frozen"
                          @click="editor.localEndsAt = ''"
                        >
                          清空结束时间
                        </Button>
                      </div>
                      <Input
                        :id="ids.endsAt"
                        v-model="editor.localEndsAt"
                        :disabled="editor.frozen"
                        type="datetime-local"
                        step="1"
                      />
                    </div>
                    <div class="min-w-0 space-y-1.5">
                      <label
                        :for="ids.misfire"
                        class="block text-xs font-medium text-muted-foreground"
                      >
                        漏跑处理
                      </label>
                      <Select
                        :id="ids.misfire"
                        v-model="editor.draft.misfirePolicy"
                        :disabled="editor.frozen"
                        :options="misfireOptions"
                        class="w-full"
                      />
                    </div>
                    <div class="min-w-0 space-y-1.5">
                      <label
                        :for="ids.overlap"
                        class="block text-xs font-medium text-muted-foreground"
                      >
                        前次未结束时
                      </label>
                      <Select
                        :id="ids.overlap"
                        v-model="editor.draft.overlapPolicy"
                        :disabled="editor.frozen"
                        :options="overlapOptions"
                        class="w-full"
                      />
                    </div>
                  </div>
                  <p class="text-xs text-muted-foreground">
                    边界按本机时区（{{
                      browserTimezone
                    }}）填写；可随时点击清空开始时间或清空结束时间移除限制。
                  </p>
                </div>
              </AccordionItem>
            </Accordion>
            <div class="min-w-0 space-y-1.5">
              <label :for="ids.scope" class="block text-xs font-medium text-muted-foreground">
                作用范围
              </label>
              <Select
                :id="ids.scope"
                v-model="editor.draft.scope"
                :disabled="editor.frozen"
                :options="scopeOptions"
                class="w-full"
              />
            </div>
            <template v-if="editor.draft.scope !== 'deck'">
              <div v-if="editor.target" class="min-w-0 space-y-1.5">
                <label :for="ids.pages" class="block text-xs font-medium text-muted-foreground">
                  选择页面
                </label>
                <MultiSelect
                  :id="ids.pages"
                  v-model="editor.pageSelection"
                  :disabled="editor.frozen"
                  :options="pageOptions"
                  placeholder="选择页面"
                />
                <small class="block text-xs text-muted-foreground">可从下拉列表多选页面。</small>
              </div>
              <div
                v-if="editor.target && editor.draft.scope === 'object'"
                class="sm:col-span-2 min-w-0 space-y-1.5"
              >
                <label :for="ids.objects" class="block text-xs font-medium text-muted-foreground">
                  选择对象
                </label>
                <MultiSelect
                  :id="ids.objects"
                  v-model="editor.objectSelection"
                  :disabled="editor.frozen"
                  :options="objectOptions"
                  placeholder="选择对象"
                />
                <small
                  v-if="!editor.targetObjects.length"
                  class="block text-xs text-muted-foreground"
                >
                  先选择页面，这里会列出所选页面里的对象。
                </small>
              </div>
              <p v-if="editor.targetBusy" class="sm:col-span-2 text-xs text-muted-foreground">
                正在读取页面列表…
              </p>
              <div
                v-if="editor.targetError"
                class="sm:col-span-2 flex flex-wrap items-center gap-3"
                role="status"
              >
                <p class="text-xs text-muted-foreground">{{ editor.targetError }}</p>
                <Button variant="outline" size="sm" @click="editor.readTarget">
                  重新读取页面
                </Button>
              </div>
              <Accordion v-model="advancedTargetOpen" class="sm:col-span-2">
                <AccordionItem value="target" title="高级目标身份">
                  <div class="space-y-3">
                    <div class="min-w-0 space-y-1.5">
                      <label
                        :for="ids.pageIds"
                        class="block text-xs font-medium text-muted-foreground"
                      >
                        页面 ID（用逗号分隔）
                      </label>
                      <Input
                        :id="ids.pageIds"
                        v-model="editor.draft.pageIds"
                        :disabled="editor.frozen"
                      />
                    </div>
                    <div v-if="editor.draft.scope === 'object'" class="min-w-0 space-y-1.5">
                      <label
                        :for="ids.objectIds"
                        class="block text-xs font-medium text-muted-foreground"
                      >
                        对象 ID（用逗号分隔）
                      </label>
                      <Input
                        :id="ids.objectIds"
                        v-model="editor.draft.objectIds"
                        :disabled="editor.frozen"
                      />
                    </div>
                  </div>
                </AccordionItem>
              </Accordion>
            </template>
            <div class="sm:col-span-2 min-w-0 space-y-1.5">
              <label :for="ids.prompt" class="block text-xs font-medium text-muted-foreground">
                任务指令
              </label>
              <Textarea
                :id="ids.prompt"
                v-model="editor.draft.prompt"
                :disabled="editor.frozen"
                :rows="3"
                placeholder="例如：核对数据单位与图表说明"
              />
            </div>
            <div class="sm:col-span-2">
              <Checkbox v-model="editor.draft.enabled" :disabled="editor.frozen">
                启用未来触发
              </Checkbox>
            </div>
            <p class="sm:col-span-2 text-xs text-muted-foreground">
              停用不取消已经受理的任务。每次触发读取当前资料范围并重新检查权限。
            </p>
          </fieldset>
          <!-- 操作的结果紧挨着操作按钮：点完保存，原因和下一步就在眼前，不必滚回抽屉顶部找。 -->
          <Alert v-if="editor.error" tone="error">{{ editor.error }}</Alert>
          <Alert v-if="editor.notice" tone="info" role="status">{{ editor.notice }}</Alert>
          <Alert v-if="editor.unknown" tone="error">
            保存结果尚未确认。请{{ editor.scheduleId ? '核对当前规则' : '重试原创建请求' }}后继续。
          </Alert>
          <div class="flex flex-wrap items-center gap-2.5">
            <Button
              v-if="canManage"
              :disabled="!!editor.saveReason"
              :title="editor.saveReason || undefined"
              type="submit"
            >
              {{ editor.scheduleId ? '保存定时规则' : '创建定时任务' }}
            </Button>
            <Button
              v-if="editor.unknown && !editor.scheduleId"
              variant="secondary"
              :disabled="editor.busy"
              @click="run(editor.retryCreate)"
            >
              重试原创建请求
            </Button>
            <Button
              v-if="editor.scheduleId"
              variant="outline"
              :disabled="editor.busy"
              @click="run(editor.readCurrent)"
            >
              {{ editor.unknown ? '核对当前规则' : '读取当前规则并保留草稿' }}
            </Button>
            <template v-if="canManage && editor.scheduleId">
              <template v-if="confirmingDelete">
                <Button
                  variant="destructive"
                  size="sm"
                  :disabled="editor.busy || editor.unknown"
                  @click="run(confirmRemove)"
                >
                  确认删除此定时任务
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  :disabled="editor.busy"
                  @click="confirmingDelete = false"
                >
                  取消删除
                </Button>
              </template>
              <Button
                v-else
                variant="ghost"
                size="sm"
                class="text-destructive hover:bg-destructive/10 hover:text-destructive"
                :disabled="editor.busy || editor.unknown"
                @click="confirmingDelete = true"
              >
                删除定时任务
              </Button>
            </template>
          </div>
        </form>
        <div
          v-if="editor.current"
          class="space-y-1 rounded-xl border border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] p-4 text-sm leading-relaxed text-foreground"
        >
          <p>
            当前规则：{{ editor.current.name }} ·
            {{ editor.current.enabled ? '已启用' : '已停用' }} ·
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
    </div>
  </Sheet>
</template>
<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Input from '@/components/ui/Input.vue'
import MultiSelect from '@/components/ui/MultiSelect.vue'
import Select from '@/components/ui/Select.vue'
import Sheet from '@/components/ui/Sheet.vue'
import Textarea from '@/components/ui/Textarea.vue'
import { holdFocus } from '../shared/focus'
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
  deleted: []
  status: [status: ScheduleEditorStatus]
  /** 规则对当前账号已不可读。 */
  unavailable: [message: string]
  /** 抽屉收起的过渡结束。 */
  settled: []
}>()

const { ownerId, canManage, canReadDecks, canReadTasks } = useScheduleAccess()
const confirmingDelete = ref(false)
const editor = useScheduleEditor({
  scheduleId: props.scheduleId,
  recovered: props.recovered,
  ownerId,
  canManage: () => canManage.value,
  canReadDecks: () => canReadDecks.value,
  decks: props.decks,
  onSaved: () => emit('saved'),
  onDeleted: () => emit('deleted'),
  onUnavailable: (message) => emit('unavailable', message),
})
async function confirmRemove() {
  confirmingDelete.value = false
  await editor.remove()
}

const ids = {
  name: useId(),
  deck: useId(),
  capability: useId(),
  kind: useId(),
  repeat: useId(),
  repeatTime: useId(),
  cron: useId(),
  runAt: useId(),
  timezone: useId(),
  startsAt: useId(),
  endsAt: useId(),
  misfire: useId(),
  overlap: useId(),
  scope: useId(),
  pages: useId(),
  objects: useId(),
  pageIds: useId(),
  objectIds: useId(),
  prompt: useId(),
}
const deckOptions = computed(() => {
  const items = props.decks.options.map((deck) => ({ label: deck.title, value: deck.id }))
  if (editor.deckUnlisted && editor.draft.deckId) {
    items.unshift({
      label: props.decks.busy ? '正在读取文稿…' : '当前目标文稿（名称未读到）',
      value: editor.draft.deckId,
    })
  }
  return items
})
const capabilityOptions = scheduleCapabilities.map((capability) => ({
  label: taskCapabilityLabel(capability),
  value: capability,
}))
const pageOptions = computed(() =>
  (editor.target?.pages ?? []).map((page) => ({ label: page.label, value: page.id }))
)
const objectOptions = computed(() =>
  editor.targetObjects.map((item) => ({ label: item.label, value: item.id }))
)
const kindOptions = [
  { label: '周期执行', value: 'cron' as const },
  { label: '执行一次', value: 'once' as const },
]
const repeatOptions = [
  ...Object.entries(repeatLabels).map(([value, label]) => ({
    label,
    value: value as keyof typeof repeatLabels,
  })),
  { label: '高级 Cron 规则', value: 'custom' as const },
]
const misfireOptions = [
  { label: '跳过已错过的触发', value: 'skip' as const },
  { label: '恢复时补最近一次', value: 'run_once' as const },
]
const overlapOptions = [
  { label: '跳过本次', value: 'skip' as const },
  { label: '保留一个待执行任务', value: 'queue_one' as const },
]
const scopeOptions = [
  { label: '整份文稿', value: 'deck' as const },
  { label: '指定页面', value: 'page' as const },
  { label: '指定对象', value: 'object' as const },
]
const advancedRuleOpen = ref<string[]>(editor.advancedOpen ? ['advanced'] : [])
const advancedTargetOpen = ref<string[]>([])
watch(
  () => editor.advancedOpen,
  (opened) => {
    if (opened && !advancedRuleOpen.value.includes('advanced')) {
      advancedRuleOpen.value = ['advanced']
    }
  }
)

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
async function submitSchedule() {
  await run(editor.save)
  if (!editor.draft.deckId) {
    document.getElementById(ids.deck)?.focus()
  }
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
