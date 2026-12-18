<template>
  <WorkspacePage
    title-id="template-title"
    scene="templates"
    :detail="!browsing"
    :title="translate('templates.heading')"
    :description="
      translate(catalog.guest ? 'templates.publicDescription' : 'templates.description')
    "
    :aria-label="translate('navigation.templates')"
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
        {{ translate('templates.import') }}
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
        {{ translate('templates.import') }}
      </Button>
    </template>
    <div
      v-if="catalog.guest && browsing"
      class="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--status-brand-bg)]/65 px-4 py-2.5 text-[0.8125rem]"
    >
      <span class="font-medium text-foreground">
        {{ baseTranslate('guest.tplBannerTitle') }}
      </span>
      <span class="text-muted-foreground">
        {{ baseTranslate('guest.tplBannerMeta') }}
      </span>
    </div>
    <Alert v-if="catalog.checking" tone="info" class="mb-4" role="status">
      {{ translate('templates.checkingAccess') }}
    </Alert>
    <Alert v-if="catalog.authorizationError" tone="error" class="mb-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <span>{{ catalog.authorizationError }}</span>
        <Button variant="outline" size="sm" @click="catalog.recheck">{{
          translate('templates.recheckAccess')
        }}</Button>
      </div>
    </Alert>
    <!-- 版本区的实例一直保留：重新核对期间只隐藏旧内容，恢复后草稿和待核对的操作还在。 -->
    <div
      v-show="!authorizationBlocked"
      class="template-catalog-content"
      :inert="authorizationBlocked"
    >
      <!-- 列表留在原实例中，预览和版本区替换主区，返回后仍在原来的查询与分页位置。 -->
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
  </WorkspacePage>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Upload } from '@lucide/vue'
import type { Accepted, Template } from '@aippt/protocol/types'
import type { PptistDocument } from '../editor/pptist-adapter'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import { useSession } from '../identity/session'
import { useLocale as useRootLocale } from '../i18n'
import { useLocale } from './messages'
import { asyncView } from '../ui/async-view'
import WorkspacePage from '../ui/WorkspacePage.vue'
import { removeTemplateEdit } from './template-edit-save'
import TemplateBrowser from './TemplateBrowser.vue'
import TemplateDeleteDialog from './TemplateDeleteDialog.vue'
import TemplateImportPanel from './TemplateImportPanel.vue'
import TemplateVersionsPanel from './TemplateVersionsPanel.vue'
import { useTemplateCatalog } from './use-template-catalog'

/**
 * 模板库页面：在模板列表、某个模板的版本区和在线预览三个视图之间切换，并承接模板导入。
 * 范围与列表在 use-template-catalog；版本区和预览各自管理自己的状态，这里只决定显示哪一个、
 * 何时允许离开，以及回到列表时把滚动位置和焦点交还原处。
 */
defineProps<{
  /** 作为“使用模板创作”还是“给文稿换模板”的入口；决定版本上的主操作。 */
  selectionMode?: 'create' | 'change' | 'initial'
}>()
const emit = defineEmits<{
  start: [versionId: string, trigger: HTMLElement, workspaceId: string | undefined, name?: string]
  /** 有未保存的修改或未结束的操作：外层窗口据此先停用关闭入口。 */
  locked: [boolean]
  /** 免登录访客在本地画布试用模板。 */
  useLocal: [document: PptistDocument, title: string, trigger: HTMLElement | null]
  /** 免登录访客点击导入或 AI 基于模板生成，请求登录接续。 */
  requestLogin: [
    payload: { trigger: HTMLElement | null; intentSummary: string; preservedTopic: string },
  ]
}>()
// 在线预览带编辑画布，体积大，只在打开时加载。
const TemplateWorkspace = asyncView(() => import('./TemplateWorkspace.vue'), {
  get label() {
    return translate('templates.detail.preview')
  },
})
const ownerId = useSession().me?.user.id
const { translate: baseTranslate } = useRootLocale()
const { translate } = useLocale()

const browser = ref<InstanceType<typeof TemplateBrowser>>(),
  previewWorkspace = ref<InstanceType<typeof TemplateWorkspace>>()
/** 正在看版本的模板。每次打开版本区都换一个实例，上一次的列表和报告不会带过来。 */
const selected = ref<Template | null>(null),
  versionsOpening = ref(0),
  /** 版本区被占用的原因：未保存的布局，或未结束、待核对的操作。 */
  versionsLock = ref('')
const previewTemplate = ref<Template | null>(null),
  /** 在线预览正在保存：此时离开会被预览拒绝。 */
  previewBusy = ref(false)
/** 导入窗口的入口按钮；非空表示窗口开着。 */
const importTrigger = ref<HTMLElement | null>(null)
/** 目录直接删除确认弹窗：记录待删模板及入口按钮。 */
const deleteTarget = ref<Template | null>(null),
  deleteTrigger = ref<HTMLElement | null>(null)
const browsing = computed(() => !selected.value && !previewTemplate.value)

const catalog = useTemplateCatalog({ locked: () => !!versionsLock.value, discard })
const authorizationBlocked = computed(() => catalog.checking || !!catalog.authorizationError)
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
  // 版本区卸载后不会再上报，锁在这里一并释放。
  versionsLock.value = ''
}
/** 换了范围，或访问资格已变化：收起版本区和预览。 */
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

// 离开列表时的滚动位置和入口按钮；回到列表时交还。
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
/** 从在线预览转到同一模板的版本区。 */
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
    // 列表在此期间重读过时，原来的入口按钮已不在：把焦点交给范围选择，不让它落空。
    if (listTrigger?.isConnected) listTrigger.focus({ preventScroll: true })
    else browser.value?.focusScope()
  })
}
/** 关闭在线预览：连同它背后的版本区一起回到列表。 */
function closePreview() {
  previewTemplate.value = null
  closeVersions()
}
function templateUpdated(value: Template) {
  catalog.replace(value)
  if (value.workspaceId !== (catalog.workspaceId ?? null)) {
    // 模板已共享到别的范围或收回个人，不再属于当前列表：回到列表，把焦点交给范围选择。
    closeVersionsPanel()
    catalog.resetPage()
    void nextTick(() => browser.value?.focusScope())
    return
  }
  selected.value = value
  // 目录信息、状态或发布版本变化可能使它离开查询结果：返回列表时要看到真实的总数与第一页。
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

// 只读的在线预览不锁外层窗口：预览里未保存的调整由 requestLeave 交给预览自己确认。
watch(
  () => !!versionsLock.value || !!importTrigger.value || !!deleteTarget.value || previewBusy.value,
  (value) => emit('locked', value),
  { flush: 'sync' }
)
defineExpose({
  /** 外层要离开模板页时调用；预览里有未保存的模板编辑时由预览显示放弃确认，返回 false 表示先别离开。 */
  requestLeave: () => previewWorkspace.value?.requestClose() ?? true,
  /** 是否打开着在线预览；换模板窗口据此把 Esc 留给预览里的编辑画布。 */
  previewing: () => !!previewTemplate.value,
})
</script>
