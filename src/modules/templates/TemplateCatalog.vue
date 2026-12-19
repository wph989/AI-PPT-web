<template>
  <section
    :class="
      cn(
        'template-catalog min-w-0',
        selectionMode ? 'space-y-5' : 'mx-auto w-full max-w-[1440px] px-6 py-7 xl:px-8 space-y-6'
      )
    "
    :aria-label="translate('navigation.templates')"
  >
    <div v-show="browsing" class="border-b border-border pb-4">
      <PageHeader
        id="template-title"
        :title="translate('templates.heading')"
        :description="
          translate(catalog.guest ? 'templates.publicDescription' : 'templates.description')
        "
      >
        <template #actions>
          <Button
            v-if="!catalog.guest"
            :aria-label="`＋ ${translate('templates.import')}`"
            :disabled="!catalog.canCreate || catalog.busy"
            :title="importTitle"
            @click="openImport"
          >
            <Upload class="size-4" aria-hidden="true" />
            <span>{{ translate('templates.import') }}</span>
          </Button>
          <Button
            v-else
            variant="outline"
            @click="
              emit('requestLogin', {
                trigger: $event.currentTarget as HTMLElement,
                intentSummary: translate('templates.loginImport'),
                preservedTopic: '',
              })
            "
          >
            <Upload class="size-4" aria-hidden="true" />
            <span>{{ translate('templates.import') }}</span>
          </Button>
        </template>
      </PageHeader>
    </div>

    <div
      v-if="catalog.guest && browsing"
      class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--status-brand-border)]/50 bg-[var(--status-brand-bg)]/60 px-4 py-2.5 text-[13px]"
    >
      <span class="font-medium text-foreground">
        {{ baseTranslate('guest.tplBannerTitle') }}
      </span>
      <span class="text-muted-foreground">
        {{ baseTranslate('guest.tplBannerMeta') }}
      </span>
    </div>

    <Alert v-if="catalog.checking" tone="info" role="status">
      {{ translate('templates.checkingAccess') }}
    </Alert>
    <Alert v-if="catalog.authorizationError" tone="error">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <span>{{ catalog.authorizationError }}</span>
        <Button variant="outline" size="sm" @click="catalog.recheck">
          {{ translate('templates.recheckAccess') }}
        </Button>
      </div>
    </Alert>

    <div
      v-show="!authorizationBlocked"
      class="template-catalog-content"
      :inert="authorizationBlocked || undefined"
    >
      <TemplateBrowser
        v-show="browsing"
        ref="browser"
        :catalog="catalog"
        :lock="versionsLock"
        :importing="!!importTrigger"
        @import="openImport"
        @preview="openPreview"
        @versions="openVersions"
        @delete="openDelete"
        @scope-change="onBrowserScopeChange"
      />
      <TemplateImportPanel
        v-if="importTrigger"
        :trigger="importTrigger"
        :workspace-id="catalog.workspaceId ?? null"
        :actions="catalog.actions"
        @close="importTrigger = null"
        @accepted="importAccepted"
      />
      <TemplateWorkspace
        v-if="previewTemplate"
        ref="previewWorkspace"
        :key="`${catalog.workspaceId ?? 'personal'}:${previewTemplate.id}`"
        :template="previewTemplate"
        :workspace-id="catalog.workspaceId"
        :can-manage="catalog.canManageTemplate(previewTemplate)"
        :actions="catalog.actions"
        @close="closePreview"
        @versions="previewVersions"
        @saved="templateSaved"
        @pending="previewBusy = $event"
        @denied="catalog.lose"
        @use-local="usePreviewLocally"
        @request-login="requestAiFromPreview"
      />
      <TemplateVersionsPanel
        v-if="selected"
        v-show="!previewTemplate"
        :key="versionsOpening"
        :template="selected"
        :workspace-id="catalog.workspaceId"
        :actions="catalog.actions"
        :can-read="catalog.canRead"
        :can-manage="catalog.canManageTemplate(selected)"
        :selection-mode="selectionMode"
        @updated="templateUpdated"
        @deleted="templateDeleted(selected?.id)"
        @locked="versionsLock = $event"
        @denied="catalog.lose"
        @preview="openPreview(selected, $event)"
        @close="closeVersions"
        @start="startFrom"
      />
      <TemplateDeleteDialog
        v-if="deleteTarget"
        :template="deleteTarget"
        :workspace-id="catalog.workspaceId"
        :can-manage="catalog.canManageTemplate(deleteTarget)"
        :trigger="deleteTrigger"
        @close="closeDelete"
        @deleted="templateDeleted"
        @denied="catalog.lose"
      />
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Upload } from '@lucide/vue'
import type { Accepted, Template } from '@aippt/protocol/types'
import type { PptistDocument } from '../editor/pptist-adapter'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import { cn } from '@/lib/utils'
import { useSession } from '../identity/session'
import { useLocale as useRootLocale } from '../i18n'
import { useWorkspaceScope } from '../shell/workspace-scope'
import { useLocale } from './messages'
import { asyncView } from '../ui/async-view'
import PageHeader from '../ui/PageHeader.vue'
import { removeTemplateEdit } from './template-edit-save'
import TemplateBrowser from './TemplateBrowser.vue'
import TemplateDeleteDialog from './TemplateDeleteDialog.vue'
import TemplateImportPanel from './TemplateImportPanel.vue'
import TemplateVersionsPanel from './TemplateVersionsPanel.vue'
import { useTemplateCatalog } from './use-template-catalog'

