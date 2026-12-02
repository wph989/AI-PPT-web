import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type {
  Accepted,
  TemplateMapping,
  TemplateValidation,
  TemplateValidationInput,
  TemplateVersion,
} from '@aippt/protocol/types'
import { api, ApiError, isAccessDenied, isOutcomeUnknown } from '../shared/api'
import { useBackgroundPolling } from '../shared/background-polling'
import { useUnloadGuard } from '../shared/unload-guard'

interface VersionEvents {
  /** 读到了这个版本的新状态：交给列表同步。 */
  updated(version: TemplateVersion): void
  deleted?(versionId: string): void
  /** 当前账号已读不到这个版本。 */
  denied(): void
}
type Command = {
  kind: 'mapping' | 'validation' | 'publish'
  body: TemplateMapping | TemplateValidationInput | { validationId: string }
  key: string
  etag: string
  /** 发出后结果不明：此后的拒绝不能证明原写入没有生效，保留原键继续核对。 */
  uncertain?: boolean
}
/** 后台解析或验证期间读取进度的间隔。 */
const followInterval = 3000
// 草稿来自响应式对象，结构化克隆处理不了代理：按 JSON 复制。
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/**
 * 一个模板版本的查看与操作：布局确认草稿、验证、发布，以及解析和验证期间的自动跟进。
 * 写入带修订号和幂等键；结果不明时保留原请求，先读当前状态核对，不用旧修订重复写入。
 */
