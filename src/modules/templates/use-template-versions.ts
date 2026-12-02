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
    selectionMode?: 'create' | 'change'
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
    failureText: '模板版本读取失败',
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
    if (detailDirty.value) return '请先保存或放弃布局修改'
    if (metadataPending.value) return '请先保存或撤销目录信息，或核对目录保存结果'
    if (lifecyclePending.value) return '请先等模板管理操作完成，或核对原模板操作'
    return versionPending.value ? '请先等版本操作完成，或核对上次操作' : ''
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
      else list.error.value = '版本已发布，但模板状态读取失败，请刷新列表后重新查看版本。'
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
    if (canStart(version)) return change ? '为当前文稿选择此确切版本' : '使用此确切版本起稿'
    if (props.template.status !== 'published')
      return props.template.status === 'inactive'
        ? '模板已停用，不能用于创作'
        : '模板还没有发布，不能用于创作'
    if (version.status !== 'published') return '只有已发布的版本可以用于创作'
    if (version.generationReadiness.state !== 'ready')
      return '此版本还有待处理的问题，暂不能用于生成'
    return change ? '需要文稿编辑权限' : '需要文稿创建权限'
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
