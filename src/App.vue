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
        :can-tasks="!!canTasks"
        :busy="session.busy"
        :editing="authoringEditing"
        @navigate="navigate"
        @create="openCreationChoices"
        @logout="session.logout"
      >
        <!-- 缓存随会话销毁；切换分区只隐藏容器，避免连同定时草稿一起卸载。 -->
        <section v-show="taskViews.includes(view)" class="design-page task-workspace">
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
          ><AiManagement v-if="aiViews.includes(view)" :view="aiTab" @navigate="navigateAi"
        /></KeepAlive>
        <KeepAlive
          ><IdentitySettings
            v-if="identityViews.includes(view)"
            :key="session.me.user.id"
            :view="identityTab"
            @navigate="navigateIdentity"
        /></KeepAlive>
        <WorkbenchHome
          ref="workbench"
          v-if="view === 'home'"
          @import-file="startPptxImport"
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
            @import-file="startPptxImport"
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
        <ElDialog
          v-model="createChoiceOpen"
          title="新建演示文稿"
          width="640px"
          align-center
          :close-on-click-modal="false"
          class="creation-choice-dialog"
          destroy-on-close
        >
          <p class="muted">选择最适合当前内容的起点。</p>
          <div class="creation-choices">
            <ElButton @click="startAiCreation"
              ><AppIcon name="magic" /><span
                ><strong>AI 创作</strong><small>输入主题，结合资料梳理并生成内容</small></span
              ><AppIcon name="arrow"
            /></ElButton>
            <ElButton @click="chooseBlank"
              ><AppIcon name="file" /><span
                ><strong>空白文稿</strong><small>直接进入 PPTist，从空白画布开始</small></span
              ><AppIcon name="arrow"
            /></ElButton>
            <ElButton @click="chooseImport"
              ><AppIcon name="upload" /><span
                ><strong>导入 PPTX</strong><small>继续编辑已有的演示文稿</small></span
              ><AppIcon name="arrow"
            /></ElButton>
            <ElButton @click="chooseTemplate"
              ><AppIcon name="layout" /><span
                ><strong>使用模板</strong><small>从个人或团队模板中选择</small></span
              ><AppIcon name="arrow"
            /></ElButton>
          </div>
        </ElDialog>
        <input
          ref="importPicker"
          class="sr-only"
          type="file"
          accept=".pptx"
          aria-label="选择导入的PPTX"
          @change="pickImport"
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
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue'
import { readLocation, writeLocation, type View } from './modules/shared/page-location'
import { useSession } from './modules/identity/session'
import ProtocolNotice from './modules/shared/ProtocolNotice.vue'
import IdentitySettings from './modules/identity/IdentitySettings.vue'
import LocalLoginForm from './modules/identity/LocalLoginForm.vue'
import TaskCenter from './modules/tasks/TaskCenter.vue'
import RuntimeSettings from './modules/settings/RuntimeSettings.vue'
import ScheduleCenter from './modules/tasks/ScheduleCenter.vue'
import AiManagement from './modules/settings/AiManagement.vue'
import WorkbenchHome from './modules/workbench/WorkbenchHome.vue'
import DeckOverview from './modules/workbench/DeckOverview.vue'
import DownloadRecords from './modules/exports/DownloadRecords.vue'
import DeckCreateDialog from './modules/workbench/DeckCreateDialog.vue'
import type { Deck } from '@aippt/protocol/types'
import { loadEditorWorkspace } from './modules/editor/load-editor-workspace'
const TemplateCatalog = defineAsyncComponent(
  () => import('./modules/templates/TemplateCatalog.vue')
)
const KnowledgeCatalog = defineAsyncComponent(
  () => import('./modules/knowledge/KnowledgeCatalog.vue')
)
const ConversationWorkspace = defineAsyncComponent(
  () => import('./modules/authoring/ConversationWorkspace.vue')
)
import './modules/ui/workspace.css'
import 'element-plus/theme-chalk/index.css'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { ElAlert, ElButton, ElConfigProvider, ElDialog, ElSkeleton } from 'element-plus'
import ApplicationShell, { type NavigationGroup } from './modules/ui/ApplicationShell.vue'
import AppIcon from './modules/ui/AppIcon.vue'
import PageHeader from './modules/ui/PageHeader.vue'
const PptxImportWorkspace = defineAsyncComponent(
  () => import('./modules/exports/PptxImportWorkspace.vue')
)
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
const createChoiceOpen = ref(false)
const creationTrigger = ref<HTMLElement | null>(null)
function openCreationChoices(event: Event) {
  creationTrigger.value = event.currentTarget as HTMLElement
  createChoiceOpen.value = true
}
function chooseImport() {
  createChoiceOpen.value = false
  importPicker.value?.click()
}
function chooseTemplate() {
  createChoiceOpen.value = false
  void navigate('templates')
}
function chooseBlank() {
  createChoiceOpen.value = false
  createTemplateVersionId.value = undefined
  createTemplateWorkspaceId.value = undefined
  createDeckTrigger.value = creationTrigger.value
  createDeckOpen.value = true
}
const importPicker = ref<HTMLInputElement>()
const workbench = ref<InstanceType<typeof WorkbenchHome>>()
async function startAiCreation() {
  createChoiceOpen.value = false
  await navigate('home')
  await workbench.value?.focusAiCreation()
}
function pickImport(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files?.[0]) startPptxImport(input.files[0], input)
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
const pendingImportFile = shallowRef<File | null>(null)
const importTrigger = ref<HTMLElement | null>(null)
const canCreateDeck = computed(() => session.me?.personalActions.includes('deck.create'))
function openCreateDeck(event: Event) {
  if (!canCreateDeck.value) return
  createTemplateVersionId.value = undefined
  createTemplateWorkspaceId.value = undefined
  createDeckTrigger.value = event.currentTarget as HTMLElement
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
  importTrigger.value = creationTrigger.value?.isConnected ? creationTrigger.value : trigger
  pendingImportFile.value = file
}
function cloudImportCompleted(deckId: string) {
  libraryReturn = null
  pendingImportFile.value = null
  libraryRevision.value++
  if (session.me?.personalActions.includes('authoring.read')) openConversation(deckId)
  else void navigate('library')
}
const taskViews: View[] = ['tasks', 'schedules']
const identityViews: View[] = ['settings', 'settings-users', 'settings-roles']
const identityTab = computed(() =>
  view.value === 'settings-users' ? 'users' : view.value === 'settings-roles' ? 'roles' : 'teams'
)
const aiTab = computed(
  () =>
    (
      ({
        ai: 'providers',
        'ai-models': 'models',
        'ai-features': 'features',
        'ai-logs': 'logs',
        'ai-policies': 'policies',
        'ai-budgets': 'budgets',
      }) as const
    )[(aiViews.includes(view.value) ? view.value : lastAiView.value) as 'ai'] ?? 'providers'
)
function navigateAi(tab: string) {
  void navigate(
    (
      {
        providers: 'ai',
        models: 'ai-models',
        features: 'ai-features',
        logs: 'ai-logs',
        policies: 'ai-policies',
        budgets: 'ai-budgets',
      } as Record<string, View>
    )[tab] ?? 'ai'
  )
}
function navigateIdentity(tab: string) {
  void navigate(
    tab === 'users' ? 'settings-users' : tab === 'roles' ? 'settings-roles' : 'settings'
  )
}
const aiViews: View[] = ['ai', 'ai-models', 'ai-features', 'ai-logs', 'ai-policies', 'ai-budgets']
const lastAiView = ref<View>(aiViews.includes(view.value) ? view.value : 'ai')
watch(view, (value) => {
  if (aiViews.includes(value)) lastAiView.value = value
})
const canTasks = computed(() => session.me?.personalActions.includes('task.read'))
const canSchedules = computed(() => session.me?.personalActions.includes('schedule.read'))
const canRuntime = computed(
  () =>
    session.me?.platformActions.includes('runtime.read') ||
    session.me?.platformActions.includes('platform.status.read') ||
    session.me?.platformActions.includes('queue.read') ||
    session.me?.platformActions.includes('platform.manage')
)
const canScopedAi = computed(
  () =>
    session.me?.personalActions.includes('ai.use') ||
    session.me?.personalActions.includes('ai.manage') ||
    session.workspaces.some(
      (team) => team.actions.includes('ai.use') || team.actions.includes('ai.manage')
    )
)
const canPolicyAi = computed(
  () =>
    session.me?.personalActions.includes('ai.read') ||
    session.me?.platformActions.includes('platform.ai.read') ||
    session.me?.platformActions.includes('platform.ai.manage') ||
    session.me?.platformActions.includes('platform.manage')
)
const canAi = computed(() => canScopedAi.value || canPolicyAi.value)
const aiEntryView = computed<View>(() => (canScopedAi.value ? 'ai' : 'ai-policies'))
const managementMode = computed(
  () =>
    aiViews.includes(view.value) || identityViews.includes(view.value) || view.value === 'runtime'
)
const navigationGroups = computed<NavigationGroup[]>(() =>
  managementMode.value
    ? ([
        {
          label: 'AI 能力',
          items: canAi.value ? [{ key: aiEntryView.value, label: 'AI 管理', icon: 'cpu' }] : [],
        },
        {
          label: '组织与访问',
          items: [
            { key: 'settings', label: '团队成员', icon: 'user' },
            ...(session.me?.platformActions.includes('platform.identity.read')
              ? [{ key: 'settings-users' as View, label: '系统账号', icon: 'user' as const }]
              : []),
            ...(session.me?.platformActions.includes('platform.roles.manage')
              ? [{ key: 'settings-roles' as View, label: '角色与权限', icon: 'shield' as const }]
              : []),
          ],
        },
        {
          label: '平台',
          items: canRuntime.value ? [{ key: 'runtime', label: '平台运行', icon: 'settings' }] : [],
        },
      ].filter((group) => group.items.length) as NavigationGroup[])
    : ([
        {
          label: '创作',
          items: [
            { key: 'home', label: '创作工作台', icon: 'home' },
            { key: 'library', label: '我的演示文稿', icon: 'folder' },
          ],
        },
        {
          label: '资源',
          items: [
            { key: 'knowledge', label: '我的知识库', icon: 'book' },
            { key: 'templates', label: '模板与布局', icon: 'layout' },
          ],
        },
        {
          label: '任务',
          items: [
            ...(canTasks.value
              ? [{ key: 'tasks' as View, label: '任务中心', icon: 'tasks' as const }]
              : []),
            ...(canSchedules.value
              ? [{ key: 'schedules' as View, label: '定时任务', icon: 'tasks' as const }]
              : []),
          ],
        },
      ].filter((group) => group.items.length) as NavigationGroup[])
)
const activeGroup = computed(() =>
  aiViews.includes(view.value)
    ? aiEntryView.value
    : ['authoring', 'downloads'].includes(view.value)
      ? 'library'
      : view.value
)
const currentTitle = computed(
  () =>
    (
      ({
        home: '创作工作台',
        library: '我的演示文稿',
        downloads: '下载记录',
        templates: '模板与布局',
        knowledge: '我的知识库',
        settings: '团队成员',
        'settings-users': '系统账号',
        'settings-roles': '角色与权限',
        authoring: '文稿工作区',
        tasks: '任务中心',
        schedules: '定时任务',
        runtime: '平台运行',
        ai: '模型与连接',
        'ai-models': '模型',
        'ai-features': '功能绑定',
        'ai-logs': '调用记录',
        'ai-policies': '模型运行策略',
        'ai-budgets': 'Agent 预算',
      }) as Record<View, string>
    )[view.value]
)
async function navigate(target: View) {
  if (
    view.value === 'authoring' &&
    target !== 'authoring' &&
    conversationWorkspace.value &&
    !(await conversationWorkspace.value.requestLeave())
  )
    return
  if (
    view.value === 'templates' &&
    target !== 'templates' &&
    templateCatalog.value &&
    !templateCatalog.value.requestLeave()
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
  if (target === 'ai' && !aiViews.includes(view.value)) target = lastAiView.value
  if (aiViews.includes(target)) lastAiView.value = target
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
    createChoiceOpen.value = false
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
    conversationWorkspace.value &&
    !(await conversationWorkspace.value.requestLeave())
  ) {
    // 后退已改变地址；草稿不能安全落盘时恢复当前文稿地址，让可见页面与路由保持一致。
    writeLocation('authoring', conversationDeckId.value, true)
    return
  }
  if (
    view.value === 'templates' &&
    location.view !== 'templates' &&
    templateCatalog.value &&
    !templateCatalog.value.requestLeave()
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
