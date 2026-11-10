<template>
  <div class="product-app">
    <main v-if="!session.ready" class="login-layout"><p role="status">正在读取安全会话…</p></main>
    <main v-else-if="!session.me" class="login-layout">
      <section class="login-card" aria-label="页序登录">
        <h1>从想法，到清晰表达。</h1>
        <p class="muted">在同一个工作台完成资料整理、内容创作与演示文稿编辑。</p>
        <button class="primary" @click="session.login" :disabled="session.busy">
          {{ session.busy ? '正在连接身份服务…' : '使用组织账号登录' }}
        </button>
        <p class="muted">账号由管理员开通。登录后按当前授权访问个人和团队资源。</p>
        <p v-if="session.error" class="error" role="alert">{{ session.error }}</p>
      </section>
      <aside class="login-visual" aria-hidden="true">
        <h2>好想法，<br />值得好好表达</h2>
        <div class="login-workflow">
          <span>整理资料</span><span>梳理内容</span><span>打磨演示</span>
        </div>
        <p class="login-wordmark">页序 <span>PAGECRAFT</span></p>
      </aside>
    </main>
    <div v-else class="desktop-workspace">
      <a
        class="skip-link"
        href="#workspace-content"
        @click.prevent="content?.focus()"
        :inert="authoringEditing || undefined"
        >跳到主要内容</a
      >
      <aside class="product-sidebar" :inert="authoringEditing || undefined">
        <button class="sidebar-brand" @click="navigate('home')">
          <span class="pagecraft-symbol" aria-hidden="true"><i></i><i></i></span
          ><span>页序<small>PAGECRAFT</small></span>
        </button>
        <div class="workspace-switch">
          <span class="space-avatar">页</span><span>我的创作空间<small>个人工作区</small></span>
        </div>
        <button
          class="primary new-presentation"
          aria-label="＋ 新建演示文稿"
          :disabled="!canCreateDeck"
          :title="canCreateDeck ? '新建演示文稿' : '当前账号没有创建演示文稿的权限'"
          @click="openCreateDeck"
        >
          <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          新建演示文稿
        </button>
        <nav class="workspace-nav" aria-label="工作台导航">
          <template v-for="(item, index) in navigation" :key="item.key">
            <span
              v-if="index === 0 || item.group !== navigation[index - 1].group"
              class="nav-group-label"
              >{{ item.group }}</span
            >
            <button
              @click="navigate(item.key)"
              :aria-current="activeGroup === item.key ? 'page' : undefined"
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                aria-hidden="true"
              >
                <path :d="item.icon" /></svg
              >{{ item.label }}
            </button>
          </template>
        </nav>
        <div class="sidebar-bottom">
          <button
            class="settings-link"
            aria-label="⚙ 管理设置"
            @click="navigate('settings')"
            :aria-current="view === 'settings' ? 'page' : undefined"
          >
            <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="m9 3-1 3-3 1-2 4 2 2v3l4 3 3-1 3 1 4-3v-3l2-2-2-4-3-1-1-3ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
              />
            </svg>
            管理设置
          </button>
          <div class="profile">
            <span class="space-avatar">{{ session.me.user.displayName.slice(0, 1) }}</span
            ><span>{{ session.me.user.displayName }}<small>当前登录账号</small></span>
          </div>
        </div>
      </aside>
      <div class="workspace-main">
        <header class="workspace-topbar" :inert="authoringEditing || undefined">
          <nav class="workspace-breadcrumb" aria-label="面包屑">
            <button class="text-button" @click="navigate('home')">我的创作空间</button>
            <span class="breadcrumb-divider" aria-hidden="true">/</span>
            <strong>{{ currentTitle }}</strong>
          </nav>
          <span class="topbar-caption">{{ session.me.user.displayName }}</span
          ><button class="text-button" @click="session.logout" :disabled="session.busy">
            退出登录
          </button>
        </header>
        <main id="workspace-content" ref="content" tabindex="-1">
          <section v-show="taskViews.includes(view)" class="design-page task-workspace">
            <header class="design-heading">
              <div>
                <h1>任务中心</h1>
                <p class="muted">查看任务进度、恢复任务，管理队列与执行额度。</p>
              </div>
            </header>
            <nav class="workflow-tabs" aria-label="任务管理分区">
              <button
                v-if="canTasks"
                @click="navigate('tasks')"
                :aria-current="view === 'tasks' ? 'page' : undefined"
              >
                业务任务</button
              ><button
                v-if="canRuntime"
                @click="navigate('runtime')"
                :aria-current="view === 'runtime' ? 'page' : undefined"
              >
                平台队列与并发</button
              ><button
                v-if="canSchedules"
                @click="navigate('schedules')"
                :aria-current="view === 'schedules' ? 'page' : undefined"
              >
                定时定义
              </button>
            </nav>
            <TaskCenter v-if="view === 'tasks'" @open-deck="openConversation" />
            <RuntimeSettings v-else-if="view === 'runtime'" />
            <!-- 未知创建命令在分区切换后保留；退出会话销毁缓存，避免跨主体复用。 -->
            <KeepAlive><ScheduleCenter v-if="view === 'schedules'" /></KeepAlive>
          </section>
          <KeepAlive
            ><AiManagement
              v-if="aiViews.includes(view)"
              :view="view === 'ai-policies' ? 'policies' : 'providers'"
          /></KeepAlive>
          <IdentitySettings v-if="view === 'settings'" />
          <WorkbenchHome
            @import-file="startPptxImport"
            v-else-if="view === 'home'"
            @navigate="navigate"
            @open="openConversation"
          />
          <section v-else-if="view === 'library'" class="design-page">
            <header class="design-heading">
              <div>
                <h1>文稿筛选与管理</h1>
                <p class="muted">继续创作、管理文稿，或查看已保存的版本与导出记录。</p>
              </div>
            </header>
            <DeckOverview
              :key="libraryRevision"
              @open="openConversation"
              @import-file="startPptxImport"
            >
              <template #actions>
                <button
                  class="primary"
                  :disabled="!canCreateDeck"
                  :title="canCreateDeck ? '新建文稿' : '当前账号没有创建演示文稿的权限'"
                  @click="openCreateDeck"
                >
                  新建文稿
                </button>
              </template>
            </DeckOverview>
          </section>
          <KeepAlive
            ><ConversationWorkspace
              v-if="view === 'authoring' && conversationDeckId"
              :key="conversationDeckId"
              :deck-id="conversationDeckId"
              :save-version-request="saveVersionRequest"
              @close="navigate('library')"
              @editing="authoringEditing = $event"
          /></KeepAlive>
          <!-- 保留模板未知写入身份，避免分区切换后用新键重复创建。 -->
          <KeepAlive
            ><TemplateCatalog v-if="view === 'templates'" @start="startFromTemplate"
          /></KeepAlive>
          <KeepAlive><KnowledgeCatalog v-if="view === 'knowledge'" /></KeepAlive>
        </main>
      </div>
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
    </div>
  </div>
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
import IdentitySettings from './modules/identity/IdentitySettings.vue'
import TaskCenter from './modules/tasks/TaskCenter.vue'
import RuntimeSettings from './modules/settings/RuntimeSettings.vue'
import ScheduleCenter from './modules/tasks/ScheduleCenter.vue'
import AiManagement from './modules/settings/AiManagement.vue'
import WorkbenchHome from './modules/workbench/WorkbenchHome.vue'
import DeckOverview from './modules/workbench/DeckOverview.vue'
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
import './modules/shared/desktop-ui.css'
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
const content = ref<HTMLElement>()
const createDeckOpen = ref(false),
  createDeckTrigger = ref<HTMLElement | null>(null)
