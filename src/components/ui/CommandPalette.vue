<template>
  <Dialog
    v-if="open"
    :open="open"
    :trigger="trigger"
    :labelledby="titleId"
    close-on-outside
    class="max-w-[560px] !p-0 overflow-hidden"
    @dismiss="emit('close')"
  >
    <div class="flex flex-col">
      <DialogTitle :id="titleId" class="sr-only">{{
        isEn ? 'Command palette' : '全局命令面板'
      }}</DialogTitle>
      <div class="flex items-center gap-2.5 border-b border-border px-4 py-3">
        <Search class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          v-model="query"
          @keydown="onSearchKeydown"
          type="text"
          autofocus
          :placeholder="
            isEn
              ? 'Jump to workspace, create deck, switch scope or theme…'
              : '搜索命令、跳转工作区、新建文稿或切换空间与主题…'
          "
          :aria-label="isEn ? 'Command search' : '命令搜索'"
          class="w-full min-w-0 bg-transparent text-body text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
        <kbd
          class="rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
        >
          ESC
        </kbd>
      </div>

      <div ref="results" class="max-h-[380px] overflow-y-auto overscroll-contain p-2">
        <p
          v-if="!filteredCommands.length"
          role="status"
          class="px-3 py-8 text-center text-control text-muted-foreground"
        >
          {{ isEn ? 'No matching commands found.' : '未找到匹配的命令或入口。' }}
        </p>

        <template v-for="group in groupedCommands" :key="group.category">
          <div
            class="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase"
          >
            {{ group.category }}
          </div>
          <button
            v-for="cmd in group.items"
            :key="cmd.id"
            type="button"
            :data-active="activeIndex === cmd.flatIndex || undefined"
            class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-control text-foreground transition-colors hover:bg-secondary data-[active]:bg-secondary"
            @focus="activeIndex = cmd.flatIndex"
            @keydown.down.prevent="moveActive(1, true)"
            @keydown.up.prevent="moveActive(-1, true)"
            @click="execute(cmd)"
          >
            <span class="flex min-w-0 items-center gap-2.5">
              <component
                :is="cmd.icon"
                class="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span class="truncate font-medium">{{ cmd.label }}</span>
              <span v-if="cmd.hint" class="truncate text-supporting text-muted-foreground">
                · {{ cmd.hint }}
              </span>
            </span>
            <kbd
              v-if="cmd.shortcut"
              class="shrink-0 rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
            >
              {{ cmd.shortcut }}
            </kbd>
          </button>
        </template>
      </div>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { computed, ref, useId, watch, type Component } from 'vue'
import { DialogTitle } from 'reka-ui'
import {
  Activity,
  BookOpen,
  Bot,
  Building2,
  Cpu,
  Download,
  FilePlus2,
  FolderUp,
  Home,
  Languages,
  LayoutTemplate,
  ListChecks,
  LogOut,
  Moon,
  ScrollText,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  User,
  Users,
} from '@lucide/vue'
import Dialog from './Dialog.vue'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import { useTheme } from '@/modules/shell/use-theme'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import type { View } from '@/modules/shared/page-location'

export interface CommandAction {
  id: string
  category: string
  label: string
  hint?: string
  shortcut?: string
  icon: Component
  run: () => void
}

const props = defineProps<{
  open: boolean
  trigger?: HTMLElement | null
  taskEntryView?: 'tasks' | 'schedules'
  canDownloads?: boolean
  canStartDeck: boolean
}>()

const emit = defineEmits<{
  close: []
  logout: []
  navigate: [view: View]
  createBlank: []
  chooseImport: []
  focusPrompt: []
  changeScope: [scope: string]
}>()

const session = useSession()
const { locale, setLocale, translate } = useLocale()
const { isDark, toggleTheme } = useTheme()
const { activeScope } = useWorkspaceScope()
const isEn = computed(() => locale.value === 'en-US')

const query = ref('')
const titleId = useId()
const results = ref<HTMLElement>()
const activeIndex = ref(0)

watch(
  () => props.open,
  (opened) => {
    if (opened) {
      query.value = ''
      activeIndex.value = 0
    }
  }
)

