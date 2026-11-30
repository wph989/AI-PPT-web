<template>
  <ElConfigProvider :locale="zhCn">
    <div class="product-app">
      <ProtocolNotice />
      <main v-if="!session.ready" class="session-loading">
        <ElSkeleton :rows="4" animated />
        <p role="status">正在读取安全会话…</p>
      </main>
      <main v-else-if="!session.me" class="login-layout">
        <section class="login-card" aria-label="页序登录">
          <span class="login-brand"><AppIcon name="file" />页序</span>
          <h1>让好想法，清晰呈现。</h1>
          <p class="muted">整理资料、与 AI 协作，在同一空间完成演示文稿。</p>
          <LocalLoginForm />
          <ElButton size="large" :loading="session.busy" @click="session.login"
            >{{ session.busy ? '正在连接身份服务…' : '使用组织账号登录' }}<AppIcon name="arrow"
          /></ElButton>
          <p class="login-account-note">已开通组织账号时，也可使用组织身份服务登录。</p>
          <ElAlert
            v-if="session.error"
            :title="session.error"
            type="error"
            :closable="false"
            show-icon
          />
        </section>
        <aside class="login-visual" aria-label="创作流程">
          <h2>从资料到演示，<br />让思路顺畅流动。</h2>
          <ol class="login-workflow">
            <li>
              <AppIcon name="book" />
              <div>
                <strong>汇集你的知识</strong>
                <p>让团队资料成为内容依据。</p>
              </div>
            </li>
            <li>
              <AppIcon name="magic" />
              <div>
                <strong>与 AI 一起创作</strong>
                <p>围绕主题梳理结构与表达。</p>
              </div>
            </li>
            <li>
              <AppIcon name="layout" />
              <div>
                <strong>在画布上打磨</strong>
                <p>使用 PPTist 编辑，保存并导出 PPTX。</p>
              </div>
            </li>
          </ol>
          <span class="login-wordmark">页序 / PAGECRAFT</span>
        </aside>
      </main>
      <ApplicationShell
        v-else
        :active="activeGroup"
        :title="currentTitle"
        :groups="navigationGroups"
        :user-name="session.me.user.displayName"
        :management="managementMode"
        :can-create="!!canCreateDeck"
        :busy="session.busy"
        :editing="authoringEditing"
        @navigate="navigate"
        @intent="prefetchView"
        @create="createPresentation"
        @logout="session.logout"
      >
        <!-- 缓存随会话销毁；切换分区只隐藏容器，避免连同定时草稿一起卸载。 -->
        <section v-show="isTaskView(view)" class="design-page task-workspace">
          <PageHeader
            :title="view === 'schedules' ? '定时任务' : '任务中心'"
            :description="
              view === 'schedules'
                ? '管理定时执行规则，查看每次触发结果。'
                : '跟踪创作与处理进度，继续等待处理的任务。'
            "
          />
          <TaskCenter v-if="view === 'tasks'" @open-deck="openConversation" />
          <KeepAlive><ScheduleCenter v-if="view === 'schedules'" /></KeepAlive>
        </section>
        <section v-if="view === 'runtime'" class="design-page">
          <PageHeader
            title="平台运行"
            description="查看服务和队列，配置执行容量与运行策略。"
          /><RuntimeSettings />
        </section>
        <KeepAlive
          ><AiManagement v-if="isAiView(view)" :view="aiTab" @navigate="navigateAi"
        /></KeepAlive>
        <KeepAlive
          ><IdentitySettings
            v-if="isIdentityView(view)"
            :key="session.me.user.id"
            :view="identityTab"
            @navigate="navigateIdentity"
        /></KeepAlive>
        <WorkbenchHome
          ref="workbench"
          v-if="view === 'home'"
          @choose-import="choosePptxFile"
          @navigate="navigate"
          @open="openConversation"
          @create-blank="openCreateDeck"
        />
        <section v-if="view === 'library'" class="design-page library-page">
          <PageHeader title="我的演示文稿" description="继续创作，或管理文稿版本、归档与导出。" />
          <DeckOverview
            :key="libraryRevision"
            @downloads="navigate('downloads')"
            @open="openConversation"
            @choose-import="choosePptxFile"
          />
        </section>
        <DownloadRecords v-if="view === 'downloads'" @back="navigate('library')" />
        <KeepAlive
          ><ConversationWorkspace
            ref="conversationWorkspace"
            v-if="view === 'authoring' && conversationDeckId"
            :key="conversationDeckId"
            :deck-id="conversationDeckId"
            :save-version-request="saveVersionRequest"
            @close="navigate('library')"
            @editing="authoringEditing = $event"
        /></KeepAlive>
        <KeepAlive
          ><TemplateCatalog
            ref="templateCatalog"
            v-if="view === 'templates'"
            @start="startFromTemplate"
        /></KeepAlive>
        <KeepAlive><KnowledgeCatalog v-if="view === 'knowledge'" /></KeepAlive>
        <input
          ref="importPicker"
          class="sr-only"
          type="file"
          accept=".pptx"
          aria-label="选择导入的PPTX"
          @change="pickImport"
          @cancel="importPickerTrigger = null"
        />
        <DeckCreateDialog
          v-if="createDeckOpen"
          :key="session.me.user.id"
          :trigger="createDeckTrigger"
          :template-version-id="createTemplateVersionId"
          :template-workspace-id="createTemplateWorkspaceId"
          @close="createDeckOpen = false"
          @created="deckCreated"
        />
        <PptxImportWorkspace
          v-if="pendingImportFile"
          :file="pendingImportFile"
          :trigger="importTrigger"
          @close="pendingImportFile = null"
          @imported="cloudImportCompleted"
        />
      </ApplicationShell>
    </div>
  </ElConfigProvider>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { readLocation, writeLocation, type View } from './modules/shared/page-location'
