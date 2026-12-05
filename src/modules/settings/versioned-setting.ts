import { translate } from './messages'
import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  watch,
  type Ref,
} from 'vue'
import { useSession } from '../identity/session'
import { api, ApiError, isOutcomeUnknown, isAccessDenied } from '../shared/api'

/** 可编辑的值：只有一层的普通对象，逐项比较即可判断是否相同。 */
type Values = Record<string, unknown>

interface SettingTexts {
  /** 别人先保存了，版本对不上。 */
  conflict: string
  /** 保存请求已发出，但不知道有没有执行。 */
  unknown: string
  /** 核对时无从比较发送内容（例如密钥不回显）。 */
  unverified: string
}

export interface VersionedSettingOptions<Data extends { revision: number }, Draft extends Values> {
  path: string
  schema: string
  /** 提示里对这项设置的称呼，例如“保留期限”。 */
  noun: string
  canRead(): boolean
  canManage(): boolean
  /** 服务器数据里可编辑的那部分；每次调用都返回新对象。 */
  values(data: Data): Draft
  /** 提交前检查，返回要显示的问题；没有问题返回空串。 */
  check?(draft: Draft): string
  /** 请求体，默认提交整份草稿。 */
  body?(draft: Draft): unknown
  /** 结果未知时留作核对依据的内容；返回 null 表示这次发送的内容无法从读取结果确认。默认记下整份草稿。 */
  remember?(draft: Draft): Draft | null
  /** 保存请求结束后（无论成败）调用，例如清掉只应存在于本次请求里的密钥。 */
  settled?(draft: Draft): void
  savedText: string
  texts?: Partial<SettingTexts>
}

export interface VersionedSetting<Data extends { revision: number }, Draft extends Values> {
  readonly noun: string
  /** 服务器上当前保存的内容；还没读到时为 null。 */
  readonly data: Data | null
  /** 正在编辑的值，直接在上面修改。 */
  readonly draft: Draft | null
  /** 当前保存的值，与草稿同一种形状。 */
  readonly current: Draft | null
  readonly etag: string | null
  readonly busy: boolean
  readonly saving: boolean
  /** 保存请求已发出、结果未知：核对之前不能再改再存。 */
  readonly unknown: boolean
  /** 草稿与读到的保存值不同，等用户对照后再保存。 */
  readonly comparing: boolean
  readonly notice: string
  readonly error: string
  readonly readable: boolean
  readonly manageable: boolean
  readonly dirty: boolean
  /** 此刻可以修改并保存：有管理权限、手里有保存版本、没有在途请求、没有待核对的写入。 */
  readonly editable: boolean
  /** 用户主动读取当前值；结果未知时就是核对。 */
  reload(): Promise<void>
  save(): Promise<void>
}

const same = (left: Values, right: Values) =>
  Object.keys(left).every((key) => left[key] === right[key])

/**
 * 带版本的单项设置：读取当前值和保存版本，在草稿上修改，带着版本保存。
 * - 别人先保存了：草稿保留，读取当前值后对照着改，不覆盖别人的修改。
 * - 保存结果未知：不自动重发，先读取当前值核对；与发出的内容一致即确认已保存。
 * - 重新读取不覆盖没保存的草稿。
 * - 账号或权限变化、组件卸载：作废在途请求，丢掉上一个身份读到的内容和草稿。
 * 须在组件 setup 中调用；挂载时自动读取一次。
 */
