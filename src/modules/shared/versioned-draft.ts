import { ref, shallowRef, type Ref, type ShallowRef } from 'vue'
import { ApiError, isOutcomeUnknown } from './api'

/** 同一时刻只让一个请求进行的闸门。内联编辑区与所在页面共用一把锁时，由页面提供。 */
export interface OperationGate {
  readonly busy: Ref<boolean>
  /** 占用成功返回 true；已被占用返回 false。 */
  enter(): boolean
  leave(): void
}

interface Versioned<Data> {
  data: Data
  etag: string | null
}

interface DraftTexts {
  /** 读取失败且读不出原因时的说明。 */
  readFailed: string
  /** 保存失败且读不出原因时的说明。 */
  writeFailed: string
  /** 核对后确认当前内容与发出的内容一致。 */
  confirmed?: string
  /** 版本冲突（412）。不提供时沿用服务器的说明。 */
  conflict?: string
  /** 保存结果未知。不提供时沿用失败原因。 */
  unknown?: string
}

export interface VersionedDraftOptions<Current, Sent> {
  /** 读取当前内容和它的版本。 */
  read(): Promise<Versioned<Current>>
  /** 把服务器内容放进草稿；可返回一句要显示的说明。只在首次读到或明确重置时调用。 */
  adopt(current: Current): string | void
  /** 结果未知后核对：当前内容是否就是发出的内容。 */
  matches?(sent: Sent, current: Current): boolean
  /**
   * 保留草稿的读取之后，描述服务器上的当前内容，供用户对照草稿。
   * sent 是结果未知、且与当前内容对不上的那次发送；没有待核对的发送时为 null。
   */
  describe?(current: Current, sent: Sent | null): string
  /**
   * 非首次读取时的对照处理：调用方可在此按自己的策略更新草稿（如保留未保存编辑或采纳服务器值），
   * 并返回要显示的说明。提供时取代默认的 matches/describe 分支。
   */
  reconcile?(current: Current, context: { sent: Sent | null; unknown: boolean }): string | void
  /** 共享判定之外，还须按“结果未知”冻结并核对的失败。 */
  alsoUnknown?(failure: unknown): boolean
  /** 读取失败的额外处理；返回 true 表示已经处理，不再显示错误。sent 是上一次发出、尚未确认的内容。 */
  onReadFailure?(failure: unknown, sent: Sent | null): boolean
  /** 写入被服务器明确拒绝（非结果未知）时回调；调用方可据此做版本作废或重置。 */
  onRejected?(status: number): void
  texts: DraftTexts
  /** 不提供时使用自己的闸门。 */
  gate?: OperationGate
}

/** 带版本草稿的读写状态。 */
export interface VersionedDraft<Current, Sent> {
  /** 最近一次读到的服务器内容；保存返回同一种资源时调用方可以直接更新它。 */
  current: ShallowRef<Current | null>
  etag: Ref<string | null>
  /** 草稿已经取自服务器。 */
  ready: Ref<boolean>
  busy: Ref<boolean>
  /** 写入请求进行中。只读请求不计入，不锁关闭。 */
  saving: Ref<boolean>
  unknown: Ref<boolean>
  error: Ref<string>
  notice: Ref<string>
  /** reset：丢掉草稿，以读到的内容重新开始；读到之前先作废手里的版本。返回是否读到。 */
  load(reset?: boolean): Promise<boolean>
  /**
   * 发出一次写入。content 留作结果未知时的核对依据。
   * 调用方自己判断有没有版本、是否处于结果未知（创建请求在结果未知时要用同一幂等键重发）。
   * settle 在写入确认之后、闸门释放之前执行，用于必须与这次写入连成一步的收尾。
   * 成功返回写入结果，否则返回 undefined，原因在 error 里。
   */
  submit<Result extends { etag: string | null }>(
    content: Sent | null,
    send: () => Promise<Result>,
    settle?: (result: Result) => void | Promise<void>,
    /** 无论成功、失败还是结果未知都会执行；用于清理只在本次请求里有效的内容。 */
    finish?: () => void
  ): Promise<Result | undefined>
  /** 作废在途读取与写入的回执、清空手里的内容，用于账号或权限变化后重新开始。 */
  reset(): void
}

/** 两组标识是否相同，不计顺序。 */
export const sameIds = (left: string[], right: string[]) =>
  left.toSorted().join(',') === right.toSorted().join(',')

const reasonOf = (failure: unknown, fallback: string) =>
  failure instanceof Error ? failure.message : fallback

