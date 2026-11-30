import { ref, shallowRef, type ShallowRef } from 'vue'
import { ApiError, isAccessDenied, isOutcomeUnknown } from '../shared/api'

export interface WriteTexts {
  /** 写入可能已经执行，等待核对。 */
  unknown: string
  /** 手里的保存版本已经过期（412）。 */
  conflict: string
  /** 原样重发时被当前权限拒绝：原请求的结果仍然未知。 */
  denied: string
}

export type WriteOutcome<Result> =
  | { state: 'done'; result: Result }
  /** 可能已经执行：这次写入留在 pending 里。 */
  | { state: 'unknown' }
  /** 服务器明确拒绝，没有执行。 */
  | { state: 'rejected'; status: number }
  /** 另一次写入还没有结论，这一次没有发出。 */
  | { state: 'skipped' }

/**
 * 写入的发送与失败归类，模型管理各处的写入共用同一套口径。同一时间只发一次写入，失败有三种去向：
 * - 可能已经执行（网络失败、5xx、超时、限流、响应不符合协议）：这次写入留在 pending 里，unknown 为真，
 *   核对出结果之前不发新的写入。
 * - 服务器明确拒绝：放下这次写入，error 给出原因；保存版本过期（412）时用 texts.conflict。
 * - 带同一个幂等键原样重发时被权限拒绝（401/403/404）：这证明不了原请求没有执行，仍算未知，原请求继续留着。
 */
export function useGuardedWrite<Command>(texts: WriteTexts) {
  const saving = ref(false),
    unknown = ref(false),
    error = ref('')
  // 泛型下 shallowRef 的返回类型推不出具体形状，这里写明。
  const pending = shallowRef<Command | null>(null) as ShallowRef<Command | null>

  /**
   * replayable：服务器按幂等键去重的写入。结果未知时带着同一个 command 再调用一次就是核对；
   * request 每次必须发出完全相同的请求（同一个键、同一份正文）。
   */
  async function send<Result>(
    command: Command,
    request: () => Promise<Result>,
    replayable = false
  ): Promise<WriteOutcome<Result>> {
    const replaying = unknown.value
    if (saving.value || (replaying && command !== pending.value)) return { state: 'skipped' }
    saving.value = true
    error.value = ''
    pending.value = command
    try {
      const result = await request()
      unknown.value = false
      pending.value = null
      return { state: 'done', result }
    } catch (failure) {
      if (!(failure instanceof ApiError) || isOutcomeUnknown(failure)) {
        unknown.value = true
        error.value = texts.unknown
        return { state: 'unknown' }
      }
      if (replaying && replayable && isAccessDenied(failure)) {
        error.value = texts.denied
        return { state: 'unknown' }
      }
      unknown.value = false
      pending.value = null
      error.value = failure.status === 412 ? texts.conflict : failure.message
      return { state: 'rejected', status: failure.status }
    } finally {
      saving.value = false
    }
  }
  /** 读取当前保存值已经给出了结论：放下留着的那次写入。 */
  function settle() {
    unknown.value = false
    pending.value = null
  }
  return { saving, unknown, error, pending, send, settle }
}