export function useVersionedSetting<Data extends { revision: number }, Draft extends Values>(
  options: VersionedSettingOptions<Data, Draft>
): VersionedSetting<Data, Draft> {
  const session = useSession()
  const noun = computed(() => options.noun)
  const texts: SettingTexts = {
    get conflict() {
      return (
        options.texts?.conflict ??
        translate('{value1}已被更新，草稿已保留。请读取当前值后比较。', { value1: noun.value })
      )
    },
    get unknown() {
      return (
        options.texts?.unknown ??
        translate('{value1}保存结果尚未确认，请先核对，草稿已保留。', { value1: noun.value })
      )
    },
    get unverified() {
      return (
        options.texts?.unverified ??
        translate('已读取当前{value1}，但无法据此确认上次保存是否成功。', { value1: noun.value })
      )
    },
  }
  const data = shallowRef<Data | null>(null),
    draft = ref(null) as Ref<Draft | null>,
    etag = ref<string | null>(null),
    busy = ref(false),
    saving = ref(false),
    unknown = ref(false),
    comparing = ref(false),
    notice = ref(''),
    error = ref('')
  let generation = 0
  let sent: Draft | null = null

  const readable = computed(() => options.canRead())
  const manageable = computed(() => options.canRead() && options.canManage())
  const current = computed(() => (data.value ? options.values(data.value) : null))
  const dirty = computed(
    () => !!draft.value && !!current.value && !same(draft.value, current.value)
  )
  const editable = computed(() => manageable.value && !busy.value && !!etag.value && !unknown.value)

  function reset() {
    generation++
    data.value = null
    draft.value = null
    etag.value = null
    busy.value = false
    saving.value = false
    unknown.value = false
    comparing.value = false
    notice.value = ''
    error.value = ''
    sent = null
  }
  /** manual：用户主动点的读取，没有别的可说时也给一句“已读取”。 */
  async function load(manual = false) {
    if (!readable.value || busy.value) return
    const request = generation
    // 读到新值之后“有没有改过”的含义就变了，须在发请求前记下。
    const edited = dirty.value
    busy.value = true
    error.value = ''
    try {
      const result = await api.request<Data>(options.path, { schema: options.schema })
      if (request !== generation || !readable.value) return
      const values = options.values(result.data)
      const reconciling = unknown.value
      const confirmed = reconciling && !!sent && same(values, sent)
      // 草稿与读到的值不同、且这份草稿是用户改出来的或刚被拒绝过：保留草稿，让用户对照后再存。
      const kept =
        !!draft.value &&
        !confirmed &&
        !same(draft.value, values) &&
        (reconciling || comparing.value || edited)
      data.value = result.data
      etag.value = result.etag
      if (!kept) draft.value = values
      comparing.value = kept
      notice.value = confirmed
        ? translate('已核对：当前{value1}与发送内容一致。', { value1: noun.value })
        : reconciling && !sent
          ? texts.unverified
          : reconciling
            ? translate(
                '当前{value1}与上次发送的内容不一致，草稿已保留。请比较当前保存值后再保存。',
                { value1: noun.value }
              )
            : kept
              ? translate('已读取当前{value1}，草稿已保留。请比较当前保存值后再保存。', {
                  value1: noun.value,
                })
              : manual
                ? translate('已读取当前{value1}。', { value1: noun.value })
                : ''
      unknown.value = false
      sent = null
      if (!result.etag)
        error.value = translate('{value1}缺少保存版本，请重新读取后再修改。', {
          value1: noun.value,
        })
    } catch (failure) {
      if (request !== generation) return
      // 权限被收回或设置已不存在：不能继续展示先前读到的内容。
      if (isAccessDenied(failure)) reset()
      error.value =
        failure instanceof Error
          ? failure.message
          : translate('{value1}读取失败，请重试。', { value1: noun.value })
    } finally {
      if (request === generation) busy.value = false
    }
  }
  async function save() {
    const editing = draft.value
    if (!editable.value || !etag.value || !editing) return
    error.value = ''
    notice.value = ''
    const problem = options.check?.(editing) ?? ''
    if (problem) {
      error.value = problem
      return
    }
    const request = generation
    busy.value = true
    saving.value = true
    sent = options.remember ? options.remember(editing) : { ...editing }
    try {
      const result = await api.request<Data>(options.path, {
        method: 'PATCH',
        body: options.body ? options.body(editing) : { ...editing },
        etag: etag.value,
        schema: options.schema,
      })
      if (request !== generation || !manageable.value) return
      data.value = result.data
      draft.value = options.values(result.data)
      etag.value = result.etag
      comparing.value = false
      sent = null
      notice.value = options.savedText
    } catch (failure) {
      if (request !== generation) return
      if (isAccessDenied(failure)) {
        reset()
        error.value = failure.message
      } else if (isOutcomeUnknown(failure)) {
        // 写入可能已经执行而响应丢失：只读取当前值核对，不自动重发，也不用旧版本盲目覆盖别人的修改。
        unknown.value = true
        error.value = texts.unknown
      } else {
        sent = null
        if (failure instanceof ApiError && failure.status === 412) {
          // 手里的版本已经过期：读到当前值之前不能再保存。
          etag.value = null
          comparing.value = true
          error.value = texts.conflict
        } else
          error.value =
            failure instanceof Error
              ? failure.message
              : translate('{value1}保存失败', { value1: noun.value })
      }
    } finally {
      if (request === generation) {
        if (draft.value) options.settled?.(draft.value)
        busy.value = false
        saving.value = false
      }
    }
  }
  // 逐项比较：会话只是被重新读取、账号和权限没变时，不能清掉正在编辑的草稿。
  watch(
    [() => session.me?.user.id, readable, manageable],
    () => {
      reset()
      if (readable.value) void load()
    },
    { flush: 'sync' }
  )
  onMounted(() => void load())
  onBeforeUnmount(reset)

  return reactive({
    noun,
    data,
    draft,
    current,
    etag,
    busy,
    saving,
    unknown,
    comparing,
    notice,
    error,
    readable,
    manageable,
    dirty,
    editable,
    reload: () => load(true),
    save,
  }) as unknown as VersionedSetting<Data, Draft>
}
