<template>
  <div class="product-app min-h-dvh bg-[var(--surface-app)] text-foreground">
    <ProtocolNotice />
    <ToastViewport />

    <main v-if="!session.ready" class="mx-auto max-w-lg px-6 py-32 space-y-4">
      <div class="space-y-2.5">
        <Skeleton class="h-5 w-1/3" />
        <Skeleton class="h-4 w-full" />
        <Skeleton class="h-4 w-5/6" />
        <Skeleton class="h-4 w-2/3" />
      </div>
      <p role="status" class="text-sm text-muted-foreground">{{ translate('session.loading') }}</p>
    </main>

    <WorkspaceShell
      v-else
      :active="activeGroup"
      :current-view="view"
      :title="currentTitle"
      :items="navItems"
      :settings-scope-items="settingsScopeItems"
      :settings-platform-items="settingsPlatformItems"
      :settings-mode="settingsMode"
      :user-name="session.me?.user.displayName ?? ''"
      :guest="!session.me"
      :login-busy="session.busy"
      :management="managementMode"
      :task-entry-view="taskEntryView"
      :can-downloads="canDownloads"
      :busy="session.busy || preparingLogout"
      :inert="preparingLogout || undefined"
      :editing="workspace === 'authoring' && !!conversationWorkspace?.requestLeave"
      @navigate="navigate"
      @back-workspace="navigate(lastWorkspaceView)"
      @intent="prefetchView"
      @sso-login="session.login"
      @request-login="openGuestLogin({ trigger: $event, intentSummary: '', preservedTopic: '' })"
      @account-security="
        (trigger) => {
          accountSecurityTrigger = trigger
          accountSecurityOpen = true
        }
      "
      @logout="logout"
      @open-command="openCommandPalette"
      @change-scope="changeWorkspaceScope"
    >
      <WorkbenchHome
        v-if="workspace === 'home'"
        ref="workbenchHome"
        :key="session.me?.user.id ?? 'guest'"
        :revision="libraryRevision"
        @choose-import="choosePptxFile"
        @navigate="navigate"
        @open="openConversation"
        @create-blank="openCreateDeck"
        @open-local="openLocalEditor"
        @request-login="openGuestLogin"
      />

      <KeepAlive>
        <ConversationWorkspace
          v-if="session.me && workspace === 'authoring' && conversationDeckId"
          ref="conversationWorkspace"
          :key="conversationDeckId"
          :deck-id="conversationDeckId"
          :save-version-request="saveVersionRequest"
          @close="navigate('home')"
        />
      </KeepAlive>

      <KeepAlive>
        <TemplateCatalog
          v-if="workspace === 'templates'"
          :key="session.me?.user.id ?? 'guest'"
          ref="templateCatalog"
          @start="startFromTemplate"
          @use-local="(doc, title, trigger) => openLocalEditor({ document: doc, title, trigger })"
          @request-login="openGuestLogin"
        />
      </KeepAlive>

      <KeepAlive>
        <KnowledgeCatalog
          v-if="workspace === 'knowledge'"
          ref="knowledgeCatalog"
          :key="session.me?.user.id ?? 'guest'"
          @compose="navigate('home')"
          @request-login="openGuestLogin"
          @sso-login="session.login"
        />
      </KeepAlive>

      <!-- 交付与任务：全宽无嵌套直达视图 -->
      <section
        v-if="session.me && (view === 'tasks' || view === 'schedules')"
        class="tasks-hub flex flex-1 flex-col min-h-0"
        aria-labelledby="tasks-hub-title"
      >
        <WorkspaceTopbar id="tasks-hub-title" :title="translate('console.tasksTab')">
          <template v-if="taskViews.length > 1" #actions>
            <ToggleGroup
              :model-value="view"
              :items="taskViews"
              :label="translate('console.taskViews')"
              @update:model-value="navigate($event as View)"
            />
          </template>
        </WorkspaceTopbar>
        <div class="workspace-frame py-5 flex-1">
          <TaskCenter v-if="view === 'tasks'" @open-deck="openConversation" />
          <KeepAlive>
            <ScheduleCenter v-if="view === 'schedules'" />
          </KeepAlive>
        </div>
      </section>

      <KeepAlive>
        <DownloadRecords v-if="session.me && view === 'downloads'" @back="navigate('home')" />
      </KeepAlive>

      <!-- 设置态全宽直达视图（无二级侧栏） -->
      <KeepAlive>
        <AiManagement
          v-if="session.me && isAiView(view) && canAiSection"
          :view="aiTab"
          @navigate="navigateAi"
        />
      </KeepAlive>

      <KeepAlive>
        <IdentitySettings
          v-if="session.me && isIdentityView(view)"
          :key="session.me.user.id"
          :view="identityTab"
          @navigate="navigateIdentity"
        />
      </KeepAlive>

      <KeepAlive>
        <RuntimeSettings v-if="session.me && view === 'runtime' && canRuntime" />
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

      <CommandPalette
        :open="commandOpen"
        :trigger="commandTrigger"
        :task-entry-view="taskEntryView"
        :can-downloads="canDownloads"
        :can-start-deck="canStartDeck"
        @close="commandOpen = false"
        @logout="logout(commandTrigger)"
        @navigate="navigate"
        @create-blank="openBlankDeck(commandTrigger)"
        @choose-import="choosePptxFile(commandTrigger)"
        @focus-prompt="focusHomePrompt"
        @change-scope="changeWorkspaceScope"
      />

      <DeckCreateDialog
        v-if="session.me && createDeckOpen"
        :key="session.me.user.id"
        :trigger="createDeckTrigger"
        :template-version-id="createTemplateVersionId"
        :template-workspace-id="createTemplateWorkspaceId"
        @close="createDeckOpen = false"
        @created="deckCreated"
      />
      <PptxImportWorkspace
        v-if="pendingImportFile"
        ref="importWorkspace"
        :file="pendingImportFile"
        :trigger="importTrigger"
        @close="pendingImportFile = null"
        @imported="cloudImportCompleted"
        @request-login="
          openGuestLogin({
            trigger: $event,
            intentSummary: translate('guest.loginToSaveCloudHint'),
            preservedTopic: '',
          })
        "
      />
      <LocalEditorWorkspace
        v-if="localEditor"
        ref="localWorkspace"
        :document="localEditor.document"
        :recovered="localEditor.recovered"
        :title="localEditor.title"
        :trigger="localEditor.trigger"
        :guest="!session.me"
        @close="localEditor = null"
        @imported="cloudImportCompleted"
        @request-login="
          openGuestLogin({
            trigger: $event,
            intentSummary: translate('guest.loginDialogDescription'),
            preservedTopic: '',
          })
        "
      />
      <LoginHandoffDialog
        v-if="loginDialogOpen"
        :open="loginDialogOpen"
        :trigger="loginDialogTrigger"
        :intent-summary="loginIntentSummary"
        :preserved-topic="loginPreservedTopic"
        @dismiss="dismissGuestLogin"
        @sso-login="loginFromDialog"
      />
      <AccountSecurityDialog
        v-if="session.me && accountSecurityOpen"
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
    </WorkspaceShell>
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
import { useWorkspaceScope } from './modules/shell/workspace-scope'
import ProtocolNotice from './modules/shared/ProtocolNotice.vue'
import { primaryWorkspaceOf, type View } from './modules/shared/page-location'
import type { PptistDocument } from './modules/editor/pptist-adapter'
import { blankLocalPptistDocument } from './modules/exports/local-document'
import LoginHandoffDialog from './modules/identity/LoginHandoffDialog.vue'
import { clearGuestDraft, readGuestDraft, saveGuestDraft } from './modules/identity/guest-draft'
import { readLocalCanvas, clearLocalCanvas } from './modules/exports/local-canvas'
import type { Deck } from '@aippt/protocol/types'
import { rememberDeckCover } from './modules/ui/deck-entry-motion'
import { loadEditorWorkspace } from './modules/editor/load-editor-workspace'
import { asyncView } from './modules/ui/async-view'
import WorkspaceTopbar from './modules/ui/WorkspaceTopbar.vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import CommandPalette from '@/components/ui/CommandPalette.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import ToastViewport from '@/components/ui/ToastViewport.vue'
import ToggleGroup from '@/components/ui/ToggleGroup.vue'
import { useLocale } from './modules/i18n'
import {
  aiViewOf,
  identityViewOf,
  isAiView,
  isIdentityView,
  useAppNavigation,
} from './modules/ui/app-navigation'

