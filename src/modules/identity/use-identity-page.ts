import { translate } from './messages'
import {
  computed,
  markRaw,
  onActivated,
  onDeactivated,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  shallowRef,
  watch,
} from 'vue'
import { isOutcomeUnknown } from '../shared/api'
import { holdFocus } from '../shared/focus'
import { useSession } from './session'
import type { OperationGate } from '../shared/versioned-draft'

/** 页面上按当前授权读取的一块内容，授权核对时统一重读。 */
export interface AccessSection {
  /** 隔离核对开始时收起已读到的内容：核对期间页面上不留旧授权下的数据。 */
  clear(): void
  /** 按当前授权重读。current() 为 false 表示这次核对已经作废，结果不能再落到页面上；读不到时抛出。 */
  read(current: () => boolean): Promise<void>
}

/** 一次创建请求。结果未知时原样保留，由用户用相同内容和幂等键重试，直到服务器给出确定答复。 */
export interface CreateCommand<Result> {
  /** 现在不能发送的原因；可以发送时为空。 */
  blocked(): string
  /** 发出请求。内容和幂等键在建立命令时就已固定。 */
  send(): Promise<Result>
  /** 创建已经确认：清空表单、给出提示并读回受影响的内容。 */
  done(result: Result): Promise<void> | void
}

/** 结果未知又不能重发的变更（账号启停、成员移除）：先读当前状态核对，再由用户决定下一步。 */
export interface UncertainChange {
  /** 提示里对这次变更的称呼。 */
  label: string
  /** 现在不能核对的原因；可以核对时为空。 */
  blocked(): string
  /** 读取当前状态并返回核对结论。 */
  verify(): Promise<string>
}

/**
 * 成员与权限页的页面级状态：
 * - 一把操作锁：页面上的读写一次只进行一项，授权核对排在在途写入之后；
 * - 授权核对：进入页面、回到页面、手动刷新和抽屉保存之后，按当前会话重读各分区；
 * - 两类待确认的写入：可以用原请求重试的创建，以及只能读回核对的变更。
 */
