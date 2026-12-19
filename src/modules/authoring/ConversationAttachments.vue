<template>
  <section
    class="attachment-picker space-y-3"
    :aria-label="selectedLibraries ? translate('创作资料') : translate('本次消息附件')"
  >
    <div v-show="!managingSources" class="space-y-3">
      <div class="space-y-1">
        <h3 class="text-sm font-semibold text-foreground">
          {{ selectedLibraries ? translate('创作资料') : translate('本次消息附件') }}
        </h3>
      </div>

      <ul v-if="canRead && modelValue.length" class="space-y-1.5 text-xs">
        <li
          v-for="item in modelValue"
          :key="item.assetId"
          class="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/75 px-2.5 py-1.5"
        >
          <span class="truncate"
            >{{ item.title }} · {{ item.filename }} {{ translate('· 版本') }}
            {{ item.version }}</span
          >
          <Button variant="ghost" size="sm" :disabled="disabled" @click="remove(item.assetId)">{{
            translate('移除附件')
          }}</Button>
        </li>
      </ul>

      <ul
        v-if="canRead && selectedLibraries?.length"
        :aria-label="translate('已选整库范围')"
        class="space-y-1.5 text-xs"
      >
        <li
          v-for="item in selectedLibraries"
          :key="item.id"
          class="flex items-center justify-between gap-2 rounded-md border border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] px-2.5 py-1.5 text-[var(--status-brand-fg)]"
        >
          <span class="truncate">{{ item.name }} {{ translate('· 整个知识库') }}</span>
          <Button
            variant="ghost"
            size="sm"
            :disabled="disabled"
            @click="
              emit(
                'update:selectedLibraries',
                selectedLibraries.filter((entry) => entry.id !== item.id)
              )
            "
          >
            {{ translate('移除知识库') }}
          </Button>
        </li>
      </ul>

      <Button
        v-if="!initiallyOpen"
        variant="outline"
        size="sm"
        :disabled="disabled || !canRead || uploadLocked"
        @click="toggle"
      >
        {{ opened ? translate('收起附件选择') : translate('选择或上传附件') }}
      </Button>

      <div v-if="opened" class="space-y-3 pt-1">
        <div class="flex flex-wrap items-end gap-2">
          <FormField
            class="min-w-[160px] flex-1 space-y-1"
            :id="scopeSelectId"
            :label="translate('知识库范围')"
          >
            <Select
              :id="scopeSelectId"
              v-model="scope"
              :options="scopeOptions"
              size="sm"
              class="w-full"
              :disabled="busy || disabled || uploadLocked"
              @update:model-value="changeScope"
            />
          </FormField>
          <Button
            v-if="session.workspaceCursor"
            variant="ghost"
            size="sm"
            :disabled="session.busy || busy || disabled || uploadLocked"
            @click="session.moreWorkspaces"
          >
            {{ translate('加载更多团队') }}
          </Button>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            :disabled="busy || disabled || !canRead || uploadLocked"
            @click="loadLibraries()"
          >
            {{ translate('刷新知识库') }}
          </Button>
          <Button
            v-if="selectedLibraries && actions.includes('knowledge.create')"
            variant="outline"
            size="sm"
            :disabled="disabled || busy || uploadLocked"
            @click="openKnowledge"
          >
            {{ workspaceId ? translate('新建团队知识库') : translate('新建个人知识库') }}
          </Button>
        </div>

        <p v-if="!scopeChecking && !canRead" class="text-xs text-muted-foreground">
          {{ translate('当前范围缺少知识库、资料或资产读取权限，可切换其他范围。') }}
        </p>
        <p
          v-else-if="!busy && !scopeChecking && !error && !libraries.length"
          class="text-xs text-muted-foreground"
        >
          {{
            workspaceId
              ? translate('当前团队下还没有可选择的共享知识库。')
              : translate('还没有可选择的个人知识库，可新建后上传资料。')
          }}
        </p>

        <FormField class="grid gap-1.5" :id="librarySelectId" :label="translate('知识库')">
          <Select
            :id="librarySelectId"
            :model-value="libraryId || undefined"
            :options="libraryOptions"
            :placeholder="translate('请选择知识库')"
            size="sm"
            class="w-full"
            :disabled="busy || scopeChecking || disabled || uploadLocked || !canRead"
            @update:model-value="updateLibrary"
          />
        </FormField>

        <template v-if="library">
          <Checkbox
            v-if="selectedLibraries"
            class="library-scope"
            :model-value="librarySelected"
            :disabled="libraryScopeDisabled"
            @update:model-value="toggleLibrary"
          >
            {{ translate('使用整个知识库：') }}{{ library.name }}
          </Checkbox>

          <div class="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" :disabled="disabled || busy" @click="loadSources()">
              {{ translate('刷新解析状态') }}
            </Button>
            <Button
              v-if="canManage"
              variant="outline"
              size="sm"
              :disabled="disabled || uploadLocked"
              @click="openUpload"
            >
              {{ translate('上传与管理资料') }}
            </Button>
          </div>

          <ul class="space-y-1.5 text-xs">
            <li
              v-for="item in sources"
              :key="item.id"
              class="flex items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-2"
            >
              <span class="truncate">{{ item.title }} · {{ sourceNames[item.status] }}</span>
              <Button
                variant="outline"
                size="sm"
                :disabled="
                  disabled || busy || item.status !== 'available' || item.enabled === false
                "
                :title="
                  item.status !== 'available' || item.enabled === false
                    ? translate('资料可用并已启用后才能选择版本')
                    : undefined
                "
                @click="loadVersions(item)"
              >
                {{ translate('选择原件版本') }}
              </Button>
            </li>
          </ul>
          <CursorPager
            id="attachment-sources-page-size"
            :page="sourcePageIndex + 1"
            :count="sources.length"
            :total="sourceTotal"
            :size="sourceLimit"
            :has-next="!!sourceCursor"
            :disabled="disabled || busy"
            @size="resizeSources"
            @first="firstSources"
            @previous="previousSources"
            @next="nextSources"
          />
          <p v-if="!sources.length && !busy" class="text-xs text-muted-foreground">
            {{ translate('暂无资料，可先上传并完成解析。') }}
          </p>
        </template>

        <div
          v-if="versionSource"
          class="rounded-xl border border-border bg-background/75 p-3 space-y-2"
        >
          <h4 class="text-xs font-semibold text-foreground">
            {{ versionSource.title }} {{ translate('· 原件版本') }}
          </h4>
          <ul class="space-y-1.5 text-xs">
            <li
              v-for="item in versions"
              :key="item.id"
              class="flex items-center justify-between gap-2"
            >
              <span class="truncate">
                {{ translate('版本') }} {{ item.version }} · {{ item.assetName }} ·
                {{ item.state === 'ready' ? translate('解析完成') : translate('尚不可附加') }}
              </span>
              <Button
                variant="outline"
                size="sm"
                :disabled="disabled || busy || !!attachReason(item)"
                :title="attachReason(item) || undefined"
                @click="select(item)"
              >
                {{ translate('附加此版本') }}
              </Button>
            </li>
          </ul>
          <CursorPager
            id="attachment-versions-page-size"
            :page="versionPageIndex + 1"
            :count="versions.length"
            :total="versionTotal"
            :size="versionLimit"
            :has-next="!!versionCursor"
            :disabled="disabled || busy"
            @size="resizeVersions"
            @first="firstVersions"
            @previous="previousVersions"
            @next="nextVersions"
          />
        </div>

        <p v-if="error" class="text-xs text-destructive" role="alert">{{ error }}</p>
        <p v-if="busy" role="status" class="text-xs text-muted-foreground">
          {{ translate('正在读取附件…') }}
        </p>
      </div>
    </div>
    <SourceDocuments
      v-if="uploadOpen && library && !disabled"
      :key="library.id"
      :knowledge="library"
      :actions="actions"
      :can-manage="canManage"
      @close="closeUpload"
      @changed="loadSources()"
      @locked="uploadLocked = $event"
    />
    <KnowledgeEditor
      v-if="knowledgeOpen"
      :knowledge-id="null"
      :workspace-id="workspaceId"
      :actions="actions"
      @close="closeKnowledge"
      @changed="knowledgeChanged = true"
    />
  </section>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Select from '@/components/ui/Select.vue'