const createTemplateVersionId = ref<string>()
const createTemplateWorkspaceId = ref<string>()
const libraryRevision = ref(0)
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
  pendingImportFile.value = null
  libraryRevision.value++
  if (session.me?.personalActions.includes('authoring.read')) openConversation(deckId)
  else void navigate('library')
}
const taskViews: View[] = ['tasks', 'runtime', 'schedules']
const aiViews: View[] = ['ai', 'ai-policies']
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
const navigation = computed(() => [
  {
    key: 'home' as View,
    group: '创作',
    label: '创作工作台',
    icon: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  },
  { key: 'library' as View, group: '创作', label: '我的演示文稿', icon: 'M3 5h7l2 3h9v12H3z' },
  {
    key: 'templates' as View,
    group: '资源',
    label: '模板与布局',
    icon: 'M3 4h18v14H3zM8 22l4-4 4 4',
  },
  {
    key: 'knowledge' as View,
    group: '资源',
    label: '我的知识库',
    icon: 'M12 5v16M3 4l9 2 9-2v15l-9 2-9-2z',
  },
  ...(canAi.value
    ? [
        {
          key: aiEntryView.value,
          group: '管理',
          label: 'AI 管理',
          icon: 'M8 8h8v8H8zM5 5h14v14H5zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
        },
      ]
    : []),
  ...(canTasks.value || canSchedules.value || canRuntime.value
    ? [
        {
          key: (canTasks.value ? 'tasks' : canRuntime.value ? 'runtime' : 'schedules') as View,
          group: '管理',
          label: '任务与队列',
          icon: 'M8 6h13M8 12h13M8 18h13M3 6h1m-1 6h1m-1 6h1',
        },
      ]
    : []),
])
const activeGroup = computed(() =>
  taskViews.includes(view.value)
    ? canTasks.value
      ? 'tasks'
      : canRuntime.value
        ? 'runtime'
        : 'schedules'
    : aiViews.includes(view.value)
      ? aiEntryView.value
      : view.value
)
const currentTitle = computed(() =>
  taskViews.includes(view.value)
    ? '任务与队列'
    : aiViews.includes(view.value)
      ? 'AI 管理'
      : (
          {
            home: '创作工作台',
            library: '文稿筛选与管理',
            templates: '模板与布局',
            knowledge: '我的知识库',
            settings: '管理设置',
            authoring: '文稿会话',
          } as Record<string, string>
        )[view.value]
)
async function navigate(target: View) {
  if (target !== 'authoring') saveVersionRequest.value = 0
  authoringEditing.value = false
  view.value = target
  writeLocation(target, conversationDeckId.value)
  await nextTick()
  content.value?.focus()
}
function openConversation(deckId: string, saveVersion = false) {
  conversationDeckId.value = deckId
  saveVersionRequest.value = saveVersion ? Date.now() : 0
  void navigate('authoring')
}
watch(
  () => session.me?.user.id,
  (id, previous) => {
    const restored = id && !previous ? readLocation() : { view: 'home' as View, deckId: null }
    view.value = restored.view
    authoringEditing.value = false
    conversationDeckId.value = restored.deckId
    createDeckOpen.value = false
    saveVersionRequest.value = 0
    createTemplateVersionId.value = undefined
    createTemplateWorkspaceId.value = undefined
    pendingImportFile.value = null
    if (!id || previous) writeLocation('home', null, true)
  }
)
function restoreLocation() {
  if (!session.me) return
  saveVersionRequest.value = 0
  const location = readLocation()
  authoringEditing.value = false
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
