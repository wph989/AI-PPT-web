import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { AiFeature, AiFeatureList, AiModel, AiModelList } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import { useWorkspaceScope } from '../shell/workspace-scope'
import { useLocale } from '../i18n'
import { useAiAccess } from './ai-access'

type Key = AiFeature['key']

// 聊天需要能挂载工具。模型目录中的所有语言模型并不都适合对话 Agent。
function supports(key: Key, model: AiModel) {
  if (!model.enabled || model.deletedAt || model.availability !== 'available') return false
  const caps = model.capabilities
  if (!caps.includes('text_input')) return false
  if (key === 'embedding' || key === 'rerank') return model.kind === key && caps.includes(key)
  return (
    model.kind === 'language' &&
    caps.includes('text_output') &&
    (key !== 'conversation' || caps.includes('tool_calling'))
  )
}

export function useModelBindings() {
  const { locale } = useLocale()
  const isEn = computed(() => locale.value === 'en-US')
  const session = useSession()
  const { currentWorkspace, activeScope } = useWorkspaceScope()
  const access = useAiAccess(
    () =>
      (activeScope.value === 'personal'
        ? session.me?.personalActions
        : currentWorkspace.value?.actions) ?? []
  )
  const scope = computed(() => (activeScope.value === 'personal' ? undefined : activeScope.value))
  const features = ref<AiFeature[]>([])
  const models = ref<AiModel[]>([])
  const drafts = ref<Record<string, string[]>>({})
  const loading = ref(false)
  const loadingMore = ref(false)
  const nextCursor = ref<string | null>(null)
  const saving = ref<Key>()
  const error = ref('')
  const saved = ref<Key>()
  const modelById = computed(() => new Map(models.value.map((model) => [model.id, model])))
  function editable(feature: AiFeature) {
    return access.owns(feature.ownerId, !!scope.value)
  }
  const choices = (key: Key) =>
    models.value.filter((model) => supports(key, model) && !drafts.value[key]?.includes(model.id))
  function dirty(feature: AiFeature) {
    const ids = drafts.value[feature.key] ?? []
    return (
      ids.length !== feature.bindings.length ||
      ids.some((id, index) => feature.bindings[index]?.modelId !== id)
    )
  }
  function reset(feature: AiFeature) {
    drafts.value[feature.key] = feature.bindings.map((b) => b.modelId)
    if (saved.value === feature.key) saved.value = undefined
  }
  const hasEdits = computed(() => features.value.some(dirty))
  let revision = 0
  async function readModels(cursor?: string) {
    const params = new URLSearchParams({ limit: '100' })
    if (cursor) params.set('cursor', cursor)
    return (
      await api.request<AiModelList>('/ai/models?' + params, {
        schema: 'AiModelList',
        workspaceId: scope.value,
      })
    ).data
  }
  async function load() {
    const token = ++revision
    features.value = []
    drafts.value = {}
    models.value = []
    nextCursor.value = null
    error.value = ''
    saving.value = saved.value = undefined
    loadingMore.value = false
    loading.value = true
    try {
      const [result, page] = await Promise.all([
        api.request<AiFeatureList>('/ai/features', {
          schema: 'AiFeatureList',
          workspaceId: scope.value,
        }),
        readModels(),
      ])
      if (token !== revision) return
      models.value = page.items
      nextCursor.value = page.nextCursor
      features.value = result.data.items
      for (const feat of features.value) reset(feat)
    } catch (failure) {
      if (token === revision)
        error.value =
          failure instanceof Error
            ? failure.message
            : isEn.value
              ? 'Could not load models.'
              : '无法读取模型配置。'
    } finally {
      if (token === revision) loading.value = false
    }
  }
  async function more() {
    const cursor = nextCursor.value
    if (!cursor || loadingMore.value) return
    const token = revision
    loadingMore.value = true
    error.value = ''
    try {
      const next = await readModels(cursor)
      if (token !== revision) return
      models.value.push(...next.items.filter((m) => !modelById.value.has(m.id)))
      nextCursor.value = next.nextCursor === cursor ? null : next.nextCursor
    } catch (failure) {
      if (token === revision)
        error.value =
          failure instanceof Error
            ? failure.message
            : isEn.value
              ? 'Could not load models.'
              : '无法读取更多模型。'
    } finally {
      if (token === revision) loadingMore.value = false
    }
  }
  async function save(feature: AiFeature) {
    if (!editable(feature) || saving.value || !dirty(feature)) return
    const key = feature.key
    const token = revision
    saving.value = key
    error.value = ''
    saved.value = undefined
    try {
      // 提交完整顺序，并以用户打开页面时看到的版本为准，不能用一次预读覆盖并发修改。
      const result = await api.request<AiFeature>('/ai/features/' + key + '/bindings', {
        method: 'PUT',
        etag: '"' + feature.revision + '"',
        schema: 'AiFeature',
        workspaceId: scope.value,
        body: { bindings: drafts.value[key]!.map((modelId, i) => ({ modelId, priority: i + 1 })) },
      })
      if (token !== revision) return
      features.value = features.value.map((f) => (f.key === key ? result.data : f))
      reset(result.data)
      saved.value = key
    } catch (failure) {
      if (token !== revision) return
      error.value =
        failure instanceof ApiError && failure.status === 412
          ? isEn.value
            ? 'Settings changed. Your edits are still here. Refresh to load the latest settings.'
            : '设置已在别处修改。已保留本页选择，请刷新后核对再保存。'
          : failure instanceof Error
            ? failure.message
            : isEn.value
              ? 'Could not save settings.'
              : '保存模型设置失败。'
    } finally {
      if (token === revision) saving.value = undefined
    }
  }
  watch([scope, () => session.me?.user.id], load, { immediate: true })
  onBeforeUnmount(() => {
    revision++
  })
  return {
    isEn,
    features,
    drafts,
    modelById,
    choices,
    editable,
    dirty,
    hasEdits,
    loading,
    loadingMore,
    nextCursor,
    saving,
    error,
    saved,
    reset,
    load,
    more,
    save,
  }
}