import CursorPager from '../ui/CursorPager.vue'

import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onMounted,
  nextTick,
  onActivated,
  onDeactivated,
  ref,
  useId,
  watch,
} from 'vue'
import type {
  KnowledgeBase,
  KnowledgeList,
  SourceDocument,
  SourceList,
  SourceVersion,
  SourceVersionList,
  Workspace,
} from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useAppendList, useCursorList } from '../shared/cursor-list'
import { useSession } from '../identity/session'
import type { ConversationAttachment } from './conversation-attachments'

const SourceDocuments = defineAsyncComponent(() => import('../knowledge/SourceDocuments.vue'))
const KnowledgeEditor = defineAsyncComponent(() => import('../knowledge/KnowledgeEditor.vue'))
const props = defineProps<{
  modelValue: ConversationAttachment[]
  disabled: boolean
  selectedLibraries?: { id: string; name: string; workspaceId?: string | null }[]
  initiallyOpen?: boolean
}>()
const emit = defineEmits<{
  'update:modelValue': [ConversationAttachment[]]
  'update:selectedLibraries': [{ id: string; name: string; workspaceId?: string | null }[]]
  locked: [boolean]
  managementOpen: [boolean]
}>()
const session = useSession(),
  ownerId = session.me?.user.id
const librarySelectId = useId(),
  scopeSelectId = useId()
