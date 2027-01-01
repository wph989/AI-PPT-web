<template>
  <div class="studio-app-shell flex min-h-dvh text-foreground selection:bg-blue-500/20">
    <!-- 只移动焦点，避免锚点覆盖当前页面的哈希路由。 -->
    <a class="skip-link" href="#studio-main-window" @click.prevent="mainWindow?.focus()">
      {{ isEn ? 'Skip to main content' : '跳至主内容区' }}
    </a>

    <aside
      v-if="!store.isFullscreenEditor.value && (store.state.route !== 'chat' || !collapsed)"
      :aria-label="isEn ? 'Primary Navigation' : '主导航栏'"
      :class="[
        'sticky top-0 flex h-dvh shrink-0 flex-col justify-between py-3 select-none transition-[width,padding] duration-250 ease-[var(--ease-spring)]',
        collapsed ? 'w-[60px] px-2' : 'w-[234px] px-3',
      ]"
    >
      <!-- Top Section: Brand + Scope + Command + Nav -->
      <div class="flex min-h-0 flex-1 flex-col gap-3">
        <!-- Brand Header -->
        <div
          class="flex items-center justify-between gap-1"
          :class="collapsed ? 'flex-col gap-2' : 'px-1'"
        >
          <button
            type="button"
            class="group inline-flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg py-1 text-left"
            :aria-label="collapsed ? (isEn ? 'PageCraft home' : '页序主页') : undefined"
            @click="store.navigate('home')"
          >
            <span
              class="grid size-7.5 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-blue-600 via-sky-600 to-blue-700 text-white shadow-[0_4px_12px_-2px_rgba(13,148,136,0.45)] ring-1 ring-white/25 transition-transform duration-200 ease-[var(--ease-spring)] group-hover:scale-105 group-hover:-rotate-3"
            >
              <Layers class="size-4" aria-hidden="true" />
            </span>
            <div v-if="!collapsed" class="flex min-w-0 items-center gap-1.5">
              <span class="truncate text-[15px] font-semibold tracking-[-0.025em] text-foreground">
                {{ isEn ? 'PageCraft' : '页序' }}
              </span>
              <span
                class="rounded-md border border-blue-500/25 bg-blue-500/12 px-1.5 py-0.5 font-mono text-[9.5px] font-bold tracking-wider text-blue-800 dark:border-blue-400/30 dark:bg-blue-400/14 dark:text-blue-300"
              >
                STUDIO
              </span>
            </div>
          </button>

          <button
            type="button"
            :title="
              collapsed
                ? isEn
                  ? 'Expand sidebar (Ctrl+\\)'
                  : '展开侧栏 (Ctrl+\\)'
                : isEn
                  ? 'Collapse sidebar (Ctrl+\\)'
                  : '收起侧栏 (Ctrl+\\)'
            "
            :aria-label="
              collapsed
                ? isEn
                  ? 'Expand sidebar'
                  : '展开侧栏'
                : isEn
                  ? 'Collapse sidebar'
                  : '收起侧栏'
            "
            class="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-all hover:bg-slate-900/[0.06] hover:text-foreground active:scale-95 dark:hover:bg-white/[0.08]"
            @click="store.state.sidebarCollapsed = !collapsed"
          >
            <PanelLeftOpen v-if="collapsed" class="size-4" aria-hidden="true" />
            <PanelLeftClose v-else class="size-4" aria-hidden="true" />
          </button>
        </div>

        <!-- Workspace Scope Switcher -->
        <div v-if="session.me && !collapsed">
          <DropdownMenuRoot :modal="false">
            <DropdownMenuTrigger as-child>
              <button
                type="button"
                :aria-label="isEn ? 'Switch workspace' : '切换工作空间'"
                class="flex h-8.5 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-900/[0.08] bg-white/80 px-2.5 text-[12.5px] font-medium text-foreground shadow-2xs backdrop-blur-md transition-all hover:border-blue-600/35 hover:bg-white dark:border-white/[0.1] dark:bg-white/[0.05] dark:hover:border-blue-400/35 dark:hover:bg-white/[0.08]"
              >
                <span class="flex min-w-0 items-center gap-2">
                  <span
                    :class="[
                      'grid size-4.5 shrink-0 place-items-center rounded-md text-[10px] font-bold text-white shadow-2xs',
                      currentWorkspace
                        ? 'bg-gradient-to-br from-blue-500 to-emerald-600'
                        : 'bg-gradient-to-br from-sky-600 to-blue-700',
                    ]"
                  >
                    {{ currentWorkspace ? currentWorkspace.name.slice(0, 1) : isEn ? 'P' : '个' }}
                  </span>
                  <span class="truncate">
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
                class="studio-menu z-50 w-56 rounded-xl border border-border bg-popover/95 p-1.5 text-popover-foreground shadow-[var(--shadow-floating)] backdrop-blur-xl"
              >
                <div class="px-2 py-1 text-[11px] font-medium text-muted-foreground">
                  {{ isEn ? 'Switch Scope' : '切换空间归属' }}
                </div>
                <DropdownMenuItem
                  class="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] outline-none transition-colors data-[highlighted]:bg-secondary"
                  @select="setWorkspaceScope('personal')"
                >
                  <span class="flex items-center gap-2">
                    <User class="size-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>{{ isEn ? 'Personal Workspace' : '个人工作空间' }}</span>
                  </span>
                  <Check
                    v-if="activeScope === 'personal'"
                    class="size-3.5 text-blue-600 dark:text-blue-400"
                    aria-hidden="true"
                  />
                </DropdownMenuItem>

                <template v-if="session.workspaces.length">
                  <DropdownMenuSeparator class="my-1 h-px bg-border" />
                  <div class="px-2 py-1 text-[11px] font-medium text-muted-foreground">
                    {{ isEn ? 'Team Spaces' : '团队协作空间' }}
                  </div>
                  <DropdownMenuItem
                    v-for="ws in session.workspaces"
                    :key="ws.id"
                    class="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] outline-none transition-colors data-[highlighted]:bg-secondary"
                    @select="setWorkspaceScope(ws.id)"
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
                      class="size-3.5 shrink-0 text-blue-600 dark:text-blue-400"
                      aria-hidden="true"
                    />
                  </DropdownMenuItem>
                </template>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
        </div>

        <!-- Quick Command Trigger (Ctrl+K) -->
        <div>
          <button
            type="button"
            :title="isEn ? 'Quick Search & Commands (Ctrl+K)' : '搜索与命令面板 (Ctrl+K)'"
            :aria-label="isEn ? 'Search commands' : '搜索与命令面板'"
            :class="[
              'group flex cursor-pointer items-center rounded-xl border border-slate-900/[0.07] bg-white/70 text-muted-foreground backdrop-blur-md transition-all hover:border-blue-600/35 hover:bg-white hover:text-foreground hover:shadow-2xs active:scale-[0.985] dark:border-white/[0.08] dark:bg-white/[0.04] dark:hover:border-blue-400/35 dark:hover:bg-white/[0.08]',
              collapsed
                ? 'mx-auto size-8.5 justify-center'
                : 'h-8.5 w-full justify-between px-2.5 text-[12px]',
            ]"
            @click="store.state.commandOpen = true"
          >
            <span class="flex items-center gap-2">
              <Search
                class="size-3.5 shrink-0 transition-transform duration-150 group-hover:scale-110 group-hover:text-blue-600 dark:group-hover:text-blue-400"
                aria-hidden="true"
              />
              <span v-if="!collapsed">{{ isEn ? 'Quick jump…' : '快速搜索与指令…' }}</span>
            </span>
            <kbd
              v-if="!collapsed"
              class="rounded border border-border bg-secondary/80 px-1.5 py-0.5 font-mono text-[10px] leading-none"
            >
              Ctrl K
            </kbd>
          </button>
        </div>

        <!-- Primary Navigation -->
        <nav class="flex flex-1 flex-col gap-0.5 overflow-y-auto pt-1">
          <div
            v-if="!collapsed"
            class="px-2.5 pb-1 text-[10.5px] font-semibold tracking-wider text-muted-foreground/85 uppercase"
          >
            {{ isEn ? 'Studio' : '创作与资产' }}
          </div>

          <button
            v-for="item in primaryItems"
            :key="item.route"
            type="button"
            :title="collapsed ? item.label : undefined"
            :aria-label="item.label"
            :aria-current="store.state.route === item.route ? 'page' : undefined"
            :class="navItemClass(store.state.route === item.route)"
            @click="store.navigate(item.route)"
          >
            <span
              v-if="store.state.route === item.route && !collapsed"
              class="absolute left-1 h-4 w-[3px] rounded-full bg-gradient-to-b from-blue-500 to-sky-600"
              aria-hidden="true"
            />
            <component
              :is="item.icon"
              :class="[
                'size-4 shrink-0 transition-transform duration-200 ease-[var(--ease-spring)] group-hover:scale-110',
                store.state.route === item.route && 'text-blue-600 dark:text-blue-400',
              ]"
              aria-hidden="true"
            />
            <span v-if="!collapsed" class="truncate">{{ item.label }}</span>
          </button>

          <template v-if="session.me">
            <div
              v-if="!collapsed"
              class="mt-4 px-2.5 pb-1 text-[10.5px] font-semibold tracking-wider text-muted-foreground/85 uppercase"
            >
              {{ isEn ? 'Delivery' : '任务与交付' }}
            </div>
            <button
              v-for="item in deliveryItems"
              :key="item.route"
              type="button"
              :title="collapsed ? item.label : undefined"
              :aria-current="store.state.route === item.route ? 'page' : undefined"
              :class="navItemClass(store.state.route === item.route)"
              @click="store.navigate(item.route)"
            >
              <span
                v-if="store.state.route === item.route && !collapsed"
                class="absolute left-1 h-4 w-[3px] rounded-full bg-gradient-to-b from-blue-500 to-sky-600"
                aria-hidden="true"
              />
              <component
                :is="item.icon"
                :class="[
                  'size-4 shrink-0 transition-transform duration-200 ease-[var(--ease-spring)] group-hover:scale-110',
                  store.state.route === item.route && 'text-blue-600 dark:text-blue-400',
                ]"
                aria-hidden="true"
              />
              <span v-if="!collapsed" class="truncate">{{ item.label }}</span>
            </button>
          </template>
        </nav>
      </div>

      <!-- Bottom Utility Area: Settings Modal Trigger + Theme/Locale + Account -->
      <div
        class="flex flex-col gap-1.5 border-t border-slate-900/[0.07] pt-2.5 dark:border-white/[0.08]"
      >
        <!-- Notion / Cursor 式设置模态窗入口（不离开当前页面） -->
        <button
          type="button"
          :title="isEn ? 'Settings & AI Models (Ctrl+,)' : '设置与 AI 模型中心 (Ctrl+,)'"
          :aria-label="isEn ? 'Settings & AI Models' : '设置与模型'"
          :class="navItemClass(store.state.settingsOpen)"
          @click="
            session.me
              ? store.openSettings('providers')
              : store.openLogin(
                  isEn ? 'Sign in to configure AI models.' : '登录后即可配置 AI 模型服务商。'
                )
          "
        >
          <SlidersHorizontal
            :class="[
              'size-4 shrink-0 transition-transform duration-200 group-hover:rotate-12',
              store.state.settingsOpen && 'text-blue-600 dark:text-blue-400',
            ]"
            aria-hidden="true"
          />
          <template v-if="!collapsed">
            <span class="flex-1 truncate text-left">
              {{ isEn ? 'Settings & AI' : '设置与模型' }}
            </span>
            <kbd
              class="rounded border border-slate-900/[0.09] bg-white/75 px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted-foreground dark:border-white/[0.12] dark:bg-white/[0.05]"
            >
              Ctrl ,
            </kbd>
          </template>
        </button>

        <!-- Theme & Language Controls -->
        <div
          class="flex items-center justify-between gap-1 px-1"
          :class="collapsed && 'flex-col gap-1.5'"
        >
          <button
            type="button"
            :title="toggleLabel"
            :aria-label="toggleLabel"
            class="group inline-flex size-7.5 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-all hover:bg-white/80 hover:text-foreground hover:shadow-2xs active:scale-90 dark:hover:bg-white/[0.08]"
            @click="toggleTheme($event)"
          >
            <Sun
              v-if="isDark"
              class="size-3.5 text-amber-300 transition-transform duration-300 group-hover:rotate-45"
              aria-hidden="true"
            />
            <Moon
              v-else
              class="size-3.5 text-sky-700 transition-transform duration-300 group-hover:-rotate-12"
              aria-hidden="true"
            />
          </button>

          <button
            v-if="!collapsed"
            type="button"
            class="inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11.5px] font-medium text-muted-foreground transition-all hover:bg-white/80 hover:text-foreground dark:hover:bg-white/[0.08]"
            @click="toggleLanguage()"
          >
            <Globe class="size-3" aria-hidden="true" />
            <span>{{ isEn ? '中文' : 'EN' }}</span>
          </button>
        </div>

        <!-- User Profile or Guest Sign-In -->
        <template v-if="session.me">
          <DropdownMenuRoot :modal="false">
            <DropdownMenuTrigger as-child>
              <button
                type="button"
                :class="[
                  'group flex cursor-pointer items-center gap-2.5 rounded-xl p-1.5 min-w-0 text-left transition-all hover:bg-white/80 hover:shadow-2xs dark:hover:bg-white/[0.07]',
                  collapsed ? 'mx-auto justify-center' : 'w-full',
                ]"
                :aria-label="collapsed ? (isEn ? 'Account menu' : '账号菜单') : undefined"
              >
                <span
                  class="grid size-7.5 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 via-sky-600 to-blue-700 text-[11.5px] font-semibold text-white shadow-xs ring-2 ring-white/80 transition-transform group-hover:scale-105 dark:ring-white/15"
                >
                  {{ (session.me.user.displayName || 'U').slice(0, 1).toUpperCase() }}
                </span>
                <div v-if="!collapsed" class="min-w-0 flex-1">
                  <div class="truncate text-[12.5px] font-medium leading-tight text-foreground">
                    {{ session.me.user.displayName }}
                  </div>
                  <div class="mt-0.5 truncate text-[11px] leading-tight text-muted-foreground">
                    {{
                      currentWorkspace
                        ? currentWorkspace.name
                        : isEn
                          ? 'Personal Space'
                          : '个人工作空间'
                    }}
                  </div>
                </div>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent
                align="start"
                side="top"
                :side-offset="6"
                class="studio-menu z-50 w-52 rounded-xl border border-border bg-popover/95 p-1.5 text-popover-foreground shadow-[var(--shadow-floating)] backdrop-blur-xl"
              >
                <DropdownMenuItem
                  class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] outline-none data-[highlighted]:bg-secondary"
                  @select="store.openSettings('profile')"
                >
                  <Shield class="size-3.5 text-muted-foreground" aria-hidden="true" />
                  <span>{{ isEn ? 'Account & Security' : '个人资料与登录安全' }}</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] outline-none data-[highlighted]:bg-secondary"
                  @select="store.openSettings('providers')"
                >
                  <SlidersHorizontal class="size-3.5 text-muted-foreground" aria-hidden="true" />
                  <span>{{ isEn ? 'AI Models & Settings' : 'AI 模型与系统设置' }}</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator class="my-1 h-px bg-border" />
                <DropdownMenuItem
                  class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] text-destructive outline-none data-[highlighted]:bg-destructive/10"
                  @select="session.logout()"
                >
                  <LogOut class="size-3.5" aria-hidden="true" />
                  <span>{{ isEn ? 'Sign Out' : '退出登录' }}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
        </template>
        <button
          v-else
          type="button"
          :class="[
            'btn-aurora flex cursor-pointer items-center justify-center gap-2 rounded-xl text-[12.5px] font-semibold',
            collapsed ? 'mx-auto size-8.5' : 'h-9 w-full px-3',
          ]"
          :aria-label="isEn ? 'Sign In' : '登录工作台'"
          @click="store.openLogin()"
        >
          <LogIn class="size-3.5 shrink-0" aria-hidden="true" />
          <span v-if="!collapsed">{{ isEn ? 'Sign In' : '登录工作台' }}</span>
        </button>
      </div>
    </aside>

    <!-- 右侧主工作窗：内嵌圆角流光悬浮窗口（Inset Window），沉浸画布态自动全屏铺满 -->
    <main
      id="studio-main-window"
      ref="mainWindow"
      tabindex="-1"
      :class="[
        'flex min-w-0 flex-1 flex-col outline-none',
        store.isFullscreenEditor.value || store.state.route === 'chat'
          ? 'h-dvh overflow-hidden bg-background'
          : 'max-h-dvh p-2.5 pl-0',
      ]"
    >
      <div
        :class="[
          'flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-clip',
          !store.isFullscreenEditor.value && store.state.route !== 'chat' && 'studio-inset-window',
        ]"
      >
        <slot />
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, useTemplateRef, watch } from 'vue'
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
  BookOpen,
  Building2,
  Check,
  ChevronsUpDown,
  Download,
  Globe,
  Layers,
  LayoutTemplate,
  LogIn,
  LogOut,
  MessageSquareText,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Sun,
  User,
} from '@lucide/vue'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import { useTheme } from '@/modules/shell/use-theme'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import { useStudioStore, type StudioRoute } from '../state/studio-store'

