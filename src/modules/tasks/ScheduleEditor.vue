<template>
  <Sheet
    class="max-w-[min(900px,calc(100vw-80px))]"
    labelledby="schedule-editor-title"
    :collapsed="collapsed"
    :aria-busy="editor.busy"
    @dismiss="close"
    @closed="emit('settled')"
  >
    <template #header>
      <header
        class="flex shrink-0 flex-wrap items-start justify-between gap-4 border-b border-border px-6 py-4"
      >
        <div class="flex flex-wrap items-center gap-2.5 min-w-0">
          <DialogTitle
            as="h2"
            id="schedule-editor-title"
            tabindex="-1"
            class="text-lg font-semibold text-foreground focus:outline-none"
          >
            {{ title }}
          </DialogTitle>
          <!-- 状态放在固定的标题栏里：表单滚到哪里都看得到，出现和消失也不会把正在填写的表单顶来顶去。 -->
          <Badge v-if="editor.unknown" tone="danger" role="status">{{
            translate('task.scheduleForm.unknownSave')
          }}</Badge>
          <Badge v-else-if="editor.dirty && canManage" tone="brand" role="status">{{
            translate('task.scheduleForm.unsavedChanges')
          }}</Badge>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            :disabled="refreshing || editor.busy"
            :title="translate('task.scheduleForm.refreshAllHint')"
            @click="emit('refresh')"
            >{{ translate('task.scheduleForm.refresh') }}</Button
          >
          <Button
            variant="outline"
            size="sm"
            :disabled="!!closeReason"
            :title="closeReason || undefined"
            @click="close"
            >{{ translate('task.scheduleForm.close') }}</Button
          >
        </div>
      </header>
    </template>
    <div class="space-y-5">
      <template v-if="!editor.ready">
        <Alert v-if="editor.error" tone="error">{{ editor.error }}</Alert>
        <p v-if="editor.busy" class="text-sm text-muted-foreground">
          {{ translate('task.scheduleForm.loadingRule') }}
        </p>
        <Button v-else variant="outline" size="sm" @click="run(editor.open)">{{
          translate('task.scheduleForm.reloadRule')
        }}</Button>
      </template>
      <template v-else>
        <Alert v-if="!canManage" tone="info" role="status">{{
          translate('task.scheduleForm.scheduleManageDenied')
        }}</Alert>
        <form id="schedule-editor-form" class="space-y-4" @submit.prevent="submitSchedule">
          <fieldset class="grid grid-cols-1 gap-4 sm:grid-cols-2" :disabled="editor.frozen">
            <legend class="sr-only">{{ translate('task.scheduleForm.scheduleRule') }}</legend>
            <FormField :id="ids.name" :label="translate('task.scheduleForm.taskName')">
              <Input
                :id="ids.name"
                v-model="editor.draft.name"
                :disabled="editor.frozen"
                maxlength="120"
                required
              />
            </FormField>
            <div class="min-w-0 space-y-2">
              <FormField :id="ids.deck" :label="translate('task.scheduleForm.targetDeck')">
                <Select
                  :id="ids.deck"
                  v-model="editor.draft.deckId"
                  :disabled="editor.frozen"
                  :options="deckOptions"
                  :placeholder="translate('task.scheduleForm.selectMyDeck')"
                  class="w-full"
                />
              </FormField>
              <LoadMoreButton v-if="decks.nextCursor" :disabled="decks.busy" @click="decks.more">{{
                translate('task.scheduleForm.moreDecks')
              }}</LoadMoreButton>
              <p v-if="!canReadDecks" class="text-xs text-muted-foreground">
                {{ translate('task.scheduleForm.cannotSelectDeck') }}
              </p>
              <Alert v-else-if="decks.error" tone="error">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span>{{ decks.error }}</span>
                  <Button
                    variant="outline"
                    size="sm"
                    :disabled="decks.busy"
                    @click="decks.reload"
                    >{{ translate('task.scheduleForm.reloadDecks') }}</Button
                  >
                </div>
              </Alert>
            </div>
            <FormField :id="ids.capability" :label="translate('task.scheduleForm.capability')">
              <Select
                :id="ids.capability"
                v-model="editor.draft.capability"
                :disabled="editor.frozen"
                :options="capabilityOptions"
                class="w-full"
              />
            </FormField>
            <FormField :id="ids.kind" :label="translate('task.scheduleForm.executionType')">
              <Select
                :id="ids.kind"
                v-model="editor.draft.kind"
                :disabled="editor.frozen"
                :options="kindOptions"
                class="w-full"
              />
            </FormField>
            <template v-if="editor.draft.kind === 'cron'">
              <FormField :id="ids.repeat" :label="translate('task.scheduleForm.repeatRule')">
                <Select
                  :id="ids.repeat"
                  v-model="editor.repeat"
                  :disabled="editor.frozen"
                  :options="repeatOptions"
                  class="w-full"
                />
              </FormField>
              <FormField
                v-if="editor.repeat !== 'custom'"
                :id="ids.repeatTime"
                :label="translate('task.scheduleForm.executionTime')"
              >
                <Input
                  :id="ids.repeatTime"
                  v-model="editor.repeatTime"
                  :disabled="editor.frozen"
                  type="time"
                  required
                />
              </FormField>
              <FormField v-else :id="ids.cron" :label="translate('task.scheduleForm.cronRule')">
                <Input
                  :id="ids.cron"
                  v-model="editor.draft.cron"
                  :disabled="editor.frozen"
                  placeholder="0 9 * * 1-5"
                  required
                />
                <small class="block text-xs leading-relaxed text-muted-foreground">{{
                  translate('task.scheduleForm.cronHint')
                }}</small>
              </FormField>
            </template>
            <FormField v-else :id="ids.runAt" :label="translate('task.scheduleForm.localRunTime')">
              <Input
                :id="ids.runAt"
                v-model="editor.localRunAt"
                :disabled="editor.frozen"
                type="datetime-local"
                step="1"
                required
              />
              <small class="block text-xs leading-relaxed text-muted-foreground">
                {{ browserTimezone }}{{ translate('task.scheduleForm.timezoneConversion') }}
              </small>
            </FormField>
            <FormField :id="ids.timezone" :label="translate('task.scheduleForm.ruleTimezoneLabel')">
              <Input
                :id="ids.timezone"
                v-model="editor.draft.timezone"
                :disabled="editor.frozen"
                list="schedule-timezones"
                placeholder="Asia/Shanghai"
                required
              />
              <small class="block text-xs leading-relaxed text-muted-foreground">{{
                translate('task.scheduleForm.dstHint')
              }}</small>
            </FormField>
            <datalist id="schedule-timezones">
              <option value="Asia/Shanghai">{{ translate('task.scheduleForm.chinaTime') }}</option>
              <option value="Asia/Singapore">
                {{ translate('task.scheduleForm.singaporeTime') }}
              </option>
              <option value="Asia/Tokyo">{{ translate('task.scheduleForm.japanTime') }}</option>
              <option value="Europe/London">{{ translate('task.scheduleForm.londonTime') }}</option>
              <option value="America/New_York">
                {{ translate('task.scheduleForm.newYorkTime') }}
              </option>
              <option value="UTC">{{ translate('task.scheduleForm.utc') }}</option>
            </datalist>
            <Accordion v-model="advancedRuleOpen" class="sm:col-span-2">
              <AccordionItem value="advanced" :title="translate('task.scheduleForm.advancedRules')">
                <div class="space-y-3">
                  <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div class="min-w-0 space-y-1.5">
                      <FormField
                        class="flex items-center justify-between gap-2"
                        :id="ids.startsAt"
                        :label="translate('task.scheduleForm.startsAt')"
                      >
                        <Button
                          v-if="editor.localStartsAt && canManage"
                          variant="ghost"
                          size="sm"
                          :disabled="editor.frozen"
                          @click="editor.localStartsAt = ''"
                          >{{ translate('task.scheduleForm.clearStart') }}</Button
                        >
                      </FormField>
                      <Input
                        :id="ids.startsAt"
                        v-model="editor.localStartsAt"
                        :disabled="editor.frozen"
                        type="datetime-local"
                        step="1"
                      />
                    </div>
                    <div class="min-w-0 space-y-1.5">
                      <FormField
                        class="flex items-center justify-between gap-2"
                        :id="ids.endsAt"
                        :label="translate('task.scheduleForm.endsAt')"
                      >
                        <Button
                          v-if="editor.localEndsAt && canManage"
                          variant="ghost"
                          size="sm"
                          :disabled="editor.frozen"
                          @click="editor.localEndsAt = ''"
                          >{{ translate('task.scheduleForm.clearEnd') }}</Button
                        >
                      </FormField>
                      <Input
                        :id="ids.endsAt"
                        v-model="editor.localEndsAt"
                        :disabled="editor.frozen"
                        type="datetime-local"
                        step="1"
                      />
                    </div>
                    <FormField :id="ids.misfire" :label="translate('task.scheduleForm.misfire')">
                      <Select
                        :id="ids.misfire"
                        v-model="editor.draft.misfirePolicy"
                        :disabled="editor.frozen"
                        :options="misfireOptions"
                        class="w-full"
                      />
                    </FormField>
                    <FormField :id="ids.overlap" :label="translate('task.scheduleForm.overlap')">
                      <Select
                        :id="ids.overlap"
                        v-model="editor.draft.overlapPolicy"
                        :disabled="editor.frozen"
                        :options="overlapOptions"
                        class="w-full"
                      />
                    </FormField>
                  </div>
                  <p class="text-xs text-muted-foreground">
                    {{ translate('task.scheduleForm.boundaryHint', { timezone: browserTimezone }) }}
                  </p>
                </div>
              </AccordionItem>
            </Accordion>
            <FormField :id="ids.scope" :label="translate('task.scheduleForm.scope')">
              <Select
                :id="ids.scope"
                v-model="editor.draft.scope"
                :disabled="editor.frozen"
                :options="scopeOptions"
                class="w-full"
              />
            </FormField>
            <template v-if="editor.draft.scope !== 'deck'">
              <FormField
                v-if="editor.target"
                :id="ids.pages"
                :label="translate('task.scheduleForm.selectPages')"
              >
                <MultiSelect
                  :id="ids.pages"
                  v-model="editor.pageSelection"
                  :disabled="editor.frozen"
                  :options="pageOptions"
                  :placeholder="translate('task.scheduleForm.selectPages')"
                />
                <small class="block text-xs text-muted-foreground">{{
                  translate('task.scheduleForm.multiSelectPages')
                }}</small>
              </FormField>
              <FormField
                v-if="editor.target && editor.draft.scope === 'object'"
                class="sm:col-span-2 min-w-0"
                :id="ids.objects"
                :label="translate('task.scheduleForm.selectObjects')"
              >
                <MultiSelect
                  :id="ids.objects"
                  v-model="editor.objectSelection"
                  :disabled="editor.frozen"
                  :options="objectOptions"
                  :placeholder="translate('task.scheduleForm.selectObjects')"
                />
                <small
                  v-if="!editor.targetObjects.length"
                  class="block text-xs text-muted-foreground"
                  >{{ translate('task.scheduleForm.selectPagesFirst') }}</small
                >
              </FormField>
              <p v-if="editor.targetBusy" class="sm:col-span-2 text-xs text-muted-foreground">
                {{ translate('task.scheduleForm.loadingPages') }}
              </p>
              <div
                v-if="editor.targetError"
                class="sm:col-span-2 flex flex-wrap items-center gap-3"
                role="status"
              >
                <p class="text-xs text-muted-foreground">{{ editor.targetError }}</p>
                <Button variant="outline" size="sm" @click="editor.readTarget">{{
                  translate('task.scheduleForm.reloadPages')
                }}</Button>
              </div>
              <Accordion v-model="advancedTargetOpen" class="sm:col-span-2">
                <AccordionItem
                  value="target"
                  :title="translate('task.scheduleForm.advancedTargets')"
                >
                  <div class="space-y-3">
                    <FormField :id="ids.pageIds" :label="translate('task.scheduleForm.pageIds')">
                      <Input
                        :id="ids.pageIds"
                        v-model="editor.draft.pageIds"
                        :disabled="editor.frozen"
                      />
                    </FormField>
                    <FormField
                      v-if="editor.draft.scope === 'object'"
                      :id="ids.objectIds"
                      :label="translate('task.scheduleForm.objectIds')"
                    >
                      <Input
                        :id="ids.objectIds"
                        v-model="editor.draft.objectIds"
                        :disabled="editor.frozen"
                      />
                    </FormField>
                  </div>
                </AccordionItem>
              </Accordion>
            </template>
            <FormField
              class="sm:col-span-2 min-w-0"
              :id="ids.prompt"
              :label="translate('task.scheduleForm.prompt')"
            >
              <Textarea
                :id="ids.prompt"
                v-model="editor.draft.prompt"
                :disabled="editor.frozen"
                :rows="3"
                :placeholder="translate('task.scheduleForm.promptPlaceholder')"
              />
            </FormField>
            <div class="sm:col-span-2">
              <Checkbox v-model="editor.draft.enabled" :disabled="editor.frozen">{{
                translate('task.scheduleForm.enableFuture')
              }}</Checkbox>
            </div>
            <p class="sm:col-span-2 text-xs text-muted-foreground">
              {{ translate('task.scheduleForm.futureHint') }}
            </p>
          </fieldset>
        </form>
        <div
          v-if="editor.current"
          class="space-y-1 rounded-xl border border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] p-4 text-sm leading-relaxed text-foreground"
        >
          <p>
            {{ translate('task.scheduleForm.currentRule') }} {{ editor.current.name }} ·
            {{
              translate(
                editor.current.enabled ? 'task.scheduleForm.enabled' : 'task.scheduleForm.disabled'
              )
            }}
            ·
            {{ describeRule(editor.current) }}
          </p>
          <p>
            {{ translate('task.scheduleForm.nextLocalTime') }}
            {{
              editor.current.calculation.nextLocalTime?.replace('T', ' ') ??
              translate('task.schedule.noFuture')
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
    <template v-if="editor.ready" #footer>
      <div class="space-y-2.5">
        <!-- 操作的结果紧挨着操作按钮：点完保存，原因和下一步就在眼前，不必滚回抽屉顶部找。 -->
        <Alert v-if="editor.error" tone="error" class="my-0">{{ editor.error }}</Alert>
        <Alert v-if="editor.notice" tone="info" role="status" class="my-0">{{
          editor.notice
        }}</Alert>
        <Alert v-if="editor.unknown" tone="error" class="my-0">
          {{
            translate('task.scheduleForm.unknownHint', {
              action: translate(
                editor.scheduleId
                  ? 'task.scheduleForm.verifyRule'
                  : 'task.scheduleForm.retryCreation'
              ),
            })
          }}
        </Alert>
        <div class="flex flex-wrap items-center gap-2.5">
          <Button
            v-if="canManage"
            form="schedule-editor-form"
            :disabled="!!editor.saveReason"
            :title="editor.saveReason || undefined"
            type="submit"
          >
            {{
              translate(
                editor.scheduleId
                  ? 'task.scheduleForm.saveRule'
                  : 'task.scheduleForm.createSchedule'
              )
            }}
          </Button>
          <Button
            v-if="editor.unknown && !editor.scheduleId"
            variant="secondary"
            :disabled="editor.busy"
            type="button"
            @click="run(editor.retryCreate)"
            >{{ translate('task.scheduleForm.retryCreation') }}</Button
          >
          <Button
            v-if="editor.scheduleId"
            variant="outline"
            :disabled="editor.busy"
            type="button"
            @click="run(editor.readCurrent)"
          >
            {{
              translate(
                editor.unknown
                  ? 'task.scheduleForm.verifyRule'
                  : 'task.scheduleForm.readKeepingDraft'
              )
            }}
          </Button>
          <div
            v-if="canManage && editor.scheduleId"
            class="ml-auto flex items-center gap-2 border-l border-border pl-4"
          >
            <template v-if="confirmingDelete">
              <Button
                variant="destructive"
                size="sm"
                type="button"
                :disabled="editor.busy || editor.unknown"
                @click="run(confirmRemove)"
                >{{ translate('task.scheduleForm.confirmDeleteSchedule') }}</Button
              >
              <Button
                variant="outline"
                size="sm"
                type="button"
                :disabled="editor.busy"
                @click="confirmingDelete = false"
              >
                {{ translate('task.scheduleForm.cancelDelete') }}
              </Button>
            </template>
            <Button
              v-else
              variant="ghost"
              size="sm"
              type="button"
              class="text-destructive hover:bg-destructive/10 hover:text-destructive"
              :disabled="editor.busy || editor.unknown"
              @click="confirmingDelete = true"
              >{{ translate('task.scheduleForm.deleteSchedule') }}</Button
            >
          </div>
        </div>
      </div>
    </template>
  </Sheet>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { computed, ref, useId, watch } from 'vue'
import { DialogTitle } from 'reka-ui'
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
import { useLocale } from './messages'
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

const { translate } = useLocale()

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
      label: props.decks.busy
        ? translate('task.scheduleForm.loadingDecks')
        : translate('task.scheduleForm.unlistedDeck'),
      value: editor.draft.deckId,
    })
  }
  return items
})
const capabilityOptions = computed(() =>
  scheduleCapabilities.map((capability) => ({
    label: taskCapabilityLabel(capability),
    value: capability,
  }))
)
const pageOptions = computed(() =>
  (editor.target?.pages ?? []).map((page) => ({ label: page.label, value: page.id }))
)
const objectOptions = computed(() =>
  editor.targetObjects.map((item) => ({ label: item.label, value: item.id }))
)
const kindOptions = computed(() => [
  { label: translate('task.scheduleForm.recurring'), value: 'cron' as const },
  { label: translate('task.scheduleForm.once'), value: 'once' as const },
])
const repeatOptions = computed(() => [
  ...Object.entries(repeatLabels).map(([value, label]) => ({
    label,
    value: value as keyof typeof repeatLabels,
  })),
  { label: translate('task.scheduleForm.advancedCron'), value: 'custom' as const },
])
const misfireOptions = computed(() => [
  { label: translate('task.scheduleForm.skipMissed'), value: 'skip' as const },
  { label: translate('task.scheduleForm.catchUpLatest'), value: 'run_once' as const },
])
const overlapOptions = computed(() => [
  { label: translate('task.scheduleForm.skipOccurrence'), value: 'skip' as const },
  { label: translate('task.scheduleForm.queueOne'), value: 'queue_one' as const },
])
const scopeOptions = computed(() => [
  { label: translate('task.scheduleForm.wholeDeck'), value: 'deck' as const },
  { label: translate('task.scheduleForm.specificPages'), value: 'page' as const },
  { label: translate('task.scheduleForm.specificObjects'), value: 'object' as const },
])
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
  if (!editor.scheduleId) return translate('task.scheduleForm.createSchedule')
  return translate(
    canManage.value ? 'task.scheduleForm.editSchedule' : 'task.scheduleForm.scheduleDetails'
  )
})
/** 现在不能关闭的原因：写入途中离开，回来就不知道它有没有发出。 */
const closeReason = computed(() =>
  editor.saving ? translate('task.scheduleForm.savingBeforeClose') : ''
)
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