const scope = ref('personal'),
  teamActions = ref<string[]>([]),
  scopeError = ref(''),
  scopeChecking = ref(false)
const workspaceId = computed(() => (scope.value === 'personal' ? null : scope.value))
const scopeOptions = computed(() => [
  {
    get label() {
      return translate('个人资料')
    },
    value: 'personal',
  },
  ...session.workspaces.map((team) => ({
    get label() {
      return translate('团队：{value1}', { value1: team.name })
    },
    value: team.id,
  })),
])
const actions = computed(() =>
  workspaceId.value ? teamActions.value : (session.me?.personalActions ?? [])
)
const canRead = computed(
  () =>
    session.me?.user.id === ownerId &&
    ['knowledge.read', 'source.read', 'asset.read'].every((action) =>
      actions.value.includes(action)
    )
)
const canManage = computed(() =>
  ['source.manage', 'asset.create', 'asset.owner'].every((action) => actions.value.includes(action))
)
const opened = ref(false),
  uploadOpen = ref(false)
const knowledgeOpen = ref(false)
const uploadLocked = ref(false)
const managingSources = computed(() => !!props.selectedLibraries && uploadOpen.value)
watch(managingSources, (opened) => emit('managementOpen', opened))
// 父模态与切库入口遵循上传区的锁定状态，避免关闭外层绕过未知请求保护。
watch(
  () => uploadLocked.value || knowledgeOpen.value,
  (locked) => emit('locked', locked)
)
let knowledgeTrigger: HTMLElement | null = null
let uploadTrigger: HTMLElement | null = null
let knowledgeChanged = false
function openKnowledge(event: Event) {
  if (
    props.disabled ||
    uploadLocked.value ||
    !canRead.value ||
    !actions.value.includes('knowledge.create')
  )
    return
  knowledgeTrigger = event.currentTarget as HTMLElement
  knowledgeOpen.value = true
}
async function closeKnowledge() {
  knowledgeOpen.value = false
  // 创建后列表读取会暂时禁用触发按钮，等待刷新结束再恢复焦点。
  if (knowledgeChanged) {
    knowledgeChanged = false
    await loadLibraries()
  }
  await nextTick()
  knowledgeTrigger?.focus()
}
const libraryId = ref('')
const library = computed(() => libraries.value.find((item) => item.id === libraryId.value))
const libraryOptions = computed(() =>
  libraries.value.map((item) => ({ label: item.name, value: item.id }))
)
const librarySelected = computed(
  () => !!library.value && !!props.selectedLibraries?.some((item) => item.id === library.value!.id)
)
const libraryScopeDisabled = computed(
  () =>
    props.disabled ||
    busy.value ||
    ((props.selectedLibraries?.length ?? 0) >= 100 && !librarySelected.value)
)
const sourceNames: Record<SourceDocument['status'], string> = {
  get processing() {
    return translate('解析中')
  },
  get available() {
    return translate('可用')
  },
  get failed() {
    return translate('解析失败')
  },
  get disabled() {
    return translate('已停用')
  },
  get deleting() {
    return translate('删除中')
  },
}
let active = true
const readable = () => active && canRead.value
const page = (cursor: string | null) => {
  const query = new URLSearchParams({ limit: '50' })
  if (cursor) query.set('cursor', cursor)
  return query
}
const {
  items: libraries,
  busy: librariesBusy,
  error: librariesError,
  reload: reloadLibraries,
  clear: clearLibraries,
} = useAppendList<KnowledgeBase>({
  canRead: readable,
  read: async (cursor) => {
    const scopeId = workspaceId.value
    const merged: KnowledgeBase[] = []
    let next: string | null = cursor ?? null
    for (let pageIdx = 0; pageIdx < 10; pageIdx += 1) {
      const { data } = await api.request<KnowledgeList>(`/knowledge-bases?${page(next)}`, {
        schema: 'KnowledgeList',
        ...(scopeId ? { workspaceId: scopeId } : {}),
      })
      merged.push(
        ...data.items.filter((item) =>
          scopeId
            ? item.visibility === 'workspace' && item.workspaceId === scopeId
            : item.visibility === 'private' && item.workspaceId === null
        )
      )
      next = data.nextCursor ?? null
      if (!next) break
    }
    return { items: merged, nextCursor: next }
  },
  key: (item) => item.id,
  get failureText() {
    return translate('附件读取失败。')
  },
})
const {
  items: sources,
  limit: sourceLimit,
  pageIndex: sourcePageIndex,
  total: sourceTotal,
  nextCursor: sourceCursor,
  busy: sourcesBusy,
  error: sourcesError,
  resetPage: reloadSources,
  restart: clearSources,
  first: firstSources,
  previous: previousSources,
  next: nextSources,
} = useCursorList<SourceDocument>({
  canRead: () => readable() && !!library.value,
  read: async (cursor, limit) => {
    const params = new URLSearchParams({ limit: String(limit) })
    if (cursor) params.set('cursor', cursor)
    return (
      await api.request<SourceList>(`/knowledge-bases/${library.value!.id}/documents?${params}`, {
        schema: 'SourceList',
        ...(library.value!.workspaceId ? { workspaceId: library.value!.workspaceId } : {}),
      })
    ).data
  },
  get failureText() {
    return translate('附件读取失败。')
  },
})
const versionSource = ref<SourceDocument | null>(null)
const {
  items: versions,
  limit: versionLimit,
  pageIndex: versionPageIndex,
  total: versionTotal,
  nextCursor: versionCursor,
  busy: versionsBusy,
  error: versionsError,
  resetPage: reloadVersions,
  restart: clearVersions,
  first: firstVersions,
  previous: previousVersions,
  next: nextVersions,
} = useCursorList<SourceVersion>({
  canRead: () => readable() && !!versionSource.value,
  read: async (cursor, limit) => {
    const params = new URLSearchParams({ limit: String(limit) })
    if (cursor) params.set('cursor', cursor)
    return (
      await api.request<SourceVersionList>(
        `/source-documents/${versionSource.value!.id}/versions?${params}`,
        {
          schema: 'SourceVersionList',
          ...(library.value?.workspaceId ? { workspaceId: library.value.workspaceId } : {}),
        }
      )
    ).data
  },
  get failureText() {
    return translate('附件读取失败。')
  },
})