const store = useStudioStore()
const session = useSession()
const { activeScope, currentWorkspace, setWorkspaceScope } = useWorkspaceScope()
watch([activeScope, () => session.me?.user.id], ([, userId], [, previousUserId]) => {
  // 所选资料和模板属于原空间，切换后不能随新文稿一起提交。
  store.state.composerLibraries = []
  store.state.composerTemplateVersionId = null
  store.state.composerTemplateName = ''
  if (previousUserId && previousUserId !== userId) store.state.composerTopic = ''
})
const { isDark, toggleLabel, toggleTheme } = useTheme()
const mainWindow = useTemplateRef<HTMLElement>('mainWindow')
const { locale, setLocale } = useLocale()

const isEn = computed(() => locale.value === 'en-US')
const collapsed = computed(() => store.state.sidebarCollapsed)

const primaryItems = computed(() =>
  [
    {
      route: 'home' as StudioRoute,
      label: isEn.value ? 'Creation Home' : '创作主页',
      icon: Sparkles,
    },
    {
      route: 'chat' as StudioRoute,
      label: isEn.value ? 'AI Chat' : '通用对话',
      icon: MessageSquareText,
    },
    {
      route: 'templates' as StudioRoute,
      label: isEn.value ? 'Templates' : '模板画廊',
      icon: LayoutTemplate,
    },
    {
      route: 'knowledge' as StudioRoute,
      label: isEn.value ? 'Knowledge Base' : '知识库',
      icon: BookOpen,
    },
  ].filter(
    (item) =>
      !session.me ||
      (item.route === 'chat'
        ? session.me.personalActions.includes('authoring.read')
        : visibleMenuIds.value.includes(item.route))
  )
)

