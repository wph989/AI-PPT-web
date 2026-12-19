<template>
  <div
    :class="
      cn(
        'workspace-shell min-h-dvh flex bg-[var(--surface-app)] text-foreground',
        editing && 'h-dvh overflow-hidden bg-[var(--surface-canvas)]'
      )
    "
  >
    <a class="skip-link" href="#workspace-content" @click.prevent="content?.focus()">{{
      translate('navigation.skip')
    }}</a>

    <!-- 左侧单一可折叠侧边栏：支持「工作台态 ↔ 设置态」原地切换，彻底消灭二级嵌套侧栏 -->
    <aside
      v-if="!editing"
      :aria-label="isEn ? 'Workspace sidebar' : '工作区侧边栏'"
      :class="
        cn(
          'workspace-sidebar sticky top-0 flex h-dvh shrink-0 flex-col justify-between select-none transition-[width] duration-[var(--motion-panel)] ease-[var(--ease-apple)]',
          collapsed
            ? 'w-[var(--sidebar-rail-width)] px-2 py-3'
            : 'w-[var(--sidebar-width)] px-3 py-3'
        )
      "
    >
      <div class="flex min-h-0 flex-1 flex-col gap-2.5">
        <!-- 顶部：工作台态展示品牌头，设置态展示「← 返回工作空间」 -->
        <div
          class="flex items-center justify-between gap-1.5"
          :class="collapsed ? 'flex-col' : 'px-0.5'"
        >
          <button
            v-if="settingsMode && !guest"
            type="button"
            :title="collapsed ? (isEn ? 'Back to Workspace' : '返回工作空间') : undefined"
            :aria-label="isEn ? 'Back to Workspace' : '返回工作空间'"
            :class="
              cn(
                'inline-flex min-w-0 items-center gap-2 rounded-lg text-control font-semibold text-foreground transition-colors hover:bg-secondary cursor-pointer',
                collapsed ? 'size-8 justify-center' : 'px-2 py-1.5'
              )
            "
            @click="emit('backWorkspace')"
          >
            <ArrowLeft class="size-4 shrink-0" aria-hidden="true" />
            <span v-if="!collapsed" class="truncate">{{
              isEn ? 'Back to Workspace' : '返回工作空间'
            }}</span>
          </button>

          <button
            v-else
            type="button"
            class="inline-flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-foreground transition-colors hover:bg-secondary cursor-pointer"
            :aria-label="translate('brand.name')"
            @click="emit('navigate', 'home')"
          >
            <img
              src="/pagecraft.svg"
              alt=""
              width="24"
              height="24"
              class="block shrink-0 rounded-md"
              draggable="false"
            />
            <div v-if="!collapsed" class="flex min-w-0 items-center gap-1.5">
              <span class="truncate text-[0.98rem] font-semibold tracking-[-0.025em] leading-none">
                {{ translate('brand.name') }}
              </span>
            </div>
          </button>

          <button
            type="button"
            class="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            :aria-label="
              collapsed
                ? isEn
                  ? 'Expand sidebar'
                  : '展开侧边栏'
                : isEn
                  ? 'Collapse sidebar'
                  : '折叠侧边栏'
            "
            :title="
              collapsed
                ? isEn
                  ? 'Expand sidebar (Ctrl+\\)'
                  : '展开侧边栏 (Ctrl+\\)'
                : isEn
                  ? 'Collapse sidebar (Ctrl+\\)'
                  : '折叠侧边栏 (Ctrl+\\)'
            "
            @click="toggleCollapsed"
          >
            <PanelLeftOpen v-if="collapsed" class="size-4" aria-hidden="true" />
            <PanelLeftClose v-else class="size-4" aria-hidden="true" />
          </button>
        </div>

        <!-- 全站唯一工作空间切换器（控制工作台及设置态「当前空间」分组） -->
        <div v-if="!guest && !collapsed" class="px-0.5">
          <DropdownMenuRoot :modal="false">
            <DropdownMenuTrigger as-child>
              <button
                type="button"
                class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-left text-control shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--outline-hover-border)]"
                :aria-label="isEn ? 'Switch workspace scope' : '切换工作空间范围'"
              >
                <span class="flex min-w-0 items-center gap-2">
                  <span
                    class="grid size-5 shrink-0 place-items-center rounded bg-primary text-[11px] font-semibold text-primary-foreground"
                  >
                    {{ currentWorkspace ? currentWorkspace.name.slice(0, 1) : isEn ? 'P' : '个' }}
                  </span>
                  <span class="truncate font-medium text-foreground">
                    {{
                      currentWorkspace
                        ? currentWorkspace.name
                        : isEn
                          ? 'Personal Workspace'
                          : '个人工作空间'
                    }}
                  </span>
                </span>
                <ChevronsUpDown
                  class="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent
                align="start"
                :side-offset="6"
                class="studio-menu z-[65] w-56 max-h-[var(--reka-dropdown-menu-content-available-height)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-[var(--shadow-floating)]"
              >
                <div class="px-2 py-1 text-[11px] font-medium text-muted-foreground">
                  {{ isEn ? 'Workspace Scope' : '当前空间范围' }}
                </div>
                <DropdownMenuItem
                  class="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-control outline-none data-[highlighted]:bg-secondary"
                  @select="emit('changeScope', 'personal')"
                >
                  <span class="flex items-center gap-2">
                    <User class="size-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>{{ isEn ? 'Personal Workspace' : '个人工作空间' }}</span>
                  </span>
                  <Check
                    v-if="activeScope === 'personal'"
                    class="size-3.5 text-foreground"
                    aria-hidden="true"
                  />
                </DropdownMenuItem>

                <template v-if="session.workspaces.length">
                  <DropdownMenuSeparator class="my-1 h-px bg-border" />
                  <div class="px-2 py-1 text-[11px] font-medium text-muted-foreground">
                    {{ isEn ? 'Teams' : '团队空间' }}
                  </div>
                  <DropdownMenuItem
                    v-for="ws in session.workspaces"
                    :key="ws.id"
                    class="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-control outline-none data-[highlighted]:bg-secondary"
                    @select="emit('changeScope', ws.id)"
                  >
                    <span class="flex min-w-0 items-center gap-2">
                      <Building2
                        class="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span class="truncate">{{ ws.name }}</span>
                    </span>
                    <Check
                      v-if="activeScope === ws.id"
                      class="size-3.5 shrink-0 text-foreground"
                      aria-hidden="true"
                    />
                  </DropdownMenuItem>
                </template>
                <DropdownMenuItem
                  v-if="session.workspaceCursor"
                  :disabled="session.busy"
                  class="mt-1 flex cursor-pointer items-center justify-center rounded-lg px-2.5 py-1.5 text-supporting text-muted-foreground outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-secondary data-[highlighted]:text-foreground"
                  @select.prevent="session.moreWorkspaces"
                >
                  {{ isEn ? 'Load more teams' : '加载更多团队' }}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
        </div>

        <!-- 快速命令面板入口 (Ctrl+K) -->
        <div v-if="!settingsMode" class="px-0.5">
          <button
            type="button"
            :title="isEn ? 'Quick Jump & Commands (Ctrl+K)' : '全局搜索与快捷命令 (Ctrl+K)'"
            :aria-label="isEn ? 'Open command palette' : '打开全局命令面板'"
            :class="
              cn(
                'flex w-full cursor-pointer items-center rounded-lg border border-border bg-card text-muted-foreground shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--outline-hover-border)] hover:text-foreground',
                collapsed
                  ? 'size-8 justify-center mx-auto'
                  : 'h-8 justify-between px-2.5 text-supporting'
              )
            "
            @click="emit('openCommand', $event.currentTarget as HTMLElement)"
          >
            <span class="flex items-center gap-2">
              <Search class="size-3.5 shrink-0" aria-hidden="true" />
              <span v-if="!collapsed">{{ isEn ? 'Search & jump…' : '搜索与跳转…' }}</span>
            </span>
            <kbd
              v-if="!collapsed"
              class="rounded border border-border bg-secondary px-1.5 py-0.2 font-mono text-[10px]"
            >
              Ctrl K
            </kbd>
          </button>
        </div>

        <!-- 态 1：设置专属侧边栏（Linear / Cherry Studio 无嵌套分组树） -->
        <nav
          v-if="settingsMode && !guest"
          class="flex flex-1 flex-col gap-0.5 overflow-y-auto px-0.5 pt-1"
          :aria-label="translate('console.sections')"
        >
          <div
            v-if="!collapsed"
            class="px-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground"
          >
            {{ isEn ? 'Current Scope' : '当前空间' }}
          </div>

          <button
            v-for="item in settingsScopeItems"
            :key="item.key"
            type="button"
            :title="collapsed ? (isEn ? item.labelEn : item.labelZh) : undefined"
            :aria-label="collapsed ? (isEn ? item.labelEn : item.labelZh) : undefined"
            :aria-current="item.activeViews.includes(currentView) ? 'page' : undefined"
            :class="navButtonClass(item.activeViews.includes(currentView))"
            @pointerenter="emit('intent', item.key)"
            @focus="emit('intent', item.key)"
            @click="emit('navigate', item.key)"
          >
            <component
              :is="settingsIcons[item.key] || Settings"
              class="size-4 shrink-0"
              aria-hidden="true"
            />
            <span v-if="!collapsed" class="truncate">{{ isEn ? item.labelEn : item.labelZh }}</span>
          </button>

          <template v-if="settingsPlatformItems?.length">
            <div
              v-if="!collapsed"
              class="mt-3 px-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground"
            >
              {{ isEn ? 'Platform Global' : '平台全局' }}
            </div>

            <button
              v-for="item in settingsPlatformItems"
              :key="item.key"
              type="button"
              :title="collapsed ? (isEn ? item.labelEn : item.labelZh) : undefined"
              :aria-label="collapsed ? (isEn ? item.labelEn : item.labelZh) : undefined"
              :aria-current="item.activeViews.includes(currentView) ? 'page' : undefined"
              :class="navButtonClass(item.activeViews.includes(currentView))"
              @pointerenter="emit('intent', item.key)"
              @focus="emit('intent', item.key)"
              @click="emit('navigate', item.key)"
            >
              <component
                :is="settingsIcons[item.key] || Shield"
                class="size-4 shrink-0"
                aria-hidden="true"
              />
              <span v-if="!collapsed" class="truncate">{{
                isEn ? item.labelEn : item.labelZh
              }}</span>
            </button>
          </template>
        </nav>

        <!-- 态 2：工作台主导航 -->
        <nav
          v-else
          class="flex flex-1 flex-col gap-0.5 overflow-y-auto px-0.5 pt-1"
          :aria-label="translate('navigation.primary')"
        >
          <div
            v-if="!collapsed"
            class="px-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground"
          >
            {{ isEn ? 'Workspace' : '创作与资产' }}
          </div>

          <button
            v-for="item in items"
            :key="item.key"
            type="button"
            :title="collapsed ? item.label : undefined"
            :aria-label="collapsed ? item.label : undefined"
            :aria-current="active === item.key ? 'page' : undefined"
            :class="navButtonClass(active === item.key)"
            @pointerenter="emit('intent', item.key)"
            @focus="emit('intent', item.key)"
            @click="emit('navigate', item.key)"
          >
            <AppIcon :name="item.icon" />
            <span v-if="!collapsed" class="truncate">{{ item.label }}</span>
          </button>

          <template v-if="!guest && (taskEntryView || canDownloads)">
            <div
              v-if="!collapsed"
              class="mt-3 px-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground"
            >
              {{ isEn ? 'Operations' : '交付与任务' }}
            </div>
            <button
              v-if="taskEntryView"
              type="button"
              :title="collapsed ? translate('view.tasks') : undefined"
              :aria-label="collapsed ? translate('view.tasks') : undefined"
              :aria-current="
                currentView === 'tasks' || currentView === 'schedules' ? 'page' : undefined
              "
              :class="navButtonClass(currentView === 'tasks' || currentView === 'schedules')"
              @pointerenter="emit('intent', taskEntryView)"
              @focus="emit('intent', taskEntryView)"
              @click="emit('navigate', taskEntryView)"
            >
              <ListChecks class="size-4 shrink-0" aria-hidden="true" />
              <span v-if="!collapsed" class="truncate">{{
                isEn ? 'Tasks & Schedules' : '任务与定时'
              }}</span>
            </button>
            <button
              v-if="canDownloads"
              type="button"
              :title="collapsed ? translate('navigation.downloads') : undefined"
              :aria-label="collapsed ? translate('navigation.downloads') : undefined"
              :aria-current="currentView === 'downloads' ? 'page' : undefined"
              :class="navButtonClass(currentView === 'downloads')"
              @pointerenter="emit('intent', 'downloads')"
              @focus="emit('intent', 'downloads')"
              @click="emit('navigate', 'downloads')"
            >
              <Download class="size-4 shrink-0" aria-hidden="true" />
              <span v-if="!collapsed" class="truncate">{{ isEn ? 'Exports' : '导出与下载' }}</span>
            </button>
          </template>
        </nav>
      </div>

      <!-- 侧栏底部：设置入口、主题/语言、账号 -->
      <div class="flex flex-col gap-1.5 border-t border-border pt-2.5">
        <button
          v-if="!guest && !settingsMode"
          type="button"
          :aria-label="translate('navigation.settingsAndAdmin')"
          :title="translate('navigation.settingsAndAdmin')"
          :class="navButtonClass(false)"
          @pointerenter="emit('intent', 'console')"
          @focus="emit('intent', 'console')"
          @click="emit('navigate', 'console')"
        >
          <Settings class="size-4 shrink-0" aria-hidden="true" />
          <span v-if="!collapsed" class="truncate">{{ translate('navigation.settings') }}</span>
        </button>

        <div
          class="flex items-center justify-between gap-1 px-0.5"
          :class="collapsed && 'flex-col'"
        >
          <button
            type="button"
            class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            :aria-label="
              isDark
                ? isEn
                  ? 'Switch to light theme'
                  : '切换浅色主题'
                : isEn
                  ? 'Switch to dark theme'
                  : '切换暗色主题'
            "
            :title="isDark ? (isEn ? 'Light Theme' : '浅色主题') : isEn ? 'Dark Theme' : '暗色主题'"
            @click="toggleTheme"
          >
            <Sun v-if="isDark" class="size-3.5" aria-hidden="true" />
            <Moon v-else class="size-3.5" aria-hidden="true" />
          </button>

          <LanguageSelect v-if="!collapsed" />
        </div>

        <template v-if="guest">
          <div class="flex flex-col gap-1.5 px-0.5 pt-0.5">
            <Button
              size="sm"
              :class="collapsed ? 'px-0 w-8 mx-auto' : 'w-full'"
              :disabled="loginBusy"
              :title="collapsed ? translate('guest.loginAction') : undefined"
              :aria-label="collapsed ? translate('guest.loginAction') : undefined"
              @click="emit('requestLogin', $event.currentTarget as HTMLElement)"
            >
              <LogIn v-if="collapsed" class="size-4" aria-hidden="true" />
              <span v-else>{{ translate('guest.loginAction') }}</span>
            </Button>
            <Button
              v-if="!collapsed"
              variant="ghost"
              size="xs"
              class="w-full"
              :loading="loginBusy"
              @click="emit('ssoLogin')"
            >
              {{ loginBusy ? translate('login.connecting') : translate('guest.ssoLogin') }}
            </Button>
          </div>
        </template>

        <template v-else>
          <DropdownMenuRoot :modal="false">
            <DropdownMenuTrigger as-child>
              <button
                ref="accountTrigger"
                type="button"
                :aria-label="translate('navigation.accountMenu')"
                :title="userName"
                :class="
                  cn(
                    'flex cursor-pointer items-center gap-2 rounded-lg border border-transparent p-1.5 text-left text-control text-foreground transition-colors hover:border-border hover:bg-card',
                    collapsed ? 'justify-center mx-auto' : 'w-full'
                  )
                "
              >
                <Avatar :fallback="userName.slice(0, 1)" size="sm" />
                <template v-if="!collapsed">
                  <div class="min-w-0 flex-1">
                    <p class="m-0 truncate text-control font-medium text-foreground">
                      {{ userName }}
                    </p>
                  </div>
                  <ChevronsUpDown
                    class="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </template>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent
                align="start"
                side="top"
                :side-offset="8"
                class="studio-menu z-[65] min-w-52 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-[var(--shadow-floating)]"
              >
                <DropdownMenuItem
                  class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-control outline-none data-[highlighted]:bg-secondary"
                  @select="emit('navigate', 'console')"
                >
                  <Settings class="size-4 text-muted-foreground" aria-hidden="true" />
                  <span>{{ translate('navigation.settingsAndAdmin') }}</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-control outline-none data-[highlighted]:bg-secondary"
                  @select="emit('accountSecurity', accountTrigger)"
                >
                  <UserCog class="size-4 text-muted-foreground" aria-hidden="true" />
                  <span>{{ translate('navigation.personalSettings') }}</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator class="my-1 h-px bg-border" />
                <DropdownMenuItem
                  :disabled="busy"
                  class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-control text-[var(--status-danger-fg)] outline-none data-[highlighted]:bg-[var(--status-danger-bg)] data-[disabled]:pointer-events-none data-[disabled]:opacity-45"
                  @select="emit('logout', accountTrigger)"
                >
                  <LogOut class="size-4" aria-hidden="true" />
                  <span>{{ translate('navigation.logout') }}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
        </template>
      </div>
    </aside>

    <!-- 右侧 Inset 内嵌圆角纯净白画布 -->
    <main
      id="workspace-content"
      ref="content"
      tabindex="-1"
      :class="
        cn(
          'flex flex-1 min-w-0 flex-col focus:outline-none',
          editing
            ? 'h-dvh overflow-hidden'
            : 'my-2 mr-2 overflow-x-clip rounded-xl border border-border bg-[var(--surface-canvas)] shadow-[var(--shadow-xs)]'
        )
      "
    >
      <slot />
    </main>
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import {
  Activity,
  ArrowLeft,
  Building2,
  Check,
  ChevronsUpDown,
  Cpu,
  Download,
  Gauge,
  KeyRound,
  ListChecks,
  LogIn,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Shield,
  SlidersHorizontal,
  Sun,
  User,
  UserCheck,
  UserCog,
  Users,
} from '@lucide/vue'
import Avatar from '@/components/ui/Avatar.vue'
import Button from '@/components/ui/Button.vue'
import { cn } from '@/lib/utils'
import { useLocale } from '../i18n'
import { useSession } from '../identity/session'
import { useScreenStore } from '@/store/screen'
import AppIcon from '../ui/AppIcon.vue'
import LanguageSelect from '../ui/LanguageSelect.vue'
import type { NavItem, SettingsNavItem } from '../ui/app-navigation'
import type { View } from '../shared/page-location'
import { useTheme } from './use-theme'
import { useWorkspaceScope } from './workspace-scope'

