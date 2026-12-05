import { translate } from './messages'
import { computed, onBeforeUnmount, onMounted, ref, toRaw, watch } from 'vue'
import type { TemplateMapping, TemplateValidation, TemplateVersion } from '@aippt/protocol/types'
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
  kind: 'mapping'
  body: TemplateMapping
  key: string
  etag: string
  /** 发出后结果不明：此后的拒绝不能证明原写入没有生效，保留原键继续核对。 */
  uncertain?: boolean
}
/** 后台解析期间读取进度的间隔。 */
const followInterval = 3000
const clone = <T>(value: T): T => structuredClone(toRaw(value))

/**
 * 一个模板版本的查看与操作：布局槽位编辑、解析状态与自动发布状态同步。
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
    /** 自动跟进读不到进度：停下，等用户手动刷新。 */
    followFailed = ref(false)
  // 草稿的比较基准：上一次从服务端采用的布局，以及它所在的修订。
  const savedMapping = ref(JSON.stringify(props.version.mapping)),
    draftRevision = ref(props.version.revision)
  const mappingDirty = computed(() => JSON.stringify(mapping.value) !== savedMapping.value)
  const draftConflict = computed(
    () => mappingDirty.value && draftRevision.value !== current.value.revision
  )
  const editable = computed(() => current.value.status !== 'validating')
  /** 后台正在解析，页面在自动读取进度。 */
  const awaitingServer = computed(
    () => ['parsing', 'validating'].includes(current.value.status) && !followFailed.value
  )
  /** 正在写入或有待核对的操作：上层据此锁住切换版本、返回列表等入口。 */
  const engaged = computed(() => busy.value || !!pending.value)

  /** 版本此刻被别的操作占着的原因；空串表示没有。 */
  const operationLock = computed(() => {
    if (props.blocked) return translate('templates.detail.versionOperationBlocked')
    if (pending.value) return translate('templates.detail.verifyPending')
    return busy.value ? translate('templates.detail.busy') : ''
  })
  const actionLock = computed(
    () =>
      operationLock.value || (mappingDirty.value ? translate('templates.detail.resolveLayout') : '')
  )

  function adoptMapping(value: TemplateVersion) {
    mapping.value = clone(value.mapping)
    savedMapping.value = JSON.stringify(value.mapping)
    draftRevision.value = value.revision
  }
  function verify(value: TemplateVersion) {
    if (value.id !== current.value.id || value.templateId !== current.value.templateId)
      throw new Error(translate('templates.detail.versionReceiptMismatch'))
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
  const idle = () => active && !busy.value && !pending.value && !props.blocked
  async function readStatus(background: boolean) {
    if (busy.value || props.blocked) return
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
      failed(failure, translate('templates.detail.versionReadFailed'))
    } finally {
      if (!background) busy.value = false
    }
  }

  const reload = () => readStatus(false)
  const polling = useBackgroundPolling({
    nextDelay: () => (awaitingServer.value && idle() ? followInterval : null),
    read: () => readStatus(true),
  })
  // 模板管理开始写入时立即作废旧读取，即使回包时操作已结束也不能再采用。
  watch(
    () => props.blocked,
    (blocked) => {
      if (blocked) readEpoch++
    },
    { flush: 'sync' }
  )
  watch([awaitingServer, engaged, () => props.blocked], () => polling.schedule())
  onMounted(() => polling.schedule())

  function saveMapping() {
    if (
      engaged.value ||
      props.blocked ||
      !props.canManage ||
      !active ||
      !mapping.value ||
      !mappingDirty.value ||
      draftConflict.value ||
      !editable.value
    )
      return
    pending.value = {
      kind: 'mapping',
      body: clone(mapping.value),
      key: crypto.randomUUID(),
      etag: `"${draftRevision.value}"`,
    }
    void reconcile()
  }
  /** 发送待处理的布局修改；首次提交和“核对上次操作”走同一条路。 */
  async function reconcile() {
    const operation = pending.value
    if (busy.value || !operation || !props.canManage || props.blocked || !active) return
    readEpoch++
    busy.value = true
    error.value = ''
    try {
      const { id } = current.value
      // 结果不明时先核对当前状态；已生效的映射不再用旧修订重复写入。
      const latest = await readVersion()
      if (!active || !props.canManage) return
      verify(latest)
      const applied = JSON.stringify(latest.mapping) === JSON.stringify(operation.body)
      update(
        applied
          ? latest
          : (
              await api.request<TemplateVersion>(`/template-versions/${id}/mapping`, {
                method: 'PATCH',
                body: operation.body,
                etag: operation.etag,
                idempotencyKey: operation.key,
                schema: 'TemplateVersion',
                workspaceId,
              })
            ).data
      )
      notice.value = translate('templates.detail.layoutSaved')
      pending.value = null
    } catch (failure) {
      if (!active) return
      if (isAccessDenied(failure)) on.denied()
      // 超时、限流和未知请求的后续拒绝都不能证明原写入未生效，继续保留原键及正文。
      const uncertain = operation.uncertain || isOutcomeUnknown(failure)
      if (uncertain) operation.uncertain = true
      error.value = uncertain
        ? translate('templates.detail.unknownResult')
        : failure instanceof Error
          ? failure.message
          : translate('templates.detail.operationFailed')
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
      failed(failure, translate('templates.detail.deleteVersionFailed'))
    } finally {
      if (active) busy.value = false
    }
  }

  useUnloadGuard(() => mappingDirty.value || !!pending.value)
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
    mappingDirty,
    draftConflict,
    editable,
    awaitingServer,
    engaged,
    operationLock,
    actionLock,
    update,
    reload,
    discardMapping,
    saveMapping,
    reconcile,
    remove,
  }
}
