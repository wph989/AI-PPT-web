<template>
  <Screen v-if="audienceSession" :audience-session="audienceSession" />
  <div v-else class="product-app min-h-dvh bg-[var(--surface-app)] text-foreground">
    <ProtocolNotice />
    <ToastViewport />

    <div v-if="!session.ready" class="studio-app-shell flex min-h-dvh items-center justify-center">
      <div
        class="w-72 space-y-2.5 rounded-2xl border border-border bg-card/90 p-6 shadow-[var(--shadow-raised)] backdrop-blur-md"
      >
        <Skeleton class="h-4 w-1/2" />
        <Skeleton class="h-3 w-full" />
        <Skeleton class="h-3 w-4/5" />
      </div>
    </div>

    <SlideEditorStudio v-else-if="store.state.route === 'editor'" />

    <StudioShell v-else>
      <Transition name="studio-page" mode="out-in">
        <StudioHomeView v-if="store.state.route === 'home'" key="home" />
        <ChatStudioView v-else-if="store.state.route === 'chat'" key="chat" />
        <TemplatesGalleryView v-else-if="store.state.route === 'templates'" key="templates" />
        <KnowledgeStudioView v-else-if="store.state.route === 'knowledge'" key="knowledge" />
        <TasksAndExportsView v-else-if="store.state.route === 'tasks'" key="tasks" mode="tasks" />
        <TasksAndExportsView
          v-else-if="store.state.route === 'downloads'"
          key="downloads"
          mode="downloads"
        />
      </Transition>
    </StudioShell>

    <!-- Notion / Cursor 式居中双栏设置与 AI 模型中心大模态窗（原生支持进出场弹簧过渡） -->
    <SettingsModal />

    <!-- 全局命令面板 (Ctrl+K) 与登录模态窗 -->
    <StudioCommandModal />
    <LoginModal />
  </div>
</template>

<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, onMounted } from 'vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import ToastViewport from '@/components/ui/ToastViewport.vue'
import Screen from '@/views/Screen/index.vue'
import { isAudienceView } from '@/views/Screen/audience-channel'
import { useSession } from './modules/identity/session'
import ProtocolNotice from './modules/shared/ProtocolNotice.vue'
import SlideEditorStudio from './studio/editor/SlideEditorStudio.vue'
import StudioHomeView from './studio/home/StudioHomeView.vue'
import KnowledgeStudioView from './studio/knowledge/KnowledgeStudioView.vue'
import TasksAndExportsView from './studio/operations/TasksAndExportsView.vue'
import SettingsModal from './studio/settings/SettingsModal.vue'
import LoginModal from './studio/shell/LoginModal.vue'
import StudioCommandModal from './studio/shell/StudioCommandModal.vue'
import StudioShell from './studio/shell/StudioShell.vue'
import { initStudioRouter, useStudioStore } from './studio/state/studio-store'
import TemplatesGalleryView from './studio/templates/TemplatesGalleryView.vue'

const ChatStudioView = defineAsyncComponent(
  () => import('./studio/conversations/ChatStudioView.vue')
)
const session = useSession()
const store = useStudioStore()
// 观众窗口只加入明确指定的放映会话，避免打开首页或接入其他文稿。
const audienceSession = isAudienceView()
  ? new URLSearchParams(window.location.search).get('presentation')
  : null

function handleGlobalKeydown(e: KeyboardEvent) {
  if (e.defaultPrevented) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    store.state.commandOpen = !store.state.commandOpen
  } else if ((e.ctrlKey || e.metaKey) && e.key === '\\' && store.state.route !== 'editor') {
    e.preventDefault()
    store.state.sidebarCollapsed = !store.state.sidebarCollapsed
  } else if ((e.ctrlKey || e.metaKey) && e.key === ',') {
    e.preventDefault()
    if (session.me) {
      if (store.state.settingsOpen) store.closeSettings()
      else store.openSettings('providers')
    } else {
      store.openLogin()
    }
  }
}

let disposeRouter: (() => void) | undefined
onMounted(() => {
  if (audienceSession) return
  void session.restore().then(() => {
    disposeRouter = initStudioRouter()
  })
  window.addEventListener('keydown', handleGlobalKeydown)
})

onBeforeUnmount(() => {
  disposeRouter?.()
  window.removeEventListener('keydown', handleGlobalKeydown)
})
</script>