const props = defineProps<{
  active: View
  currentView: View
  title: string
  items: NavItem[]
  settingsScopeItems?: SettingsNavItem[]
  settingsPlatformItems?: SettingsNavItem[]
  settingsMode?: boolean
  userName: string
  guest?: boolean
  loginBusy?: boolean
  management?: boolean
  taskEntryView?: 'tasks' | 'schedules'
  canDownloads?: boolean
  busy: boolean
  editing: boolean
}>()

const emit = defineEmits<{
  navigate: [view: View]
  backWorkspace: []
  intent: [view: View]
  ssoLogin: []
  requestLogin: [trigger: HTMLElement | null]
  accountSecurity: [trigger: HTMLElement | null]
  logout: [trigger: HTMLElement | null]
  openCommand: [trigger: HTMLElement | null]
  changeScope: [scope: string]
}>()

const settingsIcons: Partial<Record<View, Component>> = {
  ai: Cpu,
  'ai-features': SlidersHorizontal,
  'ai-logs': Activity,
  'ai-policies': Shield,
  settings: Users,
  'settings-users': UserCheck,
  'settings-roles': KeyRound,
  'settings-security': Shield,
  runtime: Gauge,
}

const SIDEBAR_COLLAPSE_KEY = 'pagecraft:sidebar-collapsed'
const collapsed = ref(false)
try {
  collapsed.value = window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1'
} catch {
  // 忽略存储限制
}

