import { translate } from './messages'
import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import type { Schedule, ScheduleInput, SchedulePatch } from '@aippt/protocol/types'
import { api, isAccessDenied } from '../shared/api'
import { useVersionedDraft } from '../shared/versioned-draft'
import {
  clearScheduleCreation,
  readScheduleCreation,
  saveScheduleCreation,
  type ScheduleCreation,
} from './schedule-create-recovery'
import {
  draftFingerprint,
  emptyDraft,
  fromLocalInput,
  parsePreset,
  presetCron,
  ruleFingerprint,
  splitIds,
  toDraft,
  toInput,
  toLocalInput,
  type RepeatPreset,
} from './schedule-rule'
import type { DeckOutline, ScheduleDecks } from './use-schedule-decks'

interface ScheduleEditorOptions {
  /** 要编辑的规则；null 表示新建。 */
  scheduleId: string | null
  /** 从本机接回的、结果未知的创建请求。 */
  recovered?: ScheduleCreation
  ownerId: string | undefined
  canManage(): boolean
  canReadDecks(): boolean
  decks: ScheduleDecks
  /** 规则已创建或保存，列表需要跟进。 */
  onSaved(): void
  onDeleted?(): void
  /** 规则对当前账号已不可读，编辑应当结束。 */
  onUnavailable(message: string): void
}

/** 编辑抽屉向所在页面上报的状态：页面据此决定能不能换一条规则、关闭时收起还是丢弃。 */
export interface ScheduleEditorStatus {
  /** 正在编辑的规则；新建且尚未创建时为 null。 */
  scheduleId: string | null
  dirty: boolean
  unknown: boolean
  busy: boolean
  saving: boolean
}

/**
 * 一次定时规则的编辑：新建，或查看并修改一条已有规则。每次打开都是新的一份，关闭即整体丢弃。
 * - 已有规则带着版本保存；版本冲突后草稿保留，读到当前规则才能再保存。
 * - 新建带着幂等键发出，发出前先把请求写进本机：结果未知时只能按原请求重试，不会换一个键重复安排。
 * - 保存或创建的结果未知时表单冻结，核对出结果之前不能再改、不能换一条规则。
 * 须在组件 setup 中调用。
 */