const props = defineProps<{
  selectionMode?: 'create' | 'change' | 'initial'
}>()
const emit = defineEmits<{
  start: [versionId: string, trigger: HTMLElement, workspaceId: string | undefined, name?: string]
  locked: [boolean]
  useLocal: [document: PptistDocument, title: string, trigger: HTMLElement | null]
  requestLogin: [
    payload: { trigger: HTMLElement | null; intentSummary: string; preservedTopic: string },
  ]
}>()

const TemplateWorkspace = asyncView(() => import('./TemplateWorkspace.vue'), {
  get label() {
    return translate('templates.detail.preview')
  },
})
const session = useSession()
const ownerId = session.me?.user.id
const { activeScope, setWorkspaceScope } = useWorkspaceScope()
const { translate: baseTranslate } = useRootLocale()
const { translate } = useLocale()

const browser = ref<InstanceType<typeof TemplateBrowser>>(),
  previewWorkspace = ref<InstanceType<typeof TemplateWorkspace>>()
const selected = ref<Template | null>(null),
  versionsOpening = ref(0),
  versionsLock = ref('')
const previewTemplate = ref<Template | null>(null),
  previewBusy = ref(false)
const importTrigger = ref<HTMLElement | null>(null)
const deleteTarget = ref<Template | null>(null),
  deleteTrigger = ref<HTMLElement | null>(null)
const browsing = computed(() => !selected.value && !previewTemplate.value)

const scopeLocked = computed(
  () => !!versionsLock.value || !!importTrigger.value || !!deleteTarget.value || previewBusy.value
)
const catalog = useTemplateCatalog({
  targetScope: () => (props.selectionMode || !session.me ? null : activeScope.value),
  locked: () => scopeLocked.value,
  discard,
})
const authorizationBlocked = computed(() => catalog.checking || !!catalog.authorizationError)

function onBrowserScopeChange(next: string) {
  if (!props.selectionMode) setWorkspaceScope(next)
}

const importTitle = computed(() => {
  if (catalog.canCreate)
    return translate(
      catalog.workspaceId ? 'templates.importTeamTitle' : 'templates.importPersonalTitle'
    )
  return catalog.workspaceId
    ? translate('templates.needTeamImportAccess')
    : translate('templates.needPersonalImportAccess')
})

function closeVersionsPanel() {
  selected.value = null
  versionsLock.value = ''
}

function discard(lost: boolean): void {
  const previewed = previewTemplate.value
  if (lost && previewed && ownerId)
    void removeTemplateEdit(ownerId, previewed.id).catch(() => {
      catalog.error = translate('templates.deleteAccessChanged')
    })
  previewTemplate.value = null
  previewBusy.value = false
  deleteTarget.value = null
  deleteTrigger.value = null
  closeVersionsPanel()
}

let listScrollTop = 0,
  listTrigger: HTMLElement | null = null
