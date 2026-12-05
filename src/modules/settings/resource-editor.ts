import { translate } from './messages'
import { computed, onBeforeUnmount, ref, shallowRef, type ShallowRef } from 'vue'
import { useUnloadGuard } from '../shared/unload-guard'
import { useGuardedWrite, type WriteTexts } from './guarded-write'

interface Saved<Resource> {
  data: Resource
  etag: string | null
}

export interface ResourceEditorOptions<Resource, Command> {
  /** 提示里对资源的称呼，例如“供应商”。 */
  noun: string
  /** 读取当前保存值；新建时还没有可读的对象，返回 null。held 是结果未知、等待核对的那次写入。 */
  read(held: Command | null): Promise<Saved<Resource>> | null
  /** 第一次读到保存值：据此建立草稿。 */
  adopt(resource: Resource): void
  /** 再次读到保存值、草稿保留：返回要显示的说明。可用 held 比较保存值与发出的内容。 */
  reread(resource: Resource, held: Command | null): string
  /** 每次读到保存值之后；first 表示这次建立了草稿。 */
  loaded?(resource: Resource, first: boolean): void
  /** 子面板里另有写入在进行或待核对：期间本编辑器不读、不写、不能关。 */
  occupied?(): boolean
  texts: Pick<WriteTexts, 'unknown' | 'conflict'> & { denied?: string }
  close(): void
}

/**
 * 带版本资源的编辑流程：读取保存值和保存版本，在草稿上修改，带着版本写回。
 * - 重新读取不覆盖草稿，只换掉保存值，让用户对照后再存。
 * - 写入结果未知：创建带着同一个幂等键原样重发来核对；其余写入读取当前保存值核对。核对之前不发新的写入，也不能关。
 * - 版本过期、会话或权限有变：作废手里的版本，读到当前值之后才能再保存。
 * 须在组件 setup 中调用；首次读取由调用方在挂载后发起。
 */
export function useResourceEditor<Resource, Command extends { kind: string }>(
  options: ResourceEditorOptions<Resource, Command>
) {
  // 转发 getter 保留语言响应性，展开对象会把当前翻译固化到整个编辑会话。
  const writes = useGuardedWrite<Command>({
    get unknown() {
      return options.texts.unknown
    },
    get conflict() {
      return options.texts.conflict
    },
    get denied() {
      return options.texts.denied ?? options.texts.unknown
    },
  })
  const { saving, unknown, error, pending } = writes
  // 泛型下 shallowRef 的返回类型推不出具体形状，这里写明。
  const current = shallowRef<Resource | null>(null) as ShallowRef<Resource | null>,
    etag = ref<string | null>(null),
    busy = ref(false),
    notice = ref('')
  let replay: (() => Promise<void>) | null = null
  let disposed = false

  const occupied = () => options.occupied?.() ?? false
  /** 表单和操作此刻不可用：有请求在途、有结果待核对，或子面板占用。 */
  const locked = computed(() => busy.value || unknown.value || occupied())
  /** 不能关闭、离开页面前要询问：写入在途或结果待核对。读取是只读请求，不拦。 */
  const guarded = computed(() => saving.value || unknown.value || occupied())
  const recoverLabel = computed(() =>
    unknown.value
      ? pending.value?.kind === 'create'
        ? translate('核对创建结果')
        : translate('核对变更结果')
      : translate('读取当前{value1}并保留草稿', { value1: options.noun })
  )

  async function load(initial = false) {
    if (busy.value || occupied()) return
    const reading = options.read(pending.value)
    if (!reading) return
    busy.value = true
    error.value = ''
    try {
      const saved = await reading
      if (disposed) return
      // 首次读取失败后还没有草稿：第一次成功的重试同样从保存值建立草稿。
      const first = initial || current.value === null
      const held = pending.value
      current.value = saved.data
      etag.value = saved.etag
      if (first) options.adopt(saved.data)
      else notice.value = options.reread(saved.data, held)
      writes.settle()
      replay = null
      options.loaded?.(saved.data, first)
    } catch (failure) {
      if (!disposed)
        error.value =
          failure instanceof Error
            ? failure.message
            : translate('{value1}读取失败', { value1: options.noun })
    } finally {
      busy.value = false
    }
  }
  /**
   * 发出一次写入，成功后调用 done。
   * replayable：服务器按幂等键去重的写入（创建）。结果未知时“核对”就是原样重发，request 每次必须发出完全相同的请求。
   */
  async function write<Result>(
    command: Command,
    request: () => Promise<Saved<Result>>,
    done: (saved: Saved<Result>) => void,
    replayable = false
  ) {
    if (busy.value || occupied() || (unknown.value && command !== pending.value)) return
    busy.value = true
    if (!unknown.value) notice.value = ''
    const outcome = await writes.send(command, request, replayable)
    busy.value = false
    replay =
      outcome.state === 'unknown' && replayable ? () => write(command, request, done, true) : null
    if (disposed) return
    if (outcome.state === 'done') done(outcome.result)
    // 会话或权限有变、版本过期：手里的保存版本不能再用。
    else if (outcome.state === 'rejected' && [401, 403, 412].includes(outcome.status))
      etag.value = null
  }
  /** 结果未知时核对；否则读取当前保存值，草稿保留。 */
  async function recover() {
    if (busy.value) return
    if (unknown.value && replay) await replay()
    else await load()
  }
  function close() {
    if (!guarded.value) options.close()
  }
  /** 写入的回执或子面板带回了新的保存值：换上它和它的版本，草稿由调用方决定要不要跟着换。 */
  function replace(resource: Resource, version: string | null) {
    current.value = resource
    etag.value = version
  }
  useUnloadGuard(() => guarded.value)
  onBeforeUnmount(() => {
    disposed = true
    writes.settle()
    replay = null
  })

  return {
    current,
    etag,
    busy,
    saving,
    unknown,
    error,
    notice,
    locked,
    guarded,
    recoverLabel,
    load,
    write,
    recover,
    close,
    replace,
  }
}
