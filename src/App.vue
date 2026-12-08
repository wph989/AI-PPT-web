<template>
  <div class="product-app min-h-dvh bg-background text-foreground">
    <ProtocolNotice />
    <main v-if="!session.ready" class="mx-auto max-w-lg px-6 py-32 space-y-4">
      <div class="space-y-2.5">
        <Skeleton class="h-5 w-1/3" />
        <Skeleton class="h-4 w-full" />
        <Skeleton class="h-4 w-5/6" />
        <Skeleton class="h-4 w-2/3" />
      </div>
      <p role="status" class="text-sm text-muted-foreground">{{ translate('session.loading') }}</p>
    </main>

    <main
      v-else-if="!session.me"
      class="min-h-dvh grid grid-cols-1 lg:grid-cols-[minmax(420px,500px)_1fr] bg-background"
    >
      <section
        class="flex flex-col justify-center px-10 py-14 lg:px-16 bg-card border-r border-border"
        :aria-label="translate('login.section')"
      >
        <div class="mx-auto w-full max-w-[356px]">
          <div class="mb-9 flex items-center justify-between gap-4">
            <div class="inline-flex items-center gap-2.5">
              <span
                class="inline-flex size-7 items-center justify-center rounded-sm bg-foreground text-background"
                aria-hidden="true"
              >
                <AppIcon name="file" />
              </span>
              <span class="text-[15px] font-semibold tracking-[-0.015em] text-foreground">{{
                translate('brand.name')
              }}</span>
            </div>
            <LanguageSelect />
          </div>

          <h1 class="text-headline font-semibold tracking-[-0.025em] leading-[1.3] text-foreground">
            {{ translate('login.tagline') }}
          </h1>
          <p class="mt-2.5 mb-8 text-[15px] leading-relaxed text-muted-foreground">
            {{ translate('login.description') }}
          </p>

          <LocalLoginForm />

          <div class="relative my-6 flex items-center">
            <span class="h-px flex-1 bg-border" />
            <span class="px-3 text-xs text-muted-foreground">{{ translate('login.or') }}</span>
            <span class="h-px flex-1 bg-border" />
          </div>

          <Button
            variant="outline"
            size="lg"
            class="w-full"
            :loading="session.busy"
            @click="session.login"
          >
            {{ session.busy ? translate('login.connecting') : translate('login.organization') }}
            <AppIcon name="arrow" />
          </Button>

          <Alert v-if="session.error" tone="error" class="mt-4">
            {{ session.error }}
          </Alert>
        </div>
      </section>

      <aside
        class="login-visual hidden lg:flex flex-col justify-between p-16 bg-secondary text-foreground"
        :aria-label="translate('login.workflow')"
      >
        <div class="mx-auto w-full max-w-lg space-y-10 my-auto">
          <h2 class="text-headline font-semibold tracking-[-0.025em] leading-[1.3] text-foreground">
            {{ translate('login.promise') }}
          </h2>

          <ol class="login-workflow divide-y divide-border border-y border-border">
            <li class="flex items-start gap-4 py-5">
              <div
                class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-card text-foreground ring-1 ring-black/[0.06]"
              >
                <AppIcon name="book" />
              </div>
              <div class="space-y-1">
                <strong class="block text-[15px] font-semibold text-foreground">{{
                  translate('login.sourceTitle')
                }}</strong>
                <p class="text-sm text-muted-foreground leading-relaxed">
                  {{ translate('login.sourceDescription') }}
                </p>
              </div>
            </li>
            <li class="flex items-start gap-4 py-5">
              <div
                class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-card text-foreground ring-1 ring-black/[0.06]"
              >
                <AppIcon name="magic" />
              </div>
              <div class="space-y-1">
                <strong class="block text-[15px] font-semibold text-foreground">{{
                  translate('login.refineTitle')
                }}</strong>
                <p class="text-sm text-muted-foreground leading-relaxed">
                  {{ translate('login.refineDescription') }}
                </p>
              </div>
            </li>
            <li class="flex items-start gap-4 py-5">
              <div
                class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-card text-foreground ring-1 ring-black/[0.06]"
              >
                <AppIcon name="layout" />
              </div>
              <div class="space-y-1">
                <strong class="block text-[15px] font-semibold text-foreground">{{
                  translate('login.deliveryTitle')
                }}</strong>
                <p class="text-sm text-muted-foreground leading-relaxed">
                  {{ translate('login.deliveryDescription') }}
                </p>
              </div>
            </li>
          </ol>
        </div>

        <span
          class="login-wordmark text-xs font-medium tracking-[0.14em] uppercase text-muted-foreground"
        >
          {{ translate('login.brand') }}
        </span>
      </aside>
    </main>

    <ApplicationShell
      v-else
      :active="activeGroup"
      :title="currentTitle"
      :items="navItems"
      :user-name="session.me.user.displayName"
      :management="managementMode"
      :can-downloads="canDownloads"
      :busy="session.busy || preparingLogout"
      :inert="preparingLogout || undefined"
      :editing="authoringEditing"
      @navigate="navigate"
      @intent="prefetchView"
      @account-security="
        (trigger) => {
          accountSecurityTrigger = trigger
          accountSecurityOpen = true
        }
      "
      @logout="logout"
    >
      <WorkbenchHome
        v-if="workspace === 'home'"
        ref="workbench"
        :revision="libraryRevision"
        @choose-import="choosePptxFile"
        @navigate="navigate"
        @open="openConversation"
        @create-blank="openCreateDeck"
      />

      <KeepAlive>
        <ConversationWorkspace
          v-if="workspace === 'authoring' && conversationDeckId"
          ref="conversationWorkspace"
          :key="conversationDeckId"
          :deck-id="conversationDeckId"
          :save-version-request="saveVersionRequest"
          @close="navigate('home')"
          @editing="authoringEditing = $event"
        />
      </KeepAlive>

      <KeepAlive>
        <TemplateCatalog
          v-if="workspace === 'templates'"
          ref="templateCatalog"
          @start="startFromTemplate"
        />
      </KeepAlive>

      <KeepAlive>
        <KnowledgeCatalog v-if="workspace === 'knowledge'" />
      </KeepAlive>

      <KeepAlive>
        <SystemConsole
          v-if="workspace === 'console'"
          :section="consoleSection"
          :ai-tab="aiTab"
          :identity-tab="identityTab"
          :user-id="session.me.user.id"
          :can-tasks-section="canTasksSection"
          :can-ai-section="canAiSection"
          :can-downloads="canDownloads"
          :can-runtime="canRuntime"
          :ai-entry-view="aiEntryView"
          @navigate="navigate"
          @navigate-ai="navigateAi"
          @navigate-identity="navigateIdentity"
          @open-deck="openConversation"
        />
      </KeepAlive>

      <input
        ref="importPicker"
        class="sr-only"
        type="file"
        accept=".pptx"
        :aria-label="translate('import.choosePptx')"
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
      <AccountSecurityDialog
        v-if="accountSecurityOpen"
        :trigger="accountSecurityTrigger"
        @close="accountSecurityOpen = false"
      />
      <Dialog
        v-if="logoutBlocked"
        :title="translate('session.logoutBlockedTitle')"
        :trigger="logoutBlocked.trigger"
        show-close
        :close-disabled="preparingLogout"
        :aria-busy="preparingLogout"
        @dismiss="logoutBlocked = null"
      >
        <p class="text-body">{{ logoutBlocked.message }}</p>
        <p class="mt-3 text-supporting text-muted-foreground">
          {{ translate('session.discardDraftsHint') }}
        </p>
        <Alert v-if="logoutBlocked.error" tone="error" class="mt-3">{{
          logoutBlocked.error
        }}</Alert>
        <div class="mt-4 flex flex-wrap justify-end gap-2">
          <Button
            variant="destructive-outline"
            :loading="preparingLogout"
            @click="discardDraftsAndLogout"
            >{{ translate('session.discardDraftsAndLogout') }}</Button
          >
          <Button
            v-if="logoutBlocked.deckId"
            autofocus
            :disabled="preparingLogout"
            @click="openPendingLogoutDraft"
            >{{ translate('session.openPendingDraft') }}</Button
          >
          <Button
            v-else
            autofocus
            variant="outline"
            :disabled="preparingLogout"
            @click="logoutBlocked = null"
            >{{ translate('dialog.close') }}</Button
          >
        </div>
      </Dialog>
    </ApplicationShell>
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import {
  canLeaveRoute,
  readLocation,
  restoreRouteScroll,
  saveRouteScroll,
  writeLocation,
} from './modules/core/router'
import { useSession } from './modules/identity/session'
import ProtocolNotice from './modules/shared/ProtocolNotice.vue'
import { primaryWorkspaceOf, type View } from './modules/shared/page-location'
import LocalLoginForm from './modules/identity/LocalLoginForm.vue'
import type { Deck } from '@aippt/protocol/types'
import { rememberDeckCover } from './modules/ui/deck-entry-motion'
import { loadEditorWorkspace } from './modules/editor/load-editor-workspace'
import { asyncView } from './modules/ui/async-view'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import LanguageSelect from './modules/ui/LanguageSelect.vue'
import { useLocale } from './modules/i18n'
import AppIcon from './modules/ui/AppIcon.vue'
import { aiViewOf, identityViewOf, isAiView, useAppNavigation } from './modules/ui/app-navigation'

