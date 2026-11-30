import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  triggerRef,
  watch,
} from 'vue'
import type { DocumentModel, ImportDecision } from '@aippt/protocol/types'
import { PPTIST_IMPORT_PARSER, PPTIST_IMPORT_WARNINGS } from '../editor/pptist-import-contract'
import { useSession } from '../identity/session'
import { ApiError } from '../shared/api'
import { fileSha256 } from '../shared/asset-upload'
import { useBackgroundPolling } from '../shared/background-polling'
import {
  deckImportMime,
  deckImportSettled,
  deckImportStateNames,
  deckImportWorking,
  followDeckImport,
  resumeDeckImport,
  submitDeckImportDecisions,
  type DeckImportState,
} from './deck-import'
import { readDeckImport, removeDeckImport, saveDeckImport } from './deck-import-recovery'

/** 上传在后台验证时，本次操作内最多等这么久，等到了就接着创建导入。 */
const uploadWaitLimit = 30000
/** 导入受理后自动跟进的间隔与最长时间；到时限仍没有结果，交还给“刷新导入状态”。 */
const followInterval = 3000,
  followLimit = 5 * 60 * 1000

interface DeckImportOptions {
  /** 用户选中的本地 PPTX。 */
  file(): File
  /** 本地画布是否已经读出内容。 */
  modelReady(): boolean
  /** 把画布当前内容转换成云端文稿模型；转换不了时抛出原因。 */
  capture(): DocumentModel
  /** 导入动作进行中：本地画布和关闭入口须暂时锁住。 */
  onLocked(locked: boolean): void
  /** 用户要打开刚建好的云端文稿。 */
  onImported(deckId: string): void
}

/**
 * 把本地打开的 PPTX 提交成一份新的云端文稿：上传原件、创建导入、跟进后台处理、确认需要处理的对象。
 * 原请求随本地恢复记录保存，结果未知时只按原身份核对；同一时间只做一件由用户发起的动作。
 * 须在组件 setup 中调用。
 */