function leaveList(trigger: HTMLElement) {
  if (!browsing.value) return
  listScrollTop = window.scrollY
  listTrigger = trigger
}
function openPreview(item: Template, trigger: HTMLElement) {
  if (versionsLock.value || !catalog.canRead) return
  leaveList(trigger)
  previewTemplate.value = item
  window.scrollTo({ top: 0 })
}
function showVersions(item: Template) {
  selected.value = item
  versionsOpening.value++
}
function openVersions(item: Template, trigger: HTMLElement) {
  if (versionsLock.value || !catalog.canRead) return
  leaveList(trigger)
  showVersions(item)
}
function openDelete(item: Template, trigger: HTMLElement) {
  if (versionsLock.value || !catalog.canManageTemplate(item)) return
  deleteTarget.value = item
  deleteTrigger.value = trigger
}
function closeDelete() {
  deleteTarget.value = null
  deleteTrigger.value = null
}
function previewVersions() {
  const item = previewTemplate.value
  if (!item) return
  previewTemplate.value = null
  showVersions(item)
}
function closeVersions() {
  if (versionsLock.value) return
  closeVersionsPanel()
  void nextTick(() => {
    window.scrollTo({ top: listScrollTop })
    if (listTrigger?.isConnected) listTrigger.focus({ preventScroll: true })
    else browser.value?.focusScope()
  })
}
function closePreview(nextScope?: string) {
  previewTemplate.value = null
  closeVersions()
  if (
    nextScope &&
    (nextScope === 'personal' || session.workspaces.some((team) => team.id === nextScope))
  )
    setWorkspaceScope(nextScope)
}
function templateUpdated(value: Template) {
  catalog.replace(value)
  if (value.workspaceId !== (catalog.workspaceId ?? null)) {
    closeVersionsPanel()
    catalog.resetPage()
    void nextTick(() => browser.value?.focusScope())
    return
  }
  selected.value = value
  if (catalog.filtered) catalog.resetPage()
}
function templateDeleted(id?: string) {
  deleteTarget.value = null
  deleteTrigger.value = null
  if (id) catalog.remove(id)
  if (!id || selected.value?.id === id) closeVersionsPanel()
  if (!id || previewTemplate.value?.id === id) {
    previewTemplate.value = null
    previewBusy.value = false
  }
  catalog.notice = translate('templates.deleted')
  catalog.resetPage()
  void nextTick(() => browser.value?.focusScope())
}
function templateSaved() {
  catalog.notice = translate('templates.versionSaved')
  void catalog.load()
}
function openImport(event: MouseEvent) {
  if (catalog.canCreate && !catalog.busy) importTrigger.value = event.currentTarget as HTMLElement
}
function importAccepted(receipt: Accepted) {
  catalog.notice = translate('templates.validationAccepted').replace('{taskId}', receipt.taskId)
  void catalog.load()
}
function startFrom(versionId: string, trigger: HTMLElement) {
  emit('start', versionId, trigger, catalog.workspaceId, selected.value?.name)
}
function usePreviewLocally(document: PptistDocument, trigger: HTMLElement | null) {
  const title = previewTemplate.value?.name ?? translate('templates.detail.preview')
  emit('useLocal', JSON.parse(JSON.stringify(document)) as PptistDocument, title, trigger)
}
function requestAiFromPreview(trigger: HTMLElement | null) {
  const name = previewTemplate.value?.name ?? ''
  emit('requestLogin', {
    trigger,
    intentSummary: name
      ? `登录后可使用模板“${name}”发起 AI 智能排版并保存云端文稿。`
      : '登录后可使用所选模板发起 AI 智能创作。',
    preservedTopic: '',
  })
}

watch(scopeLocked, (value) => emit('locked', value), { flush: 'sync' })
function requestLeave(nextScope?: string) {
  if (previewWorkspace.value?.requestClose) return previewWorkspace.value.requestClose(nextScope)
  // 异步加载时引用可能指向占位组件，此时尚无草稿，直接取消预览。
  if (previewTemplate.value) closePreview()
  return true
}

defineExpose({
  requestLeave,
  requestScopeChange(next: string) {
    if (scopeLocked.value) return false
    return requestLeave(next)
  },
  previewing: () => !!previewTemplate.value,
})
</script>