// 登录界面不使用账号菜单与工作区导航，取得会话后再加载其交互依赖。
const ApplicationShell = asyncView(() => import('./modules/ui/ApplicationShell.vue'), {
  get label() {
    return translate('navigation.home')
  },
})

const loadTemplateCatalog = () => import('./modules/templates/TemplateCatalog.vue')
const loadKnowledgeCatalog = () => import('./modules/knowledge/KnowledgeCatalog.vue')
const loadSystemConsole = () => import('./modules/console/SystemConsole.vue')
const WorkbenchHome = asyncView(() => import('./modules/workbench/WorkbenchHome.vue'), {
  get label() {
    return translate('navigation.home')
  },
})
const DeckCreateDialog = asyncView(() => import('./modules/workbench/DeckCreateDialog.vue'), {
  get label() {
    return translate('workbench.createDeckTitle')
  },
})
const AccountSecurityDialog = asyncView(
  () => import('./modules/identity/AccountSecurityDialog.vue'),
  {
    get label() {
      return translate('navigation.personalSettings')
    },
  }
)
const accountSecurityOpen = ref(false)
const accountSecurityTrigger = ref<HTMLElement | null>(null)
const TemplateCatalog = asyncView(loadTemplateCatalog, {
  get label() {
    return translate('navigation.templates')
  },
})
const KnowledgeCatalog = asyncView(loadKnowledgeCatalog, {
  get label() {
    return translate('navigation.knowledge')
  },
})
const SystemConsole = asyncView(loadSystemConsole, {
  get label() {
    return translate('navigation.settingsAndAdmin')
  },
})
const ConversationWorkspace = asyncView(
  () => import('./modules/authoring/ConversationWorkspace.vue'),
  {
    get label() {
      return translate('view.authoring')
    },
  }
)
const pendingImportFile = shallowRef<File | null>(null)
const importTrigger = ref<HTMLElement | null>(null)
const PptxImportWorkspace = asyncView(() => import('./modules/exports/PptxImportWorkspace.vue'), {
  get label() {
    return translate('view.pptxImport')
  },
  onDismiss: () => {
    pendingImportFile.value = null
    importTrigger.value?.focus()
  },
})