export function useIdentityPage() {
  const session = useSession()
  const busy = ref(false),
    error = ref(''),
    noticeSource = shallowRef<string | (() => string)>('')
  // 操作结果保留语义，切换语言时更新反馈，不重发请求或重建表单草稿。
  const notice = computed(() =>
    typeof noticeSource.value === 'function' ? noticeSource.value() : noticeSource.value
  )
  function setNotice(message: string | (() => string)) {
    noticeSource.value = message
  }
  /** 正在核对授权，期间隐藏并冻结页面内容；进入页面从核对开始。 */
  const checking = ref(true)
  /** 授权没有核对成功：内容保持隐藏，等用户重新核对。 */
  const failed = ref(false)
  /** 正在按当前授权重读各分区。 */
  const syncing = ref(false)
  const blocked = computed(() => checking.value || failed.value)
  const pendingCreate = shallowRef<CreateCommand<unknown> | null>(null),
    uncertain = shallowRef<UncertainChange | null>(null)
  const sections: AccessSection[] = []
  let active = true,
    epoch = 0,
    requested = false,
    isolate = false,
    releaseFocus: (() => Promise<void>) | null = null

  function begin() {
    releaseFocus = holdFocus()
    busy.value = true
    error.value = ''
    setNotice('')
  }
  function end() {
    busy.value = false
    void releaseFocus?.()
    releaseFocus = null
  }
  /** 执行一项占用页面的操作，返回是否成功；失败原因写进页面的错误提示。 */
  async function run(action: () => Promise<void>, duringCheck = false) {
    if (busy.value || (blocked.value && !duringCheck)) return false
    begin()
    try {
      await action()
      return true
    } catch (failure) {
      error.value =
        failure instanceof Error ? failure.message : translate('identity.operationFailed')
      return false
    } finally {
      end()
    }
  }
  /** 内嵌在页面里的编辑区与页面共用这把锁。 */
  const gate: OperationGate = {
    busy,
    enter() {
      if (busy.value || blocked.value) return false
      begin()
      return true
    },
    leave: end,
  }

  /**
   * 按当前会话重新核对授权并重读各分区。
   * hide 为 true 时核对期间隐藏页面内容并先清空旧数据；为 false 时在后台读取，读到之后再替换。
   */
  function refresh(hide: boolean) {
    checking.value ||= hide
    isolate ||= hide
    failed.value = false
    epoch++
    requested = true
    void synchronize()
  }
  // 核对排在在途的写入之后：不自动重发，也不丢下原请求。
  watch(busy, (value) => {
    if (!value) void synchronize()
  })
  async function synchronize() {
    if (!active || busy.value || !requested) return
    requested = false
    const turn = epoch,
      clearFirst = isolate
    isolate = false
    const current = () => active && turn === epoch
    await run(async () => {
      syncing.value = true
      try {
        if (clearFirst) for (const section of sections) section.clear()
        await session.restore()
        if (!current() || !session.me) return
        // 各分区互不依赖，一起读；全部有了结果再放开页面。
        const results = await Promise.allSettled(sections.map((section) => section.read(current)))
        if (!current()) return
        const rejected = results.find(
          (result): result is PromiseRejectedResult => result.status === 'rejected'
        )
        if (rejected) throw rejected.reason
      } catch (failure) {
        if (!current()) return
        failed.value = true
        error.value =
          failure instanceof Error ? failure.message : translate('identity.permissionsFailed')
      } finally {
        syncing.value = false
        if (current()) checking.value = false
      }
    }, true)
  }

  /** 发出一次创建。同一时刻只保留一个待确认的创建，结果未知时留下命令等待重试。 */
  async function create<Result>(command: CreateCommand<Result>) {
    if (busy.value || blocked.value || pendingCreate.value || command.blocked()) return
    pendingCreate.value = command as CreateCommand<unknown>
    await retryCreate()
  }
  async function retryCreate() {
    const command = pendingCreate.value
    if (!command || command.blocked()) return
    await run(async () => {
      let result: unknown
      try {
        result = await command.send()
      } catch (failure) {
        // 服务器明确没有执行时可以修改后重新提交；结果未知时保留同一请求，防止重复创建。
        if (!isOutcomeUnknown(failure)) pendingCreate.value = null
        throw failure
      }
      pendingCreate.value = null
      await command.done(result)
    })
  }
  async function verifyChange() {
    const change = uncertain.value
    if (!change || change.blocked()) return
    await run(async () => {
      const conclusion = await change.verify()
      uncertain.value = null
      setNotice(conclusion)
    })
  }

  function leave() {
    // 离开后先隐藏内容：回来时核对完成之前不露出旧授权下的数据。
    active = false
    checking.value = true
    epoch++
  }
  onMounted(() => refresh(true))
  onActivated(() => {
    // 首次激活已经由挂载发起核对；只有从缓存回来才另开一次。
    if (active) return
    active = true
    refresh(true)
  })
  onDeactivated(leave)
  onUnmounted(leave)

  return reactive({
    busy,
    error,
    notice,
    setNotice,
    checking,
    failed,
    syncing,
    blocked,
    pendingCreate,
    uncertain,
    /** “重试原创建请求”置灰的原因；可点时为空。 */
    retryReason: computed(() =>
      busy.value ? translate('identity.busy') : (pendingCreate.value?.blocked() ?? '')
    ),
    /** “核对当前状态”置灰的原因；可点时为空。 */
    verifyReason: computed(() =>
      busy.value ? translate('identity.busy') : (uncertain.value?.blocked() ?? '')
    ),
    // 锁里带着 ref，交给带版本草稿时要保持原样。
    gate: markRaw(gate),
    run,
    refresh,
    create,
    retryCreate,
    verifyChange,
    /** 登记一块随授权核对重读的内容。 */
    watchAccess: (section: AccessSection) => sections.push(section),
  })
}
export type IdentityPage = ReturnType<typeof useIdentityPage>
