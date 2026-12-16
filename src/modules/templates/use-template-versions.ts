import { translate } from './messages'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Template, TemplateVersion, TemplateVersionList } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api, isAccessDenied } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'

interface VersionsEvents {
  /** 模板本身有了新状态：例如版本发布后模板随之变为可选。 */
  updated(template: Template): void
  /** 当前账号已读不到这个模板。 */
  denied(): void
}

/**
 * 一个模板的版本区：版本列表、正在查看的版本，以及各子面板上报的占用状态。
 * 每次打开版本区都是新的实例；离开或换范围时整体丢弃，不需要逐项清理。
 */
export function useTemplateVersions(
  props: Readonly<{
    template: Template
    workspaceId?: string
    canRead: boolean
    selectionMode?: 'create' | 'change' | 'initial'
  }>,
  on: VersionsEvents
) {
  const session = useSession()
  let active = true
  const list = useAppendList<TemplateVersion>({
    canRead: () => props.canRead,
    read: async (cursor) =>
      (
        await api.request<TemplateVersionList>(
          `/templates/${props.template.id}/versions?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
          { schema: 'TemplateVersionList', workspaceId: props.workspaceId }
        )
      ).data,
    key: (version) => version.id,
    get failureText() {
      return translate('templates.detail.versionsReadFailed')
    },
    onFailure: (failure) => {
      if (isAccessDenied(failure)) on.denied()
    },
  })
  /** 正在查看报告与布局的版本。 */
  const detail = ref<TemplateVersion | null>(null)

  // 各子面板同步上报的占用状态：版本操作、未保存的布局、模板管理操作、目录信息。
  const versionPending = ref(false),
    detailDirty = ref(false),
    lifecyclePending = ref(false),
    metadataPending = ref(false)
  /** 离开版本区、换一个版本查看或打开预览之前，要先处理哪一处；空串表示没有。 */
  const lock = computed(() => {
    if (detailDirty.value) return translate('templates.detail.resolveLayoutFirst')
    if (metadataPending.value) return translate('templates.detail.resolveCatalogFirst')
    if (lifecyclePending.value) return translate('templates.detail.resolveManagementFirst')
    return versionPending.value ? translate('templates.detail.resolveVersionFirst') : ''
  })

  /** 版本详情读到了新状态：同步到列表；发布后还要读回模板，模板可能随之变为可选。 */
  async function updateVersion(value: TemplateVersion) {
    if (detail.value?.id !== value.id || value.templateId !== props.template.id) return
    list.items.value = list.items.value.map((version) =>
      version.id === value.id ? value : version
    )
    detail.value = value
    if (value.status !== 'published') return
    const { id } = props.template
    try {
      // 版本已发布不等于目录里的模板已经可选，以服务端的模板状态为准。
      const { data } = await api.request<Template>(`/templates/${id}`, {
        schema: 'Template',
        workspaceId: props.workspaceId,
      })
      if (active && props.canRead && props.template.id === id && data.id === id) on.updated(data)
    } catch (failure) {
      if (!active) return
      if (isAccessDenied(failure)) on.denied()
      else list.error.value = translate('templates.detail.publishedStateUnreadable')
    }
  }

  function removeVersion(versionId: string) {
    if (detail.value?.id === versionId) detail.value = null
    list.items.value = list.items.value.filter((version) => version.id !== versionId)
    void list.reload()
  }

  function canStart(version: TemplateVersion) {
    return (
      !!session.me?.personalActions.includes(
        props.selectionMode === 'change' ? 'deck.edit' : 'deck.create'
      ) &&
      props.canRead &&
      props.template.status === 'published' &&
      version.status === 'published' &&
      version.generationReadiness.state === 'ready'
    )
  }
  /** “使用此版本”的说明：置灰时分别指出待处理的操作、模板或版本的状态、缺少的权限。 */
  function startTitle(version: TemplateVersion) {
    if (lock.value) return lock.value
    const change = props.selectionMode === 'change'
    if (canStart(version))
      return change
        ? translate('templates.detail.selectExactVersion')
        : translate('templates.detail.createExactVersion')
    if (props.template.status !== 'published')
      return props.template.status === 'inactive'
        ? translate('templates.detail.inactiveCreation')
        : translate('templates.detail.unpublishedTemplate')
    if (version.status !== 'published') return translate('templates.detail.unpublishedVersion')
    if (version.generationReadiness.state !== 'ready')
      return translate('templates.detail.generationBlocked')
    return change
      ? translate('templates.detail.editDeckPermission')
      : translate('templates.detail.createDeckPermission')
  }

  onMounted(() => void list.reload())
  onBeforeUnmount(() => {
    active = false
    list.clear()
  })

  return {
    versions: list.items,
    busy: list.busy,
    error: list.error,
    hasMore: computed(() => !!list.nextCursor.value),
    /** 重读版本列表；正在查看的版本保持打开。 */
    reload: list.reload,
    more: list.more,
    detail,
    versionPending,
    detailDirty,
    lifecyclePending,
    metadataPending,
    lock,
    updateVersion,
    removeVersion,
    canStart,
    startTitle,
  }
}
