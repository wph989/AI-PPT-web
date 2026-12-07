import { translate } from './messages'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch, type Ref } from 'vue'
import { useSession } from '../identity/session'
import { api, isAccessDenied } from '../shared/api'
import { useVersionedDraft, type VersionedDraft } from '../shared/versioned-draft'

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
  noun: string | (() => string)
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
 *
 * 读—改—存的状态机统一由 useVersionedDraft 承担，本函数把它适配成“持有可编辑草稿”的形态：
 * 在 reconcile 里按设置语义更新草稿，在 submit 里带上版本号、处理 412/403 与密钥清理。
 */
export function useVersionedSetting<Data extends { revision: number }, Draft extends Values>(
  options: VersionedSettingOptions<Data, Draft>
): VersionedSetting<Data, Draft> {
  const session = useSession()
  const noun = computed(() => (typeof options.noun === 'function' ? options.noun() : options.noun))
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

  const draft = ref(null) as Ref<Draft | null>,
    comparing = ref(false)

  const readable = computed(() => options.canRead())
  const manageable = computed(() => options.canRead() && options.canManage())
  // 权限被收回或资源不可见：丢掉草稿与已读内容，等下一次读取从头开始。
  function clearContent() {
    core.reset()
    draft.value = null
    comparing.value = false
  }
  // 内核读—改—存状态机；显式类型标注避免 current/dirty/reconcile 之间的循环推断。
  const core: VersionedDraft<Data, Draft> = useVersionedDraft<Data, Draft>({
    read: () => api.request<Data>(options.path, { schema: options.schema }),
    adopt(data) {
      // 首次读到：草稿直接取自服务器。
      draft.value = options.values(data)
      comparing.value = false
    },
    reconcile(data, context) {
      const values = options.values(data)
      const edited = dirty.value
      const confirmed = context.unknown && !!context.sent && same(values, context.sent)
      // 草稿与读到的值不同、且这份草稿是用户改出来的或刚被拒绝过：保留草稿，让用户对照后再存。
      const kept =
        !!draft.value && !confirmed && !same(draft.value, values) && (context.unknown || edited)
      if (!kept) draft.value = values
      comparing.value = kept
      return confirmed
        ? translate('已核对：当前{value1}与发送内容一致。', { value1: noun.value })
        : context.unknown && !context.sent
          ? texts.unverified
          : context.unknown
            ? translate(
                '当前{value1}与上次发送的内容不一致，草稿已保留。请比较当前保存值后再保存。',
                {
                  value1: noun.value,
                }
              )
            : kept
              ? translate('已读取当前{value1}，草稿已保留。请比较当前保存值后再保存。', {
                  value1: noun.value,
                })
              : ''
    },
    onRejected(status) {
      if (status === 401 || status === 403 || status === 404) clearContent()
      else if (status === 412) comparing.value = true
    },
    onReadFailure(failure) {
      if (isAccessDenied(failure)) clearContent()
      return false
    },
    texts: {
      get readFailed() {
        return translate('{value1}读取失败，请重试。', { value1: noun.value })
      },
      get writeFailed() {
        return translate('{value1}保存失败', { value1: noun.value })
      },
      get conflict() {
        return texts.conflict
      },
      get unknown() {
        return texts.unknown
      },
    },
  })

  const current = computed(() => (core.current.value ? options.values(core.current.value) : null))
  const dirty = computed(
    () => !!draft.value && !!current.value && !same(draft.value, current.value)
  )

  const editable = computed(
    () => manageable.value && !core.busy.value && !!core.etag.value && !core.unknown.value
  )

  async function load(manual = false) {
    if (!readable.value || core.busy.value) return
    // 手动读取即使草稿没有改动，也给出“已读取”的说明。
    await core.load()
    if (manual && !core.notice.value)
      core.notice.value = translate('已读取当前{value1}。', { value1: noun.value })
    if (core.current.value && !core.etag.value)
      core.error.value = translate('{value1}缺少保存版本，请重新读取后再修改。', {
        value1: noun.value,
      })
  }

  async function save() {
    const editing = draft.value
    if (!editable.value || !core.etag.value || !editing) return
    core.error.value = ''
    core.notice.value = ''
    const problem = options.check?.(editing) ?? ''
    if (problem) {
      core.error.value = problem
      return
    }
    await core.submit(
      // null 明确表示不能从读取结果确认（如脱敏密钥），不能回退成随后会被清空的草稿。
      options.remember ? options.remember(editing) : { ...editing },
      () =>
        api.request<Data>(options.path, {
          method: 'PATCH',
          body: options.body ? options.body(editing) : { ...editing },
          etag: core.etag.value!,
          schema: options.schema,
        }),
      (result) => {
        core.current.value = result.data
        draft.value = options.values(result.data)
        comparing.value = false
        core.notice.value = options.savedText
      },
      () => {
        if (draft.value) options.settled?.(draft.value)
      }
    )
  }

  // 逐项比较：会话只是被重新读取、账号和权限没变时，不能清掉正在编辑的草稿。
  watch(
    [() => session.me?.user.id, readable, manageable],
    () => {
      clearContent()
      if (readable.value) void load()
    },
    { flush: 'sync' }
  )
  onMounted(() => void load())
  onBeforeUnmount(clearContent)

  return reactive({
    noun,
    data: core.current,
    draft,
    current,
    etag: core.etag,
    busy: core.busy,
    saving: core.saving,
    unknown: core.unknown,
    comparing,
    notice: core.notice,
    error: core.error,
    readable,
    manageable,
    dirty,
    editable,
    reload: () => load(true),
    save,
  }) as unknown as VersionedSetting<Data, Draft>
}