const viewLoaders: Partial<Record<View, () => Promise<unknown>>> = {
  templates: loadTemplateCatalog,
  knowledge: loadKnowledgeCatalog,
  assets: loadKnowledgeCatalog,
  downloads: loadSystemConsole,
  console: loadSystemConsole,
  tasks: loadSystemConsole,
  schedules: loadSystemConsole,
  runtime: loadSystemConsole,
  ai: loadSystemConsole,
  settings: loadSystemConsole,
}
function prefetchView(target: View) {
  void viewLoaders[target]?.().catch(() => {})
}

const session = useSession()
const { translate } = useLocale()
const view = ref<View>('home')
const workspace = computed(() => primaryWorkspaceOf(view.value))
const conversationDeckId = ref<string | null>(null)
const saveVersionRequest = ref(0)
const authoringEditing = ref(false)

watch([view, conversationDeckId], ([target, deckId]) => {
  if (target === 'authoring' && deckId && session.me?.personalActions.includes('deck.edit')) {
    void loadEditorWorkspace().catch(() => {})
  }
})

const importPicker = ref<HTMLInputElement>()
const importPickerTrigger = ref<HTMLElement | null>(null)
const workbench = ref<InstanceType<typeof WorkbenchHome>>()

function choosePptxFile(trigger: Event | HTMLElement) {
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
  if (session.me?.personalActions.includes('authoring.read')) openConversation(deck.id)
  else void navigate('home')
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
  else void navigate('home')
}

const {
  lastAiView,
  managementMode,
  canTasksSection,
  canAiSection,
  canDownloads,
  canRuntime,
  aiEntryView,
  consoleEntryView,
  consoleSection,
  navItems,
  activeGroup,
  currentTitle,
  aiTab,
  identityTab,
} = useAppNavigation(view)