function toggleCollapsed() {
  collapsed.value = !collapsed.value
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, collapsed.value ? '1' : '0')
  } catch {
    // 忽略存储限制
  }
}

const session = useSession()
const screen = useScreenStore()
const { locale, translate } = useLocale()
const { isDark, toggleTheme } = useTheme()
const { activeScope, currentWorkspace } = useWorkspaceScope()
const isEn = computed(() => locale.value === 'en-US')

const content = ref<HTMLElement>()
const accountTrigger = ref<HTMLElement | null>(null)

function navButtonClass(isActive: boolean) {
  return cn(
    'relative flex items-center gap-2 rounded-lg text-control font-medium transition-colors duration-[var(--motion-fast)] cursor-pointer',
    collapsed.value ? 'size-8 justify-center mx-auto px-0' : 'min-h-[32px] w-full px-2.5',
    isActive
      ? 'bg-secondary text-foreground font-semibold [&_svg]:text-foreground'
      : 'text-[var(--text-secondary)] hover:bg-secondary/65 hover:text-foreground [&_svg]:text-muted-foreground'
  )
}

function onGlobalKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing) return
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    if (screen.screening) return
    const dialogs = document.querySelectorAll('[aria-modal="true"], dialog[open]')
    if (Array.from(dialogs).some((dialog) => dialog.getClientRects().length)) return
    emit('openCommand', document.activeElement as HTMLElement | null)
  } else if ((event.ctrlKey || event.metaKey) && event.key === '\\' && !props.editing) {
    event.preventDefault()
    toggleCollapsed()
  }
}

onMounted(() => window.addEventListener('keydown', onGlobalKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onGlobalKeydown))

watch(
  () => props.currentView,
  async () => {
    await nextTick()
    if (!props.editing) content.value?.focus()
  }
)
</script>