import { useSession } from './modules/identity/session'
import ProtocolNotice from './modules/shared/ProtocolNotice.vue'
import LocalLoginForm from './modules/identity/LocalLoginForm.vue'
import WorkbenchHome from './modules/workbench/WorkbenchHome.vue'
import DeckOverview from './modules/workbench/DeckOverview.vue'
import DeckCreateDialog from './modules/workbench/DeckCreateDialog.vue'
import type { Deck } from '@aippt/protocol/types'
import { loadEditorWorkspace } from './modules/editor/load-editor-workspace'
import { asyncView } from './modules/ui/async-view'
import './modules/ui/workspace.css'
import './modules/ui/element-plus-styles'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { ElAlert, ElButton, ElConfigProvider, ElSkeleton } from 'element-plus'
import ApplicationShell, { type CreationAction } from './modules/ui/ApplicationShell.vue'
import AppIcon from './modules/ui/AppIcon.vue'
import PageHeader from './modules/ui/PageHeader.vue'
import {
  aiViewOf,
  identityViewOf,
  isAiView,
  isIdentityView,
  isTaskView,
  useAppNavigation,
} from './modules/ui/app-navigation'
// 入口只携带登录页和创作工作台；其余页面在进入时加载，并在侧栏入口获得指针或焦点时预取。
const loadTaskCenter = () => import('./modules/tasks/TaskCenter.vue')
const loadScheduleCenter = () => import('./modules/tasks/ScheduleCenter.vue')
const loadRuntimeSettings = () => import('./modules/settings/RuntimeSettings.vue')
const loadAiManagement = () => import('./modules/settings/AiManagement.vue')
const loadIdentitySettings = () => import('./modules/identity/IdentitySettings.vue')
const loadTemplateCatalog = () => import('./modules/templates/TemplateCatalog.vue')
const loadKnowledgeCatalog = () => import('./modules/knowledge/KnowledgeCatalog.vue')
const TaskCenter = asyncView(loadTaskCenter, { label: '任务中心' })
const ScheduleCenter = asyncView(loadScheduleCenter, { label: '定时任务' })
const RuntimeSettings = asyncView(loadRuntimeSettings, { label: '平台运行' })
const AiManagement = asyncView(loadAiManagement, { label: 'AI 管理' })
const IdentitySettings = asyncView(loadIdentitySettings, { label: '成员与权限' })
const TemplateCatalog = asyncView(loadTemplateCatalog, { label: '模板与布局' })
const KnowledgeCatalog = asyncView(loadKnowledgeCatalog, { label: '我的知识库' })
const DownloadRecords = asyncView(() => import('./modules/exports/DownloadRecords.vue'), {
  label: '下载记录',
})
const ConversationWorkspace = asyncView(
  () => import('./modules/authoring/ConversationWorkspace.vue'),
  { label: '文稿工作区' }
)
const pendingImportFile = shallowRef<File | null>(null)
const importTrigger = ref<HTMLElement | null>(null)
const PptxImportWorkspace = asyncView(() => import('./modules/exports/PptxImportWorkspace.vue'), {
  label: '本地 PPTX 工作区',
  onDismiss: () => {
    pendingImportFile.value = null
    importTrigger.value?.focus()
  },
})
const viewLoaders: Partial<Record<View, () => Promise<unknown>>> = {
  tasks: loadTaskCenter,
  schedules: loadScheduleCenter,
  runtime: loadRuntimeSettings,
  ai: loadAiManagement,
  'ai-policies': loadAiManagement,
  settings: loadIdentitySettings,
  'settings-users': loadIdentitySettings,
  'settings-roles': loadIdentitySettings,
  templates: loadTemplateCatalog,
  knowledge: loadKnowledgeCatalog,
}
function prefetchView(target: View) {
  // 预取失败不提示；真正进入页面时由页面自身的加载状态给出重试。
  void viewLoaders[target]?.().catch(() => {})
}
const session = useSession()
const view = ref<View>('home')
const conversationDeckId = ref<string | null>(null)
const saveVersionRequest = ref(0)
const authoringEditing = ref(false)
watch([view, conversationDeckId], ([target, deckId]) => {
  if (target === 'authoring' && deckId && session.me?.personalActions.includes('deck.edit')) {
    // 与工作区读取并行；失败由编辑区提供恢复入口，避免预加载产生未处理拒绝。
    void loadEditorWorkspace().catch(() => {})
  }
})
const importPicker = ref<HTMLInputElement>()
const importPickerTrigger = ref<HTMLElement | null>(null)
const workbench = ref<InstanceType<typeof WorkbenchHome>>()
async function createPresentation(action: CreationAction, trigger: HTMLElement) {
  if (!canCreateDeck.value) return
  if (action === 'ai') {
    await navigate('home')
    await workbench.value?.focusAiCreation()
  } else if (action === 'template') {
    await navigate('templates')
  } else if (action === 'import') {
    choosePptxFile(trigger)
  } else {
    openBlankDeck(trigger)
  }
}
function choosePptxFile(trigger: Event | HTMLElement) {
  // 本地打开不要求云端创建权限；实际上传和建稿仍由导入工作区校验授权。
  importPickerTrigger.value =
    trigger instanceof HTMLElement ? trigger : (trigger.currentTarget as HTMLElement)
  importPicker.value?.click()
}
function pickImport(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files?.[0]) startPptxImport(input.files[0], importPickerTrigger.value ?? input)
  importPickerTrigger.value = null
  input.value = ''
}
const createDeckOpen = ref(false),
  createDeckTrigger = ref<HTMLElement | null>(null)