const allCommands = computed<CommandAction[]>(() => {
  const catCreate = isEn.value ? 'Create' : '快速创作'
  const catNav = isEn.value ? 'Workspaces' : '工作区导航'
  const catSettings = isEn.value ? 'Settings & Platform' : '设置与平台管理'
  const catScope = isEn.value ? 'Scope & Preferences' : '空间与界面偏好'

  const items: CommandAction[] = [
    {
      id: 'ai-prompt',
      category: catCreate,
      label: isEn.value ? 'New AI Presentation from Topic' : '使用 AI 主题与资料起稿',
      hint: isEn.value ? 'Prompt & Knowledge RAG' : '智能大纲与知识库溯源',
      icon: Sparkles,
      run: () => emit('focusPrompt'),
    },
  ]
  if (props.canStartDeck && (!session.me || session.me.personalActions.includes('deck.create'))) {
    items.push({
      id: 'blank-deck',
      category: catCreate,
      label: isEn.value ? 'New Blank 16:9 Canvas' : '新建空白 16:9 演示文稿',
      hint: session.me
        ? isEn.value
          ? 'Cloud Studio'
          : '云端工作室'
        : isEn.value
          ? 'Instant Local Studio'
          : '免登录直达本地画布',
      icon: FilePlus2,
      run: () => emit('createBlank'),
    })
  }
  if (props.canStartDeck) {
    items.push({
      id: 'import-pptx',
      category: catCreate,
      label: isEn.value ? 'Import Local .pptx File' : '导入本地 .pptx 演示文稿',
      icon: FolderUp,
      run: () => emit('chooseImport'),
    })
  }
  items.push(
    {
      id: 'nav-home',
      category: catNav,
      label: isEn.value ? 'Workbench & Decks' : '工作台与全部文稿',
      icon: Home,
      run: () => emit('navigate', 'home'),
    },
    {
      id: 'nav-knowledge',
      category: catNav,
      label: isEn.value ? 'Knowledge Base Studio' : '知识库与检索工作台',
      icon: BookOpen,
      run: () => emit('navigate', 'knowledge'),
    },
    {
      id: 'nav-templates',
      category: catNav,
      label: isEn.value ? 'Brand Template Gallery' : '品牌母版画廊',
      icon: LayoutTemplate,
      run: () => emit('navigate', 'templates'),
    }
  )

  if (session.me) {
    const taskEntry = props.taskEntryView
    if (taskEntry) {
      items.push({
        id: 'nav-tasks',
        category: catNav,
        label: isEn.value ? 'Tasks & Schedules' : '后台任务与定时自动化',
        icon: ListChecks,
        run: () => emit('navigate', taskEntry),
      })
    }
    if (props.canDownloads) {
      items.push({
        id: 'nav-downloads',
        category: catNav,
        label: isEn.value ? 'Published PPTX Exports' : '已发布 PPTX 导出记录',
        icon: Download,
        run: () => emit('navigate', 'downloads'),
      })
    }
    items.push(
      {
        id: 'nav-ai-providers',
        category: catSettings,
        label: isEn.value ? 'Model Providers & Catalog' : '模型服务商与目录拉取',
        icon: Cpu,
        run: () => emit('navigate', 'ai'),
      },
      {
        id: 'nav-ai-features',
        category: catSettings,
        label: isEn.value ? 'Default Capability Models' : '默认功能模型绑定',
        icon: Bot,
        run: () => emit('navigate', 'ai-features'),
      },
      {
        id: 'nav-ai-logs',
        category: catSettings,
        label: isEn.value ? 'AI Call Logs' : 'AI 调用记录与耗时',
        icon: ScrollText,
        run: () => emit('navigate', 'ai-logs'),
      },
      {
        id: 'nav-teams',
        category: catSettings,
        label: isEn.value ? 'Teams & Members' : '团队与成员权限',
        icon: Users,
        run: () => emit('navigate', 'settings'),
      }
    )
    if (session.me.platformActions.includes('platform.identity.read')) {
      items.push({
        id: 'nav-users',
        category: catSettings,
        label: isEn.value ? 'Platform Users' : '系统账号管理',
        icon: User,
        run: () => emit('navigate', 'settings-users'),
      })
    }
    if (session.me.platformActions.includes('platform.roles.manage')) {
      items.push({
        id: 'nav-roles',
        category: catSettings,
        label: isEn.value ? 'Roles & Permissions' : '角色与权限矩阵',
        icon: ShieldCheck,
        run: () => emit('navigate', 'settings-roles'),
      })
    }
    if (
      session.me.personalActions.includes('ai.read') ||
      session.me.platformActions.includes('platform.ai.read') ||
      session.me.platformActions.includes('platform.ai.manage') ||
      session.me.platformActions.includes('platform.manage')
    ) {
      items.push({
        id: 'nav-ai-policies',
        category: catSettings,
        label: isEn.value ? 'AI Policies & Agent Budgets' : 'AI 策略与 Agent 预算',
        icon: SlidersHorizontal,
        run: () => emit('navigate', 'ai-policies'),
      })
    }
    if (
      session.me.platformActions.includes('runtime.read') ||
      session.me.platformActions.includes('platform.status.read') ||
      session.me.platformActions.includes('queue.read') ||
      session.me.platformActions.includes('platform.manage')
    ) {
      items.push({
        id: 'nav-runtime',
        category: catSettings,
        label: isEn.value ? 'Runtime & Quotas' : '运行监控与配额',
        icon: Activity,
        run: () => emit('navigate', 'runtime'),
      })
    }

    if (activeScope.value !== 'personal') {
      items.push({
        id: 'scope-personal',
        category: catScope,
        label: isEn.value ? 'Switch to Personal Workspace' : '切换到：个人工作空间',
        icon: User,
        run: () => emit('changeScope', 'personal'),
      })
    }
    for (const ws of session.workspaces) {
      if (ws.id !== activeScope.value) {
        items.push({
          id: `scope-${ws.id}`,
          category: catScope,
          label: isEn.value ? `Switch to Team: ${ws.name}` : `切换到团队空间：${ws.name}`,
          icon: Building2,
          run: () => emit('changeScope', ws.id),
        })
      }
    }
  }

  items.push(
    {
      id: 'toggle-theme',
      category: catScope,
      label: isDark.value
        ? isEn.value
          ? 'Switch to Cold Zinc Light Theme'
          : '切换为：冷锌极简浅色主题'
        : isEn.value
          ? 'Switch to Obsidian Dark Theme'
          : '切换为：深曜暗色主题',
      icon: isDark.value ? Sun : Moon,
      run: () => toggleTheme(),
    },
    {
      id: 'toggle-locale',
      category: catScope,
      label: isEn.value ? '切换界面语言为：简体中文' : 'Switch Language to English',
      icon: Languages,
      run: () => setLocale(isEn.value ? 'zh-CN' : 'en-US'),
    }
  )

  if (session.me) {
    items.push({
      id: 'logout',
      category: catScope,
      label: translate('navigation.logout'),
      icon: LogOut,
      run: () => emit('logout'),
    })
  }
  return items
})