export function useTemplateVersion(
  props: Readonly<{
    version: TemplateVersion
    canManage: boolean
    workspaceId?: string
    /** 模板上的其他操作（共享、停用、目录信息）还没有结束。 */
    blocked?: boolean
  }>,
  on: VersionEvents
) {
  // 页面按范围和版本给本实例设 key：范围变化会换新实例，不会中途改变。
  const { workspaceId } = props
  let active = true
  let readEpoch = 0
  const current = ref(props.version),
    mapping = ref<TemplateMapping | null>(clone(props.version.mapping)),
    validation = ref<TemplateValidation | null>(null)
  const busy = ref(false),
    error = ref(''),
    notice = ref(''),
    pending = ref<Command | null>(null),
    /** 实际预览核验正在进行或待核对；由核验面板上报。 */
    previewPending = ref(false),
    /** 自动跟进读不到进度：停下，等用户手动刷新。 */
    followFailed = ref(false)
  // 草稿的比较基准：上一次从服务端采用的布局，以及它所在的修订。
  const savedMapping = ref(JSON.stringify(props.version.mapping)),
    draftRevision = ref(props.version.revision)
  const mappingDirty = computed(() => JSON.stringify(mapping.value) !== savedMapping.value)
  const draftConflict = computed(
    () => mappingDirty.value && draftRevision.value !== current.value.revision
  )
  const editable = computed(() => ['draft', 'failed', 'validated'].includes(current.value.status))
  /** 后台正在解析或验证，页面在自动读取进度。 */
  const awaitingServer = computed(
    () => ['parsing', 'validating'].includes(current.value.status) && !followFailed.value
  )
  /** 正在写入、有待核对的操作或核验未结束：上层据此锁住切换版本、返回列表等入口。 */
  const engaged = computed(() => busy.value || !!pending.value || previewPending.value)

  /** 版本此刻被别的操作占着的原因；空串表示没有。 */
  const operationLock = computed(() => {
    if (props.blocked) return '共享、停用或目录信息里还有未完成的操作，处理完后才能操作此版本'
    if (previewPending.value) return '实际预览核验尚未结束，请先完成或核对'
    if (pending.value) return '上次操作的结果待核对，请先核对'
    return busy.value ? '正在处理，请稍候' : ''
  })
  /** 验证、发布和实际预览还要求布局没有未保存的修改。 */
  const actionLock = computed(
    () => operationLock.value || (mappingDirty.value ? '有未保存的布局修改，请先保存或放弃' : '')
  )
  const validateReason = computed(() => {
    if (actionLock.value || editable.value) return actionLock.value
    return current.value.status === 'published'
      ? '已发布的版本不需要再验证'
      : '版本正在解析或验证，完成后才能再次验证'
  })
  const publishReason = computed(() => {
    if (actionLock.value) return actionLock.value
    const { status, validationId, generationReadiness } = current.value
    if (status === 'published') return '此版本已发布'
    if (status !== 'validated' || !validationId) return '验证通过后才能发布'
    return generationReadiness.state === 'ready' ? '' : '还有待处理的问题，暂不能发布'
  })

  function adoptMapping(value: TemplateVersion) {
    mapping.value = clone(value.mapping)
    savedMapping.value = JSON.stringify(value.mapping)
    draftRevision.value = value.revision
  }
  function verify(value: TemplateVersion) {
    if (value.id !== current.value.id || value.templateId !== current.value.templateId)
      throw new Error('版本回执与当前模板不一致，请核对原请求。')
  }
  /** 采用服务端返回的版本。保留草稿时只换版本本身，未保存的布局修改留给用户处理。 */
  function update(value: TemplateVersion, keepDraft = false) {
    if (!active) return
    verify(value)
    if (value.validationId !== current.value.validationId) validation.value = null
    current.value = value
    if (!keepDraft) adoptMapping(value)
    on.updated(value)
  }
  function discardMapping() {
    adoptMapping(current.value)
    error.value = ''
  }

  const readVersion = async () =>
    (
      await api.request<TemplateVersion>(`/template-versions/${current.value.id}`, {
        schema: 'TemplateVersion',
        workspaceId,
      })
    ).data
  function failed(failure: unknown, fallback: string) {
    if (!active) return
    if (isAccessDenied(failure)) on.denied()
    error.value = failure instanceof Error ? failure.message : fallback
  }
  const idle = () =>
    active && !busy.value && !pending.value && !previewPending.value && !props.blocked
  async function readStatus(background: boolean) {
    if (busy.value || previewPending.value || props.blocked) return
    if (!active || (background && pending.value)) return
    const epoch = ++readEpoch
    const currentRead = () => active && epoch === readEpoch
    if (!background) {
      busy.value = true
      error.value = ''
      followFailed.value = false
    }
    try {
      const value = await readVersion()
      if (!currentRead()) return
      update(value, !!pending.value || mappingDirty.value)
      if (value.validationId && (!background || !awaitingServer.value)) {
        const { data } = await api.request<TemplateValidation>(
          `/template-validations/${value.validationId}`,
          { schema: 'TemplateValidation', workspaceId }
        )
        if (currentRead()) validation.value = data
      }
    } catch (failure) {
      if (!currentRead()) return
      if (background) followFailed.value = true
      failed(failure, '版本读取失败')
    } finally {
      if (!background) busy.value = false
    }
  }

  const reload = () => readStatus(false)
  const polling = useBackgroundPolling({
    nextDelay: () => (awaitingServer.value && idle() ? followInterval : null),
    read: () => readStatus(true),
  })
  // 子面板或模板管理开始写入时立即作废旧读取，即使回包时操作已结束也不能再采用。
  watch(
    [previewPending, () => props.blocked],
    ([preview, blocked]) => {
      if (preview || blocked) readEpoch++
    },
    { flush: 'sync' }
  )
  watch([awaitingServer, engaged, () => props.blocked], () => polling.schedule())
  onMounted(() => polling.schedule())

  function command(kind: Command['kind'], body: Command['body']) {
    if (engaged.value || props.blocked || !props.canManage || !active) return
    pending.value = {
      kind,
      body: clone(body),
      key: crypto.randomUUID(),
      etag: `"${kind === 'mapping' ? draftRevision.value : current.value.revision}"`,
    }
    void reconcile()
  }
  function saveMapping() {
    if (mapping.value && mappingDirty.value && !draftConflict.value && editable.value)
      command('mapping', mapping.value)
  }
  function validate() {
    if (mappingDirty.value || !editable.value) return
    if (!current.value.mappingHash) {
      error.value = '请先刷新读取当前映射摘要。'
      return
    }
    command('validation', {
      sampleSet: 'all_supported_objects',
      expectedRevision: current.value.revision,
      expectedMappingHash: current.value.mappingHash,
    })
  }
  function publish() {
    const { status, validationId, generationReadiness } = current.value
    if (mappingDirty.value || status !== 'validated' || generationReadiness.state !== 'ready')
      return
    if (validationId) command('publish', { validationId })
  }
  /** 发送待处理的操作；首次提交和“核对上次操作”走同一条路。 */
  async function reconcile() {
    const operation = pending.value
    if (busy.value || !operation || !props.canManage || props.blocked || !active) return
    readEpoch++
    busy.value = true
    error.value = ''
    try {
      const { id } = current.value
      const write = <T>(path: string, method: 'POST' | 'PATCH', schema: string) =>
        api.request<T>(`/template-versions/${id}/${path}`, {
          method,
          body: operation.body,
          etag: operation.etag,
          idempotencyKey: operation.key,
          schema,
          workspaceId,
        })
      if (operation.kind === 'validation') {
        const { data } = await write<Accepted>('validations', 'POST', 'Accepted')
        if (!active || !props.canManage) return
        pending.value = null
        notice.value = `验证已受理，任务 ${data.taskId}`
        // 受理后版本进入验证中：读回当前状态让操作随之锁定，结果由自动跟进带出。
        try {
          const latest = await readVersion()
          if (active) update(latest, mappingDirty.value)
        } catch (failure) {
          if (!active) return
          if (isAccessDenied(failure)) on.denied()
          else error.value = '验证已受理，但版本状态没有读到，请点击“刷新状态”。'
        }
        return
      }
      // 结果不明时先核对当前状态；已生效的映射或发布不再用旧修订重复写入。
      const latest = await readVersion()
      if (!active || !props.canManage) return
      verify(latest)
      const applied =
        operation.kind === 'mapping'
          ? JSON.stringify(latest.mapping) === JSON.stringify(operation.body)
          : latest.status === 'published' &&
            latest.validationId === (operation.body as { validationId: string }).validationId
      update(
        applied
          ? latest
          : (operation.kind === 'mapping'
              ? await write<TemplateVersion>('mapping', 'PATCH', 'TemplateVersion')
              : await write<TemplateVersion>('publication', 'POST', 'TemplateVersion')
            ).data
      )
      notice.value = operation.kind === 'mapping' ? '布局确认已保存，请重新验证。' : '版本已发布。'
      pending.value = null
    } catch (failure) {
      if (!active) return
      if (isAccessDenied(failure)) on.denied()
      // 超时、限流和未知请求的后续拒绝都不能证明原写入未生效，继续保留原键及正文。
      const uncertain = operation.uncertain || isOutcomeUnknown(failure)
      if (uncertain) operation.uncertain = true
      error.value = uncertain
        ? '操作结果尚未确认，请核对上次操作。'
        : failure instanceof Error
          ? failure.message
          : '操作失败'
      // 会话或权限变化时保留原请求：恢复后仍按原身份核对。
      if (!uncertain && !(failure instanceof ApiError && [401, 403].includes(failure.status)))
        pending.value = null
    } finally {
      busy.value = false
    }
  }

  async function remove() {
    if (engaged.value || props.blocked || !props.canManage || !active) return
    busy.value = true
    error.value = ''
    try {
      const latest = await readVersion()
      if (!active || !props.canManage) return
      verify(latest)
      await api.request(`/template-versions/${latest.id}`, {
        method: 'DELETE',
        etag: `"${latest.revision}"`,
        workspaceId,
      })
      if (!active) return
      on.deleted?.(latest.id)
    } catch (failure) {
      failed(failure, '删除版本失败')
    } finally {
      if (active) busy.value = false
    }
  }

  useUnloadGuard(() => mappingDirty.value || !!pending.value || previewPending.value)
  onBeforeUnmount(() => {
    active = false
  })

  return {
    current,
    mapping,
    validation,
    busy,
    error,
    notice,
    pending,
    previewPending,
    mappingDirty,
    draftConflict,
    editable,
    awaitingServer,
    engaged,
    operationLock,
    actionLock,
    validateReason,
    publishReason,
    update,
    reload,
    discardMapping,
    saveMapping,
    validate,
    publish,
    reconcile,
    remove,
  }
}