function ownGate(): OperationGate {
  const busy = ref(false)
  return {
    busy,
    enter() {
      if (busy.value) return false
      busy.value = true
      return true
    },
    leave() {
      busy.value = false
    },
  }
}

/**
 * 带版本的编辑草稿：读取当前内容和版本，在草稿上修改，带着版本保存。草稿本身由调用方持有。
 * - 草稿只在首次读到或明确重置时取自服务器；此后的读取用于对照，不覆盖已改的内容，
 *   需要“读取即采纳”行为的调用方通过 reconcile 自行更新草稿。
 * - 版本冲突或权限变化（412/403）后手里的版本作废，读到当前内容之前不能再保存。
 * - 保存结果未知时不自动重发：标记 unknown，由调用方冻结表单；读取当前内容核对，与发出的内容一致即确认已保存。
 */
export function useVersionedDraft<Current, Sent>(
  options: VersionedDraftOptions<Current, Sent>
): VersionedDraft<Current, Sent> {
  const { texts } = options
  const gate = options.gate ?? ownGate()
  // 泛型下 shallowRef 的返回类型推不出具体形状，这里写明。
  const current = shallowRef<Current | null>(null) as ShallowRef<Current | null>,
    etag = ref<string | null>(null),
    ready = ref(false),
    saving = ref(false),
    unknown = ref(false),
    error = ref(''),
    notice = ref('')
  let sent: Sent | null = null
  // 每次 reset 递增：在途的读取或写入回来时代次不符就丢弃，避免旧身份的内容覆盖新状态。
  let generation = 0

  function reset() {
    generation++
    current.value = null
    etag.value = null
    ready.value = false
    saving.value = false
    unknown.value = false
    error.value = ''
    notice.value = ''
    sent = null
  }

  async function load(resetEtag = false) {
    if (!gate.enter()) return false
    const gen = generation
    error.value = ''
    if (resetEtag) etag.value = null
    try {
      const result = await options.read()
      if (gen !== generation) return false
      if (resetEtag || !ready.value) {
        current.value = result.data
        notice.value = options.adopt(result.data) ?? ''
        ready.value = true
      } else if (options.reconcile) {
        // 先交给调用方对照（此时 current 仍是上一次读到的内容），再换成新的服务器内容。
        notice.value =
          options.reconcile(result.data, {
            sent: unknown.value ? sent : null,
            unknown: unknown.value,
          }) ?? ''
        current.value = result.data
      } else {
        current.value = result.data
        const pending = unknown.value ? sent : null
        notice.value =
          pending !== null && options.matches?.(pending, result.data)
            ? (texts.confirmed ?? '')
            : (options.describe?.(result.data, pending) ?? '')
      }
      etag.value = result.etag
      unknown.value = false
      sent = null
      return true
    } catch (failure) {
      if (gen !== generation) return false
      if (!options.onReadFailure?.(failure, sent)) error.value = reasonOf(failure, texts.readFailed)
      return false
    } finally {
      gate.leave()
    }
  }

  async function submit<Result extends { etag: string | null }>(
    content: Sent | null,
    send: () => Promise<Result>,
    settle?: (result: Result) => void | Promise<void>,
    finish?: () => void
  ) {
    if (!gate.enter()) return undefined
    const gen = generation
    saving.value = true
    error.value = ''
    notice.value = ''
    sent = content
    try {
      let result: Result
      try {
        result = await send()
      } catch (failure) {
        if (gen !== generation) return undefined
        if (isOutcomeUnknown(failure) || options.alsoUnknown?.(failure)) {
          unknown.value = true
          error.value = texts.unknown ?? reasonOf(failure, texts.writeFailed)
        } else {
          const status = failure instanceof ApiError ? failure.status : 0
          options.onRejected?.(status)
          error.value =
            status === 412 && texts.conflict ? texts.conflict : reasonOf(failure, texts.writeFailed)
          if (status === 412 || status === 403) etag.value = null
        }
        return undefined
      }
      if (gen !== generation) return undefined
      sent = null
      unknown.value = false
      etag.value = result.etag
      saving.value = false
      try {
        await settle?.(result)
      } catch (failure) {
        // 写入已经确认；收尾失败只报收尾的问题，不能改报为“结果未知”。
        error.value = reasonOf(failure, texts.writeFailed)
      }
      return result
    } finally {
      saving.value = false
      gate.leave()
      finish?.()
    }
  }

  return {
    current,
    etag,
    ready,
    busy: gate.busy,
    saving,
    unknown,
    error,
    notice,
    load,
    submit,
    reset,
  }
}