export function useScheduleEditor(options: ScheduleEditorOptions) {
  const { decks, ownerId } = options
  const scheduleId = ref(options.scheduleId)
  const draft = reactive(emptyDraft())
  /** 草稿上一次与服务器一致时的指纹。 */
  const baseline = ref(draftFingerprint(draft))
  /** 取到的规则带着生效边界：高级规则默认展开。 */
  const advancedOpen = ref(false)
  /** 已经发出、还没有确认的创建请求；重试时原样重发，不换幂等键。 */
  let pending: ScheduleCreation | null = null,
    replaying = false,
    disposed = false
  onScopeDispose(() => {
    disposed = true
  })

  function adopt(rule: ScheduleInput) {
    Object.assign(draft, toDraft(rule))
    baseline.value = draftFingerprint(draft)
    advancedOpen.value = !!(rule.startsAt || rule.endsAt)
  }

  const versioned = useVersionedDraft<Schedule, ScheduleInput | SchedulePatch>({
    async read() {
      const id = scheduleId.value
      if (!id) throw new Error(translate('task.scheduleForm.taskNotCreated'))
      const result = await api.request<Schedule>(`/schedules/${id}`, { schema: 'Schedule' })
      if (result.data.id !== id) throw new Error(translate('task.scheduleForm.receiptMismatch'))
      return result
    },
    adopt,
    matches: (sent, current) => ruleFingerprint(sent as ScheduleInput) === ruleFingerprint(current),
    describe: () => translate('task.scheduleForm.draftLoaded'),
    // 重试原创建请求时，再被拒绝也不能证明上一次没有受理：继续按结果未知处理。
    alsoUnknown: () => replaying,
    onReadFailure(failure) {
      if (!isAccessDenied(failure)) return false
      if (!disposed) options.onUnavailable(failure.message)
      return true
    },
    texts: {
      get readFailed() {
        return translate('task.scheduleForm.ruleReadFailed')
      },
      get writeFailed() {
        return translate('task.scheduleForm.ruleSaveFailed')
      },
      get confirmed() {
        return translate('task.scheduleForm.saveConfirmed')
      },
      get conflict() {
        return translate('task.scheduleForm.ruleConflict')
      },
    },
  })
  const { current, etag, busy, saving, unknown, error, notice } = versioned

  /** 接回一份结果未知的创建请求：表单换成它的内容并冻结，只能按原请求重试。 */
  function resume(creation: ScheduleCreation) {
    pending = creation
    adopt(creation.body)
    unknown.value = true
    error.value = ''
    notice.value = translate('task.scheduleForm.creationRecovered')
  }
  if (options.recovered) resume(options.recovered)

  /** 表单可以显示了：新建不需要读取，已有规则要等第一次读到。 */
  const ready = computed(() => scheduleId.value === null || versioned.ready.value)
  const dirty = computed(() => ready.value && draftFingerprint(draft) !== baseline.value)
  const frozen = computed(() => busy.value || unknown.value || !options.canManage())
  /** 现在不能保存的原因；可以保存时为空。 */
  const saveReason = computed(() => {
    if (busy.value) return translate('task.scheduleForm.busy')
    if (unknown.value)
      return scheduleId.value
        ? translate('task.scheduleForm.verifyCurrentRule')
        : translate('task.scheduleForm.retryOriginalCreation')
    return scheduleId.value && !etag.value ? translate('task.scheduleForm.versionExpired') : ''
  })

  // 重复方式和执行时刻只是 Cron 的另一种填法，不另存一份。
  const repeat = computed<RepeatPreset | 'custom'>({
    get: () => (draft.customCron ? 'custom' : (parsePreset(draft.cron)?.preset ?? 'custom')),
    set(value) {
      if (value === 'custom') {
        draft.customCron = true
        return
      }
      draft.cron = presetCron(value, repeatTime.value)
      draft.customCron = false
    },
  })
  const repeatTime = computed({
    get: () => parsePreset(draft.cron)?.time ?? '09:00',
    set(value: string) {
      const preset = parsePreset(draft.cron)?.preset
      // 时刻被清空时不动规则：留着上一个有效的时刻，由表单的必填校验提示。
      if (preset && value) draft.cron = presetCron(preset, value)
    },
  })
  const localField = (key: 'runAt' | 'startsAt' | 'endsAt') =>
    computed({
      get: () => toLocalInput(draft[key]),
      set(value: string) {
        draft[key] = fromLocalInput(value)
      },
    })
  const idSelection = (key: 'pageIds' | 'objectIds') =>
    computed({
      get: () => splitIds(draft[key]),
      set(value: string[]) {
        draft[key] = value.join(', ')
      },
    })

  /** 草稿指向的文稿不在可选文稿里：选择框要给它留一个占位项，否则保存时会被当成没有选。 */
  const deckUnlisted = computed(
    () => !!draft.deckId && !decks.options.some((deck) => deck.id === draft.deckId)
  )
  /** 目标文稿的页面清单；作用范围是整份文稿、或还没有读到时为 null。 */
  const target = shallowRef<DeckOutline | null>(null),
    targetBusy = ref(false),
    targetError = ref('')
  let targetTurn = 0
  async function readTarget() {
    const turn = ++targetTurn,
      deckId = draft.deckId
    target.value = null
    targetError.value = ''
    targetBusy.value = false
    if (!deckId || draft.scope === 'deck' || !options.canReadDecks()) return
    targetBusy.value = true
    try {
      const outline = await decks.outline(deckId)
      if (turn === targetTurn) target.value = outline
    } catch {
      if (turn === targetTurn) targetError.value = translate('task.scheduleForm.pagesUnavailable')
    } finally {
      if (turn === targetTurn) targetBusy.value = false
    }
  }
  // 刷新会清空旧选项，当前草稿指向的文稿可能需要单独核对。
  watch(
    () => decks.outlineEpoch,
    () => {
      if (draft.deckId && options.canReadDecks()) void decks.pin(draft.deckId)
    }
  )
  // 在页面和对象之间切换用的是同一份清单，不重读。
  watch(
    [
      () => draft.deckId,
      () => draft.scope !== 'deck',
      () => decks.outlineEpoch,
      () => options.canReadDecks(),
    ],
    () => void readTarget(),
    { immediate: true }
  )
  /** 已选页面里的对象。 */
  const targetObjects = computed(() => {
    const selected = new Set(splitIds(draft.pageIds))
    return (
      target.value?.pages.filter((page) => selected.has(page.id)).flatMap((page) => page.objects) ??
      []
    )
  })

  function fail(message: string) {
    error.value = message
    notice.value = ''
  }
  /** 浏览器的表单校验之外还须满足的条件；不满足时返回要显示的说明。 */
  function invalidReason() {
    if (!draft.deckId.trim()) return translate('task.scheduleForm.chooseDeck')
    if (draft.scope !== 'deck' && !splitIds(draft.pageIds).length)
      return translate('task.scheduleForm.choosePages')
    if (draft.scope === 'object' && !splitIds(draft.objectIds).length)
      return translate('task.scheduleForm.chooseObjects')
    return ''
  }

  /** 读取要编辑的规则；新建时没有可读的内容。首次读取失败后重试也用它。 */
  async function open() {
    void decks.ensure()
    if (scheduleId.value !== null && !(await versioned.load())) return
    // 规则（或接回的创建请求）指向的文稿可能不在已读的那几页里：单独读到，选择框才显示得出它的名称。
    if (!disposed && draft.deckId) void decks.pin(draft.deckId)
  }
  /** 读取服务器上的当前规则，草稿原样留着；结果未知时用它核对。 */
  async function readCurrent() {
    if (scheduleId.value === null || !(await versioned.load())) return
    // 服务器上的规则就是表单里的内容：这份草稿已经保存，不再算未保存的修改。
    const rule = current.value
    if (rule && ruleFingerprint(rule) === draftFingerprint(draft))
      baseline.value = draftFingerprint(draft)
  }

  async function update(id: string) {
    const version = etag.value,
      rule = current.value
    if (!version) return
    const body: SchedulePatch = {
      ...toInput(draft),
      ...(rule?.startsAt && !draft.startsAt.trim() ? { startsAt: null } : {}),
      ...(rule?.endsAt && !draft.endsAt.trim() ? { endsAt: null } : {}),
    }
    const saved = await versioned.submit(body, async () => {
      const result = await api.request<Schedule>(`/schedules/${id}`, {
        method: 'PATCH',
        body,
        etag: version,
        schema: 'Schedule',
      })
      if (result.data.id !== id) throw new Error(translate('task.scheduleForm.receiptMismatch'))
      return result
    })
    if (!saved || disposed) return
    current.value = saved.data
    adopt(saved.data)
    notice.value = translate('task.scheduleForm.ruleSaved')
    options.onSaved()
  }

  async function create(replay: boolean) {
    if (!ownerId) return
    if (!replay) {
      // 发新请求之前先看本机有没有结果未知的旧创建：有就接回它，不能换一个幂等键再发一次。
      let stored: ScheduleCreation | null
      try {
        stored = readScheduleCreation(ownerId)
      } catch {
        fail(translate('task.scheduleForm.createStoreReadFailed'))
        return
      }
      if (stored) {
        resume(stored)
        return
      }
      pending = { key: crypto.randomUUID(), body: toInput(draft) }
    }
    const creation = pending
    if (!creation) return
    try {
      // 先写进本机再发出：回执丢失后刷新页面，仍能按原正文和原幂等键核对。
      saveScheduleCreation(ownerId, creation)
    } catch {
      // 重试时原请求早已发出过，本机这次写不进去不妨碍按原键重发。
      if (!replay) {
        pending = null
        fail(translate('task.scheduleForm.createStoreWriteFailed'))
        return
      }
    }
    replaying = replay
    const created = await versioned.submit(creation.body, () =>
      api.request<Schedule>('/schedules', {
        method: 'POST',
        body: creation.body,
        idempotencyKey: creation.key,
        schema: 'Schedule',
      })
    )
    replaying = false
    if (!created) {
      // 第一次发送就被明确拒绝：这次创建没有发生，本机不必再留着它。
      if (!unknown.value) {
        clearScheduleCreation(ownerId)
        pending = null
      }
      return
    }
    clearScheduleCreation(ownerId)
    pending = null
    if (disposed) return
    // 创建成功后接着编辑这条规则，触发记录也从这里开始显示。
    scheduleId.value = created.data.id
    current.value = created.data
    versioned.ready.value = true
    adopt(created.data)
    notice.value = translate('task.scheduleForm.created')
    options.onSaved()
  }

  async function save() {
    if (saveReason.value || !options.canManage()) return
    const reason = invalidReason()
    if (reason) {
      fail(reason)
      return
    }
    const id = scheduleId.value
    await (id ? update(id) : create(false))
  }
  /** 结果未知的创建：按原正文和原幂等键重发。 */
  async function retryCreate() {
    if (!busy.value && options.canManage()) await create(true)
  }
  async function remove() {
    const id = scheduleId.value
    if (!id || busy.value || unknown.value || !options.canManage()) return
    const version = etag.value ?? (current.value ? `"${current.value.revision}"` : null)
    if (!version) return
    busy.value = true
    error.value = ''
    try {
      await api.request(`/schedules/${id}`, {
        method: 'DELETE',
        etag: version,
      })
      if (disposed) return
      options.onDeleted?.()
    } catch (failure) {
      if (disposed) return
      if (isAccessDenied(failure)) options.onUnavailable(failure.message)
      else
        fail(
          failure instanceof Error ? failure.message : translate('task.scheduleForm.deleteFailed')
        )
    } finally {
      if (!disposed) busy.value = false
    }
  }

  return reactive({
    scheduleId,
    draft,
    /** 最近一次读到的服务器上的规则。 */
    current,
    ready,
    busy,
    saving,
    unknown,
    dirty,
    error,
    notice,
    /** 表单现在不能改：处理中、结果待核对，或没有管理权限。 */
    frozen,
    saveReason,
    advancedOpen,
    repeat,
    repeatTime,
    localRunAt: localField('runAt'),
    localStartsAt: localField('startsAt'),
    localEndsAt: localField('endsAt'),
    pageSelection: idSelection('pageIds'),
    objectSelection: idSelection('objectIds'),
    deckUnlisted,
    target,
    targetBusy,
    targetError,
    targetObjects,
    readTarget,
    open,
    save,
    retryCreate,
    readCurrent,
    remove,
  })
}