export function useDeckImport(options: DeckImportOptions) {
  const session = useSession()
  const ownerId = session.me?.user.id ?? ''
  const canImport = computed(() =>
    ['deck.create', 'asset.create', 'asset.read'].every((action) =>
      session.me?.personalActions.includes(action)
    )
  )
  let active = true
  const sameOwner = () => active && !!ownerId && session.me?.user.id === ownerId
  const valid = () => sameOwner() && canImport.value

  const title = ref(
    options
      .file()
      .name.replace(/\.pptx$/i, '')
      .slice(0, 200)
  )
  /** 本次导入的原请求。内容在原地更新，每次落盘后通知界面。 */
  const state = shallowRef<DeckImportState | null>(null)
  /** 本地留着另一份文件的、仍在进行中的导入：不覆盖它，由用户决定是否清除。 */
  const conflictState = shallowRef<DeckImportState | null>(null)
  /** 本地恢复记录已损坏，无法据此核对原请求。 */
  const invalidRecovery = ref(false)
  const recovering = ref(false)
  let observedKey: string | null | undefined
  /** 用户勾选的、确认要移除的对象。 */
  const removeObjects = ref<string[]>([])
  const busy = ref(false),
    phase = ref(''),
    notice = ref(''),
    error = ref('')

  const issues = computed(() => state.value?.run?.capabilityReport?.issues ?? [])
  /** 上一次决策请求的结果还不知道：只能按原选择核对，不能改选。 */
  const decisionPending = computed(
    () => !!state.value?.decisionsAttempted && !!state.value.decisions
  )
  const decisionIssues = computed(() =>
    issues.value.filter((issue) => issue.severity === 'decision_required')
  )
  /** 可以由用户确认移除的对象；字体替代和缺少对象身份的必选项没有可提交的决策。 */
  const requiredObjectIds = computed(() =>
    decisionIssues.value.flatMap((issue) =>
      issue.objectKind !== 'font' && issue.objectId ? [issue.objectId] : []
    )
  )
  const allRequiredSelected = computed(() =>
    requiredObjectIds.value.every((id) => removeObjects.value.includes(id))
  )
  /** 报告里有靠确认消除不了的问题时的说明：这样的导入只能清除后修正原件。 */
  const blocker = computed(() => {
    if (state.value?.run?.state !== 'awaiting_decision') return ''
    if (issues.value.some((issue) => issue.severity === 'blocking'))
      return '报告存在无法通过确认消除的阻断项，本次导入不能继续；请清除本地导入记录并修正原件。'
    if (decisionIssues.value.some((issue) => issue.objectKind === 'font'))
      return '报告要求字体替代，但当前没有可用字体目录，无法提交有效决策。'
    return decisionIssues.value.some((issue) => issue.objectKind !== 'font' && !issue.objectId)
      ? '报告包含缺少对象身份的必选处理项，无法提交完整决策。'
      : ''
  })
  const status = computed(() => {
    const record = state.value
    if (!record) return ''
    let name = '原请求待核对'
    if (record.run) name = deckImportStateNames[record.run.state]
    else if (record.terminal)
      name = record.terminal.stage === 'upload' ? '原件上传未能完成' : '导入请求未被受理'
    return `${record.title} · ${name}`
  })
  /** 还能接着原请求往下走：既没有最终结果，原请求也没有被判定为无法继续。 */
  const resumable = computed(
    () => !!state.value && !state.value.terminal && !deckImportSettled(state.value.run)
  )
  /** 已有最终结果，或按原请求已无法继续：本地记录可以清除。 */
  const clearable = computed(
    () =>
      !!state.value &&
      (deckImportSettled(state.value.run) || !!state.value.terminal || !!blocker.value)
  )
  const startReason = computed(() => {
    if (recovering.value) return '正在读取本地导入记录'
    if (busy.value) return '正在处理，请稍候'
    if (conflictState.value) return '请先处理另一份导入记录'
    if (invalidRecovery.value) return '请先清除无效的本地恢复记录'
    if (!options.modelReady()) return 'PPTist 尚未完成读取'
    return title.value.trim() ? '' : '请填写新文稿名称'
  })
  const confirmReason = computed(() => {
    if (busy.value) return '正在处理，请稍候'
    if (decisionPending.value) return ''
    if (blocker.value) return '报告存在无法通过确认消除的问题，本次导入不能继续'
    if (!state.value?.run?.differenceReportHash || !requiredObjectIds.value.length)
      return '报告里没有可以确认的处理项'
    return allRequiredSelected.value ? '' : '请先勾选全部必选对象'
  })

  async function persist() {
    const record = state.value
    if (!record) return
    try {
      await saveDeckImport(record, valid)
    } finally {
      if (active) triggerRef(state)
    }
  }
  /** 读到导入的新状态之后：收起进度说明，把勾选对齐到当前报告，并提示下一步。 */
  function settle() {
    triggerRef(state)
    const record = state.value
    if (!record?.run) return
    phase.value = ''
    // 结果未知的决策按原选择显示；否则只留下当前报告里仍然要确认的那些，刷新不丢已有的勾选。
    removeObjects.value = record.decisionsAttempted
      ? (record.decisions?.decisions ?? []).flatMap((decision) =>
          decision.kind === 'remove_advanced_object' ? [decision.sourceObjectRef] : []
        )
      : removeObjects.value.filter((id) => requiredObjectIds.value.includes(id))
    if (record.run.state === 'completed' && record.run.resultDeckId)
      notice.value = '云端独立文稿已创建，可以打开继续编辑。'
    else if (record.run.state === 'awaiting_decision')
      notice.value = '请确认服务端报告中的导入处理方式。'
  }

  /**
   * 导入已受理、后台还在处理的这一段只需读取状态：由页面自己跟进，不必手动刷新。
   * 用户发起的动作优先——动作进行中不读，在途的读取也随之作废。
   */
  const following = ref(false)
  let followDeadline = 0,
    turn = 0
  const polling = useBackgroundPolling({
    nextDelay: () => (following.value && !busy.value ? followInterval : null),
    read: follow,
  })
  async function follow() {
    const record = state.value
    if (!record || busy.value || !following.value) return
    const current = turn
    const undisturbed = () => current === turn && state.value === record
    try {
      if (await followDeckImport(record, persist, () => valid() && undisturbed())) settle()
    } catch (failure) {
      // 一次读取失败不打扰用户，下一轮再读；访问被拒绝则停下并说明。
      if (undisturbed() && failure instanceof ApiError && [401, 403].includes(failure.status)) {
        following.value = false
        error.value = '当前账号已失去云端导入权限。'
      }
    }
    if (!undisturbed()) return
    if (!deckImportWorking(record.run) || Date.now() >= followDeadline || !valid())
      following.value = false
  }
  /** 用户发起的动作结束，或恢复出一份进行中的导入：需要的话开始自动跟进。 */
  function arm() {
    const record = state.value
    following.value =
      !!record?.importId && !record.terminal && deckImportWorking(record.run) && valid()
    followDeadline = Date.now() + followLimit
    polling.schedule()
  }

  /** 做一件用户发起的导入动作：同一时间只做一件，期间锁住本地画布；失败统一呈现。 */
  async function run(action: () => Promise<void>) {
    if (busy.value || !valid()) return
    turn++
    busy.value = true
    error.value = ''
    notice.value = ''
    try {
      await action()
    } catch (failure) {
      // 原请求已判定无法继续时，原因随记录保存并单独呈现，不再重复成一条普通错误。
      if (!active || state.value?.terminal) return
      if (failure instanceof ApiError && [401, 403].includes(failure.status))
        error.value = '当前账号已失去云端导入权限。'
      else error.value = failure instanceof Error ? failure.message : '云端导入失败，请核对原请求。'
    } finally {
      if (active) {
        busy.value = false
        triggerRef(state)
        arm()
      }
    }
  }
  /** 接着原请求往下走，并读到导入的最新状态；上传仍在后台验证时停在这一步。 */
  async function advance(record: DeckImportState) {
    const result = await resumeDeckImport(
      record,
      persist,
      valid,
      (message) => (phase.value = message),
      uploadWaitLimit
    )
    if (result) settle()
  }

  async function start() {
    if (startReason.value || !valid() || state.value) return
    error.value = ''
    let normalizedModel: DocumentModel
    try {
      normalizedModel = options.capture()
    } catch (failure) {
      error.value = failure instanceof Error ? failure.message : 'PPTist 画布无法转换为云端文稿。'
      return
    }
    await run(async () => {
      const file = options.file()
      const record: DeckImportState = {
        ownerId,
        blob: file,
        title: title.value.trim(),
        input: {
          purpose: 'deck_import',
          filename: file.name,
          mimeType: deckImportMime,
          sizeBytes: file.size,
          sha256: await fileSha256(file),
          visibility: 'private',
        },
        normalizedModel,
        normalization: {
          parserId: PPTIST_IMPORT_PARSER.id,
          parserVersion: PPTIST_IMPORT_PARSER.version,
          warnings: [...PPTIST_IMPORT_WARNINGS],
        },
        createKey: crypto.randomUUID(),
        completeKey: crypto.randomUUID(),
        importKey: crypto.randomUUID(),
      }
      state.value = record
      try {
        await persist()
      } catch (failure) {
        // 模型未能冻结到恢复记录时不能先发上传/导入请求，否则刷新后无法证明同一请求身份。
        state.value = null
        throw failure
      }
      await advance(record)
    })
  }
  /** 手动核对：接着原请求往下走一步。 */
  const resume = () =>
    run(async () => {
      if (state.value && resumable.value) await advance(state.value)
    })
  /** 提交勾选的处理方式；上一次决策结果未知时改为按原选择核对。 */
  async function confirm() {
    const record = state.value
    if (!record?.run || confirmReason.value) return
    const decisions: ImportDecision[] = decisionPending.value
      ? []
      : removeObjects.value.map((sourceObjectRef) => ({
          kind: 'remove_advanced_object',
          sourceObjectRef,
          confirmed: true,
        }))
    await run(async () => {
      await submitDeckImportDecisions(record, decisions, persist, valid)
      notice.value = '导入处理已受理。'
      await advance(record)
    })
  }
  function selectAll() {
    if (!busy.value && !decisionPending.value) removeObjects.value = [...requiredObjectIds.value]
  }
  /** 清除用户看到的记录；其他页已替换它时，重新核对当前记录。 */
  async function discard() {
    if (busy.value || !sameOwner()) return
    turn++
    busy.value = true
    error.value = ''
    notice.value = ''
    try {
      const key = invalidRecovery.value
        ? observedKey
        : (conflictState.value ?? state.value)?.importKey
      if (key === undefined || !(await removeDeckImport(ownerId, key))) {
        await recover()
        return
      }
      if (invalidRecovery.value) {
        invalidRecovery.value = false
        notice.value = '已清除无效的本地导入恢复记录，可重新上传当前文件。'
      } else if (conflictState.value) {
        conflictState.value = null
        notice.value = '已清除另一份本地导入记录，可重新上传当前文件。'
      } else {
        state.value = null
        removeObjects.value = []
        phase.value = ''
        following.value = false
      }
    } catch (failure) {
      error.value = failure instanceof Error ? failure.message : '清除导入恢复记录失败。'
    } finally {
      busy.value = false
    }
  }
  function openDeck() {
    const record = state.value
    const id = record?.run?.resultDeckId
    if (!id || busy.value) return
    // 文稿已经建好，本地留着的原件和请求不再有用；清不掉也不妨碍打开。
    if (sameOwner()) void removeDeckImport(ownerId, record.importKey).catch(() => undefined)
    options.onImported(id)
  }

  // 画布和关闭入口须在动作开始的同一刻锁住，不能等到下一次渲染。
  watch(busy, (value) => options.onLocked(value), { flush: 'sync' })
  async function recover() {
    if (!valid()) return
    recovering.value = true
    state.value = null
    conflictState.value = null
    invalidRecovery.value = false
    observedKey = undefined
    try {
      while (valid()) {
        observedKey = undefined
        const recovered = await readDeckImport(ownerId, (key) => (observedKey = key))
        if (!recovered || !valid()) return
        const file = options.file()
        const sameFile =
          recovered.input.filename === file.name &&
          recovered.input.sha256 === (await fileSha256(file))
        if (!valid()) return
        if (sameFile) {
          state.value = recovered
          settle()
          arm()
          return
        }
        if (!recovered.terminal && !deckImportSettled(recovered.run)) {
          conflictState.value = recovered
          return
        }
        if (await removeDeckImport(ownerId, recovered.importKey)) return
      }
    } catch (failure) {
      if (!active) return
      invalidRecovery.value = true
      error.value = failure instanceof Error ? failure.message : '云端导入恢复记录无效。'
    } finally {
      recovering.value = false
    }
  }
  onMounted(recover)
  onBeforeUnmount(() => {
    active = false
    options.onLocked(false)
  })

  return reactive({
    canImport,
    title,
    state,
    conflictState,
    invalidRecovery,
    removeObjects,
    busy,
    phase,
    notice,
    error,
    following,
    status,
    issues,
    decisionPending,
    requiredCount: computed(() => requiredObjectIds.value.length),
    allRequiredSelected,
    blocker,
    resumable,
    clearable,
    startReason,
    confirmReason,
    start,
    resume,
    confirm,
    selectAll,
    discard,
    openDeck,
  })
}

export type DeckImportModel = ReturnType<typeof useDeckImport>