const WorkspaceShell = asyncView(() => import('./modules/shell/WorkspaceShell.vue'), {
  get label() {
    return translate('navigation.home')
  },
})

const loadTemplateCatalog = () => import('./modules/templates/TemplateCatalog.vue')
const loadKnowledgeCatalog = () => import('./modules/knowledge/KnowledgeCatalog.vue')
const loadTaskCenter = () => import('./modules/tasks/TaskCenter.vue')
const loadScheduleCenter = () => import('./modules/tasks/ScheduleCenter.vue')
const loadDownloadRecords = () => import('./modules/exports/DownloadRecords.vue')
const loadAiManagement = () => import('./modules/settings/AiManagement.vue')
const loadIdentitySettings = () => import('./modules/identity/IdentitySettings.vue')
const loadRuntimeSettings = () => import('./modules/settings/RuntimeSettings.vue')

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
const commandOpen = ref(false)
const commandTrigger = ref<HTMLElement | null>(null)

function openCommandPalette(trigger: HTMLElement | null) {
  commandTrigger.value = trigger
  commandOpen.value = true
}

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
const TaskCenter = asyncView(loadTaskCenter, {
  get label() {
    return translate('console.tasks')
  },
})
const ScheduleCenter = asyncView(loadScheduleCenter, {
  get label() {
    return translate('console.schedules')
  },
})
const DownloadRecords = asyncView(loadDownloadRecords, {
  get label() {
    return translate('console.downloads')
  },
})
const AiManagement = asyncView(loadAiManagement, {
  get label() {
    return translate('console.ai')
  },
})
const IdentitySettings = asyncView(loadIdentitySettings, {
  get label() {
    return translate('console.identity')
  },
})
const RuntimeSettings = asyncView(loadRuntimeSettings, {
  get label() {
    return translate('console.runtime')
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
const localEditor = shallowRef<{
  recovered?: boolean
  document: PptistDocument
  title: string
  trigger: HTMLElement | null
} | null>(null)
const LocalEditorWorkspace = asyncView(() => import('./modules/exports/LocalEditorWorkspace.vue'), {
  get label() {
    return translate('view.localEditor')
  },
  onDismiss: () => {
    const trigger = localEditor.value?.trigger
    localEditor.value = null
    trigger?.focus()
  },
})

const viewLoaders: Partial<Record<View, () => Promise<unknown>>> = {
  templates: loadTemplateCatalog,
  knowledge: loadKnowledgeCatalog,
  assets: loadKnowledgeCatalog,
  downloads: loadDownloadRecords,
  tasks: loadTaskCenter,
  schedules: loadScheduleCenter,
  runtime: loadRuntimeSettings,
  ai: loadAiManagement,
  'ai-models': loadAiManagement,
  'ai-features': loadAiManagement,
  'ai-logs': loadAiManagement,
  'ai-policies': loadAiManagement,
  'ai-budgets': loadAiManagement,
  console: loadAiManagement,
  settings: loadIdentitySettings,
  'settings-users': loadIdentitySettings,
  'settings-roles': loadIdentitySettings,
  'settings-security': loadIdentitySettings,
}
function prefetchView(target: View) {
  void viewLoaders[target]?.().catch(() => {})
}

const session = useSession()
const { activeScope, setWorkspaceScope } = useWorkspaceScope()
const { translate } = useLocale()
const loginDialogOpen = ref(false)
const loginDialogTrigger = ref<HTMLElement | null>(null)
const loginIntentSummary = ref('')
const loginPreservedTopic = ref('')
const localWorkspace = ref<InstanceType<typeof LocalEditorWorkspace>>()
const importWorkspace = ref<InstanceType<typeof PptxImportWorkspace>>()

const canTaskRead = computed(() => !!session.me?.personalActions.includes('task.read'))
const canScheduleRead = computed(() => !!session.me?.personalActions.includes('schedule.read'))
const taskViews = computed(() => [
  ...(canTaskRead.value ? [{ value: 'tasks', label: translate('console.tasks') }] : []),
  ...(canScheduleRead.value ? [{ value: 'schedules', label: translate('console.schedules') }] : []),
])

function loginFromDialog() {
  const activeLocal = localWorkspace.value ?? importWorkspace.value
  if (activeLocal && !activeLocal.preserve()) {
    session.error = translate('guest.backupFailed')
    return
  }
  void session.login()
}

let topicBeforeLogin = ''
function openGuestLogin(payload: {
  trigger: HTMLElement | null
  intentSummary: string
  preservedTopic: string
}) {
  loginDialogTrigger.value = payload.trigger
  topicBeforeLogin = readGuestDraft()?.topic ?? ''
  loginIntentSummary.value = payload.intentSummary
  loginPreservedTopic.value =
    payload.preservedTopic && saveGuestDraft({ topic: payload.preservedTopic })
      ? payload.preservedTopic
      : ''
  loginDialogOpen.value = true
}

function dismissGuestLogin() {
  if (loginPreservedTopic.value && !session.me) saveGuestDraft({ topic: topicBeforeLogin })
  loginDialogOpen.value = false
  const trigger = loginDialogTrigger.value
  void nextTick(() => trigger?.focus())
}

const view = ref<View>('home')
const workspace = computed(() => primaryWorkspaceOf(view.value))
const workbenchHome = ref<InstanceType<typeof WorkbenchHome>>()
const promptRequested = ref(false)

async function focusHomePrompt() {
  if (workspace.value !== 'home') await navigate('home')
  promptRequested.value = workspace.value === 'home'
}

watch(
  [workspace, workbenchHome, promptRequested],
  ([current, home, requested]) => {
    if (!requested) return
    if (current === 'home') {
      if (!home?.focusPrompt) return
      void home.focusPrompt()
    }
    promptRequested.value = false
  },
  { flush: 'post' }
)

const conversationDeckId = ref<string | null>(null)
const saveVersionRequest = ref(0)

watch([view, conversationDeckId], ([target, deckId]) => {
  if (target === 'authoring' && deckId && session.me?.personalActions.includes('deck.edit')) {
    void loadEditorWorkspace().catch(() => {})
  }
})

const importPicker = ref<HTMLInputElement>()
const importPickerTrigger = ref<HTMLElement | null>(null)

function choosePptxFile(trigger?: Event | HTMLElement | null) {
  if (!canStartDeck.value) return
  importPickerTrigger.value =
    trigger instanceof HTMLElement
      ? trigger
      : trigger
        ? (trigger.currentTarget as HTMLElement)
        : null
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
const knowledgeCatalog = ref<InstanceType<typeof KnowledgeCatalog>>()
const conversationWorkspace = ref<InstanceType<typeof ConversationWorkspace>>()
let libraryReturn: { hash: string; state: unknown } | null = null
const canCreateDeck = computed(() => session.me?.personalActions.includes('deck.create'))
const preparingLogout = ref(false)
const canStartDeck = computed(
  () =>
    workspace.value !== 'authoring' &&
    !templateCatalog.value?.previewing?.() &&
    !localEditor.value &&
    !pendingImportFile.value &&
    !createDeckOpen.value &&
    !preparingLogout.value
)

function changeWorkspaceScope(next: string) {
  if (next === activeScope.value) return
  if (templateCatalog.value?.requestScopeChange?.(next) === false) return
  if (knowledgeCatalog.value?.scopeLocked) return
  setWorkspaceScope(next)
}

function openCreateDeck(event: Event) {
  openBlankDeck(event.currentTarget as HTMLElement)
}
function openLocalEditor(payload: {
  document: PptistDocument
  title: string
  trigger: HTMLElement | null
}) {
  localEditor.value = payload
}
function openBlankDeck(trigger: HTMLElement | null) {
  if (!canStartDeck.value) return
  if (!session.me) {
    openLocalEditor({
      document: blankLocalPptistDocument(),
      title: translate('guest.localCanvasTitle'),
      trigger,
    })
    return
  }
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
  if (!canStartDeck.value || !file.name.toLowerCase().endsWith('.pptx')) return
  importTrigger.value = trigger
  pendingImportFile.value = file
}
function cloudImportCompleted(deckId: string) {
  localEditor.value = null
  clearLocalCanvas()
  libraryReturn = null
  pendingImportFile.value = null
  libraryRevision.value++
  if (session.me?.personalActions.includes('authoring.read')) openConversation(deckId)
  else void navigate('home')
}

const {
  lastAiView,
  lastWorkspaceView,
  settingsMode,
  managementMode,
  taskEntryView,
  canAiSection,
  canDownloads,
  canRuntime,
  consoleEntryView,
  navItems,
  settingsScopeItems,
  settingsPlatformItems,
  activeGroup,
  currentTitle,
  aiTab,
  identityTab,
} = useAppNavigation(view)

const navigateAi = (tab: string) => void navigate(aiViewOf(tab))
const navigateIdentity = (tab: string) => void navigate(identityViewOf(tab))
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
      (await conversationWorkspace.value?.requestLogout?.()) === false
    )
      return
    const { findPendingEditorRecovery } = await import('./modules/editor/editor-recovery')
    const deckId = await findPendingEditorRecovery(ownerId)
    if (session.me?.user.id !== ownerId) return
    if (deckId) {
      logoutBlocked.value = { deckId, message: translate('session.pendingDraftLogout'), trigger }
      return
    }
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
    conversationWorkspace.value?.openEditor?.()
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

  if (!session.me && !['home', 'templates', 'knowledge'].includes(primaryWorkspaceOf(target))) {
    openGuestLogin({ trigger: null, intentSummary: '', preservedTopic: '' })
    return
  }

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
  if (target === 'ai' && !isAiView(view.value) && lastAiView.value === 'ai-models')
    target = 'ai-models'
  if (target !== 'authoring') saveVersionRequest.value = 0

  view.value = target
  if (primaryWorkspaceOf(target) === 'home' && libraryReturn) {
    window.history.pushState(libraryReturn.state, '', libraryReturn.hash)
    libraryReturn = null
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
    loginDialogOpen.value = false
    loginDialogTrigger.value = null
    loginIntentSummary.value = ''
    loginPreservedTopic.value = ''
    if (previous && !id) clearGuestDraft()
    logoutBlocked.value = null
    libraryReturn = null
    const restored = id && !previous ? readLocation() : { view: 'home' as View, deckId: null }
    view.value = restored.view === 'console' ? consoleEntryView.value : restored.view
    conversationDeckId.value = restored.deckId
    createDeckOpen.value = false
    importPickerTrigger.value = null
    saveVersionRequest.value = 0
    createTemplateVersionId.value = undefined
    createTemplateWorkspaceId.value = undefined
    if (previous) {
      pendingImportFile.value = null
      localEditor.value = null
      clearLocalCanvas()
    }
    if (!id || previous) writeLocation('home', null, true)
  }
)

async function restoreLocation() {
  const location = readLocation()
  if (!session.me) {
    const hub = primaryWorkspaceOf(location.view)
    view.value = ['home', 'templates', 'knowledge'].includes(hub) ? location.view : 'home'
    conversationDeckId.value = null
    return
  }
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
  saveVersionRequest.value = 0
  if (primaryWorkspaceOf(location.view) === 'home') libraryReturn = null
  conversationDeckId.value = location.deckId
  view.value = location.view === 'console' ? consoleEntryView.value : location.view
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
onMounted(async () => {
  await session.restore()
  const draft = readLocalCanvas(session.me?.user.id)
  if (draft && workspace.value !== 'authoring' && !pendingImportFile.value && !localEditor.value)
    localEditor.value = { ...draft, trigger: null, recovered: true }
})
</script>