function resizeSources(nextLimit: number) {
  sourceLimit.value = nextLimit
  reloadSources()
}
function resizeVersions(nextLimit: number) {
  versionLimit.value = nextLimit
  reloadVersions()
}
// 三份列表逐级依附：任何一份在读时整块暂停操作，免得读到一半又切换了上一级。
const busy = computed(() => librariesBusy.value || sourcesBusy.value || versionsBusy.value)
const error = computed(
  () => scopeError.value || librariesError.value || sourcesError.value || versionsError.value
)
let scopeRequest = 0
async function changeScope(value: string | number) {
  const next = String(value || 'personal')
  const request = ++scopeRequest
  scope.value = next
  teamActions.value = []
  scopeError.value = ''
  libraryId.value = ''
  closeVersions()
  clearSources()
  clearLibraries()
  uploadOpen.value = false
  if (next === 'personal') {
    scopeChecking.value = false
    if (opened.value) await loadLibraries()
    return
  }
  scopeChecking.value = true
  try {
    const { data } = await api.request<Workspace>(`/workspaces/${next}`, {
      workspaceId: next,
      schema: 'Workspace',
    })
    if (!active || request !== scopeRequest || scope.value !== next) return
    teamActions.value = data.actions
    scopeChecking.value = false
    if (opened.value && canRead.value) await loadLibraries()
  } catch (failure) {
    if (!active || request !== scopeRequest) return
    scopeChecking.value = false
    scopeError.value = failure instanceof Error ? failure.message : translate('团队权限读取失败。')
  }
}
function openUpload(event: Event) {
  if (props.disabled || uploadLocked.value || !canManage.value) return
  uploadTrigger = event.currentTarget as HTMLElement
  uploadOpen.value = !uploadOpen.value
}
async function closeUpload() {
  if (uploadLocked.value) return
  uploadOpen.value = false
  loadSources()
  await nextTick()
  uploadTrigger?.focus()
}
async function toggle() {
  if (props.disabled || uploadLocked.value || !canRead.value) return
  opened.value = !opened.value
  if (opened.value && !libraries.value.length) await loadLibraries()
}
async function loadLibraries() {
  if (!canRead.value || busy.value || uploadLocked.value) return
  await reloadLibraries()
}
function closeVersions() {
  versionSource.value = null
  clearVersions()
}
function updateLibrary(value: string | number) {
  libraryId.value = String(value ?? '')
  changeLibrary()
}
function changeLibrary() {
  if (uploadLocked.value) return
  closeVersions()
  clearSources()
  uploadOpen.value = false
  reloadSources()
}
function loadSources() {
  if (!library.value || !canRead.value || busy.value) return
  closeVersions()
  reloadSources()
}
function loadVersions(source: SourceDocument) {
  if (!canRead.value || busy.value) return
  clearVersions()
  versionSource.value = source
  reloadVersions()
}
/** 这个版本现在不能附加的原因；可以附加时为空。 */
function attachReason(version: SourceVersion) {
  if (props.modelValue.some((entry) => entry.assetId === version.assetId))
    return translate('已附加此版本')
  if (version.state !== 'ready') return translate('原件尚未解析完成')
  const currentTeam = library.value?.workspaceId ?? null
  // 工作台的版本会原样带入首条消息，必须与会话使用同一范围规则。
  if (props.modelValue.some((entry) => (entry.workspaceId ?? null) !== currentTeam))
    return translate('单条消息的附件须来自同一个范围')
  if (
    currentTeam &&
    props.selectedLibraries?.some((entry) => entry.workspaceId && entry.workspaceId !== currentTeam)
  )
    return translate('单条消息只能附加个人资料与同一个团队的资料')
  // 整库范围里给已附加的资料换版本不占新名额。
  const replacing =
    !!props.selectedLibraries &&
    props.modelValue.some((entry) => entry.sourceId === version.sourceId)
  return props.modelValue.length >= 20 && !replacing
    ? translate('每条消息最多附加 20 个原件版本')
    : ''
}
function select(version: SourceVersion) {
  if (
    props.disabled ||
    !canRead.value ||
    !versionSource.value ||
    version.sourceId !== versionSource.value.id ||
    attachReason(version)
  )
    return
  emit('update:modelValue', [
    // 首页来源策略对同一资料只允许一个显式版本；重新选择版本时替换旧版本，不叠加冲突范围。
    ...props.modelValue.filter(
      (item) => !props.selectedLibraries || item.sourceId !== version.sourceId
    ),
    {
      assetId: version.assetId,
      sourceVersionId: version.id,
      sourceId: version.sourceId,
      title: versionSource.value.title,
      filename: version.assetName,
      version: version.version,
      workspaceId: library.value?.workspaceId ?? null,
    },
  ])
}
function remove(assetId: string) {
  if (!props.disabled)
    emit(
      'update:modelValue',
      props.modelValue.filter((item) => item.assetId !== assetId)
    )
}
function toggleLibrary(checked: unknown) {
  if (props.disabled || !canRead.value || !library.value || !props.selectedLibraries) return
  const selected = props.selectedLibraries.filter((item) => item.id !== library.value!.id)
  if (checked === true && selected.length < 100)
    selected.push({
      id: library.value.id,
      name: library.value.name,
      workspaceId: library.value.workspaceId,
    })
  emit('update:selectedLibraries', selected)
}
onActivated(() => {
  active = true
})
onMounted(() => {
  if (props.initiallyOpen) {
    opened.value = true
    void loadLibraries()
  }
})
// 缓存停用期间不再发起读取；已读内容留着，回来时接着用。
onDeactivated(() => {
  active = false
})
onBeforeUnmount(() => {
  active = false
})
watch(canRead, (allowed) => {
  if (allowed) return
  if (!workspaceId.value || session.me?.user.id !== ownerId) opened.value = false
  uploadOpen.value = false
  closeVersions()
  clearSources()
  clearLibraries()
})
</script>
<style scoped>
.attachment-picker li {
  overflow-wrap: anywhere;
}
</style>