const filteredCommands = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return allCommands.value
  return allCommands.value.filter(
    (cmd) =>
      cmd.label.toLowerCase().includes(q) ||
      cmd.category.toLowerCase().includes(q) ||
      (cmd.hint && cmd.hint.toLowerCase().includes(q))
  )
})

watch(filteredCommands, () => {
  activeIndex.value = 0
})

const groupedCommands = computed(() => {
  const groups: Array<{
    category: string
    items: Array<CommandAction & { flatIndex: number }>
  }> = []
  let idx = 0
  for (const item of filteredCommands.value) {
    let group = groups.find((g) => g.category === item.category)
    if (!group) {
      group = { category: item.category, items: [] }
      groups.push(group)
    }
    group.items.push({ ...item, flatIndex: idx++ })
  }
  return groups
})

function execute(cmd: CommandAction) {
  emit('close')
  cmd.run()
}

function moveActive(step: number, focus = false) {
  const count = filteredCommands.value.length
  if (!count) return
  activeIndex.value = (activeIndex.value + step + count) % count
  const button = results.value?.querySelectorAll('button')[activeIndex.value]
  if (focus) button?.focus()
  else button?.scrollIntoView({ block: 'nearest' })
}

function onSearchKeydown(event: KeyboardEvent) {
  // 输入法确认候选词和按钮原生回车都不能触发搜索框的默认命令。
  if (event.isComposing || event.defaultPrevented) return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    moveActive(event.key === 'ArrowDown' ? 1 : -1)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const target = filteredCommands.value[activeIndex.value]
    if (target) execute(target)
  }
}
</script>