const createTemplateVersionId = ref<string>()
const createTemplateWorkspaceId = ref<string>()
const libraryRevision = ref(0)
const templateCatalog = ref<InstanceType<typeof TemplateCatalog>>()
const conversationWorkspace = ref<InstanceType<typeof ConversationWorkspace>>()
let libraryReturn: { hash: string; state: unknown } | null = null
const canCreateDeck = computed(() => session.me?.personalActions.includes('deck.create'))
function openCreateDeck(event: Event) {
  openBlankDeck(event.currentTarget as HTMLElement)
}
function openBlankDeck(trigger: HTMLElement) {
  if (!canCreateDeck.value) return
  createTemplateVersionId.value = undefined
  createTemplateWorkspaceId.value = undefined
  createDeckTrigger.value = trigger
  createDeckOpen.value = true
}
function startFromTemplate(versionId: string, trigger: HTMLElement, workspaceId?: string) {
  if (!canCreateDeck.value) return
  createTemplateVersionId.value = versionId
  createTemplateWorkspaceId.value = workspaceId
  createDeckTrigger.value = trigger
  createDeckOpen.value = true
}
function deckCreated(deck: Deck) {
  libraryReturn = null
  libraryRevision.value++
  // 创建入口不冒充AI生成；有会话权限才打开创作，否则回到真实文稿列表。
  if (session.me?.personalActions.includes('authoring.read')) openConversation(deck.id)
  else void navigate('library')
}
function startPptxImport(file: File, trigger: HTMLElement) {
  if (!file.name.toLowerCase().endsWith('.pptx')) return
  importTrigger.value = trigger
  pendingImportFile.value = file
}
function cloudImportCompleted(deckId: string) {
  libraryReturn = null
  pendingImportFile.value = null
  libraryRevision.value++
  if (session.me?.personalActions.includes('authoring.read')) openConversation(deckId)
  else void navigate('library')
}
const {
  lastAiView,
  managementMode,
  navigationGroups,
  activeGroup,
  currentTitle,
  aiTab,
  identityTab,
} = useAppNavigation(view)
const navigateAi = (tab: string) => void navigate(aiViewOf(tab))
const navigateIdentity = (tab: string) => void navigate(identityViewOf(tab))
async function navigate(target: View) {
  // 页面仍在加载时引用指向占位组件，没有需要保护的草稿，可直接离开。
  if (
    view.value === 'authoring' &&
    target !== 'authoring' &&
    (await conversationWorkspace.value?.requestLeave?.()) === false
  )
    return
  if (
    view.value === 'templates' &&
    target !== 'templates' &&
    templateCatalog.value?.requestLeave?.() === false
  )
    return
  if (view.value === 'library' && ['authoring', 'downloads'].includes(target)) {
    // 从编辑或下载记录返回原搜索页，避免重复定位文稿；列表仍重新读取当前授权。
    libraryReturn = {
      hash: window.location.hash,
      state: {
        ...window.history.state,
        library: {
          ...window.history.state?.library,
          scrollTop: window.scrollY,
          focusDeckId: target === 'authoring' ? conversationDeckId.value : null,
          focusDownloads: target === 'downloads',
        },
      },
    }
  }
  // 离开管理中心再返回时继续原页签，保留尚未核对的模型与绑定草稿入口。
  if (target === 'ai' && !isAiView(view.value)) target = lastAiView.value
  if (target !== 'authoring') saveVersionRequest.value = 0
  authoringEditing.value = false
  view.value = target
  if (target === 'library' && libraryReturn) {
    window.history.pushState(libraryReturn.state, '', libraryReturn.hash)
  } else writeLocation(target, conversationDeckId.value)
  await nextTick()
}
function openConversation(deckId: string, saveVersion = false) {
  conversationDeckId.value = deckId
  saveVersionRequest.value = saveVersion ? Date.now() : 0
  void navigate('authoring')
}
watch(
  () => session.me?.user.id,
  (id, previous) => {
    libraryReturn = null
    const restored = id && !previous ? readLocation() : { view: 'home' as View, deckId: null }
    view.value = restored.view
    authoringEditing.value = false
    conversationDeckId.value = restored.deckId
    createDeckOpen.value = false
    importPickerTrigger.value = null
    saveVersionRequest.value = 0
    createTemplateVersionId.value = undefined
    createTemplateWorkspaceId.value = undefined
    pendingImportFile.value = null
    if (!id || previous) writeLocation('home', null, true)
  }
)
async function restoreLocation() {
  if (!session.me) return
  const location = readLocation()
  if (
    view.value === 'authoring' &&
    (location.view !== 'authoring' || location.deckId !== conversationDeckId.value) &&
    (await conversationWorkspace.value?.requestLeave?.()) === false
  ) {
    // 后退已改变地址；草稿不能安全落盘时恢复当前文稿地址，让可见页面与路由保持一致。
    writeLocation('authoring', conversationDeckId.value, true)
    return
  }
  if (
    view.value === 'templates' &&
    location.view !== 'templates' &&
    templateCatalog.value?.requestLeave?.() === false
  ) {
    // 浏览器后退与侧栏离开采用相同的草稿保护，避免隐藏仍有快捷键的原生模板画布。
    writeLocation('templates', null, true)
    return
  }
  authoringEditing.value = false
  saveVersionRequest.value = 0
  conversationDeckId.value = location.deckId
  view.value = location.view
}
watch(
  currentTitle,
  (title) => {
    document.title = `${title} - 页序`
  },
  { immediate: true }
)
onMounted(() => window.addEventListener('popstate', restoreLocation))
onBeforeUnmount(() => window.removeEventListener('popstate', restoreLocation))
onMounted(session.restore)
</script>
