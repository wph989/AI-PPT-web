import { translate } from './messages'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Template, TemplateVersion, TemplateVersionList } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api, isAccessDenied } from '../shared/api'
import { useCursorList } from '../shared/cursor-list'

interface VersionsEvents {
  updated(template: Template): void
  denied(): void
}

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
  const list = useCursorList<TemplateVersion>({
    canRead: () => props.canRead,
    keepOnFailure: (failure) => !isAccessDenied(failure),
    async read(cursor, limit) {
      try {
        const params = new URLSearchParams({ limit: String(limit) })
        if (cursor) params.set('cursor', cursor)
        return (
          await api.request<TemplateVersionList>(
            `/templates/${props.template.id}/versions?${params}`,
            { schema: 'TemplateVersionList', workspaceId: props.workspaceId }
          )
        ).data
      } catch (failure) {
        if (isAccessDenied(failure)) on.denied()
        throw failure
      }
    },
    get failureText() {
      return translate('templates.detail.versionsReadFailed')
    },
  })
  list.limit.value = 20

  const detail = ref<TemplateVersion | null>(null)

  const versionPending = ref(false),
    detailDirty = ref(false),
    lifecyclePending = ref(false),
    metadataPending = ref(false)
  const lock = computed(() => {
    if (detailDirty.value) return translate('templates.detail.resolveLayoutFirst')
    if (metadataPending.value) return translate('templates.detail.resolveCatalogFirst')
    if (lifecyclePending.value) return translate('templates.detail.resolveManagementFirst')
    return versionPending.value ? translate('templates.detail.resolveVersionFirst') : ''
  })

  async function updateVersion(value: TemplateVersion) {
    if (detail.value?.id !== value.id || value.templateId !== props.template.id) return
    list.items.value = list.items.value.map((version) =>
      version.id === value.id ? value : version
    )
    detail.value = value
    if (value.status !== 'published') return
    const { id } = props.template
    try {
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
    void list.load()
  }

  function resize(nextLimit: number) {
    list.limit.value = nextLimit
    list.resetPage()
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

  onMounted(() => void list.load())
  onBeforeUnmount(() => {
    active = false
    list.restart()
  })

  return {
    versions: list.items,
    busy: list.busy,
    error: list.error,
    limit: list.limit,
    pageIndex: list.pageIndex,
    total: list.total,
    nextCursor: list.nextCursor,
    reload: list.load,
    first: list.first,
    previous: list.previous,
    next: list.next,
    resize,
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