const navigateAi = (tab: string) => void navigate(aiViewOf(tab))
const navigateIdentity = (tab: string) => void navigate(identityViewOf(tab))
const preparingLogout = ref(false)
const logoutBlocked = shallowRef<{
  deckId?: string
  message: string
  trigger: HTMLElement | null
  error?: string
} | null>(null)
async function logout(trigger: HTMLElement | null) {
  const ownerId = session.me?.user.id
  if (!ownerId || preparingLogout.value || session.busy) return
  preparingLogout.value = true
  try {
    if (
      view.value === 'authoring' &&
      (await conversationWorkspace.value?.requestLogout()) === false
    )
      return
    const { findPendingEditorRecovery } = await import('./modules/editor/editor-recovery')
    const deckId = await findPendingEditorRecovery(ownerId)
    if (session.me?.user.id !== ownerId) return
    if (deckId) {
      logoutBlocked.value = { deckId, message: translate('session.pendingDraftLogout'), trigger }
      return
    }
    // 核对和登出期间应用壳保持 inert，避免保存确认后又接收一次输入而被清理。
    await session.logout()
  } catch {
    logoutBlocked.value = { message: translate('session.draftCheckFailed'), trigger }
  } finally {
    preparingLogout.value = false
  }
}
async function discardDraftsAndLogout() {
  const blocked = logoutBlocked.value
  const ownerId = session.me?.user.id
  if (!blocked || !ownerId || preparingLogout.value || session.busy) return
  preparingLogout.value = true
  try {
    // 用户明确放弃后只绕过草稿检查；沿用登出成功后的账号清理，失败时保留全部恢复记录。
    await session.logout()
    if (session.me?.user.id === ownerId)
      logoutBlocked.value = {
        ...blocked,
        error: session.error || translate('session.logoutFailed'),
      }
  } finally {
    preparingLogout.value = false
  }
}
function openPendingLogoutDraft() {
  const deckId = logoutBlocked.value?.deckId
  logoutBlocked.value = null
  if (!deckId) return
  if (view.value === 'authoring' && conversationDeckId.value === deckId)
    conversationWorkspace.value?.openEditor()
  else openConversation(deckId)
}

async function navigate(target: View) {
  if (
    view.value === 'authoring' &&
    target !== 'authoring' &&
    (await conversationWorkspace.value?.requestLeave?.()) === false
  )
    return
  if (
    primaryWorkspaceOf(view.value) === 'templates' &&
    primaryWorkspaceOf(target) !== 'templates' &&
    templateCatalog.value?.requestLeave?.() === false
  )
    return
  if (
    !(await canLeaveRoute(
      { view: target, deckId: conversationDeckId.value },
      { view: view.value, deckId: conversationDeckId.value }
    ))
  )
    return

  saveRouteScroll({ view: view.value, deckId: conversationDeckId.value })
  if (primaryWorkspaceOf(view.value) === 'home' && ['authoring', 'downloads'].includes(target)) {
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

  if (target === 'assets') target = 'knowledge'
  if (target === 'console') target = consoleEntryView.value
  if (target === 'ai' && !isAiView(view.value)) target = lastAiView.value
  if (target !== 'authoring') saveVersionRequest.value = 0

  authoringEditing.value = false
  view.value = target
  if (primaryWorkspaceOf(target) === 'home' && libraryReturn) {
    window.history.pushState(libraryReturn.state, '', libraryReturn.hash)
  } else {
    writeLocation(target, conversationDeckId.value)
    restoreRouteScroll({ view: target, deckId: conversationDeckId.value })
  }
  await nextTick()
}

function openConversation(deckId: string, saveVersion = false) {
  rememberDeckCover(deckId)
  conversationDeckId.value = deckId
  saveVersionRequest.value = saveVersion ? Date.now() : 0
  void navigate('authoring')
}

watch(
  () => session.me?.user.id,
  (id, previous) => {
    logoutBlocked.value = null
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
    writeLocation('authoring', conversationDeckId.value, true)
    return
  }
  if (
    primaryWorkspaceOf(view.value) === 'templates' &&
    primaryWorkspaceOf(location.view) !== 'templates' &&
    templateCatalog.value?.requestLeave?.() === false
  ) {
    writeLocation(view.value, null, true)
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
    document.title = `${title} - ${translate('brand.suffix')}`
  },
  { immediate: true }
)

onMounted(() => window.addEventListener('popstate', restoreLocation))
onBeforeUnmount(() => window.removeEventListener('popstate', restoreLocation))
onMounted(session.restore)
</script>