const deliveryItems = computed(() =>
  [
    {
      route: 'tasks' as StudioRoute,
      label: isEn.value ? 'Tasks & Schedules' : '任务与定时',
      icon: Activity,
    },
    {
      route: 'downloads' as StudioRoute,
      label: isEn.value ? 'Exports' : '导出中心',
      icon: Download,
    },
  ].filter((item) => !session.me || visibleMenuIds.value.includes(item.route))
)
const visibleMenuIds = computed(
  () =>
    (session.me as (typeof session.me & { menuIds?: string[] }) | null)?.menuIds ?? [
      'home',
      'templates',
      'knowledge',
      'tasks',
      'downloads',
    ]
)

function navItemClass(active: boolean) {
  return [
    'group relative flex cursor-pointer items-center gap-2.5 rounded-xl text-[13px] transition-all duration-180 ease-[var(--ease-apple)] active:scale-[0.98]',
    collapsed.value ? 'mx-auto size-8.5 justify-center' : 'h-9 w-full pl-3.5 pr-2.5',
    active
      ? 'bg-white/95 font-semibold text-foreground shadow-[0_2px_8px_-2px_rgba(15,23,42,0.08)] ring-1 ring-slate-900/[0.07] dark:bg-white/[0.1] dark:ring-white/[0.12]'
      : 'text-muted-foreground hover:bg-white/60 hover:text-foreground dark:hover:bg-white/[0.06]',
  ]
}

function toggleLanguage() {
  setLocale(isEn.value ? 'zh-CN' : 'en-US')
}
</script>
