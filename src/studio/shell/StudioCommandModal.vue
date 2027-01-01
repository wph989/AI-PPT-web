<template>
  <Dialog
    :open="store.state.commandOpen"
    :labelledby="titleId"
    close-on-outside
    class="max-w-[560px] p-0 overflow-hidden"
    @dismiss="store.state.commandOpen = false"
  >
    <div>
      <DialogTitle :id="titleId" tabindex="-1" class="sr-only">
        {{ isEn ? 'Command Palette' : '全局命令与跳转面板' }}
      </DialogTitle>
      <div class="studio-subhero-teal flex items-center gap-2.5 border-b border-border px-4 py-3.5">
        <Search class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          v-model="query"
          autofocus
          type="text"
          :aria-label="isEn ? 'Search commands' : '搜索指令'"
          :placeholder="
            isEn
              ? 'Type a command or jump to workspace, models, knowledge…'
              : '输入指令或快速跳转：模型服务商、知识库、空白画布…'
          "
          class="w-full bg-transparent text-[13.5px] text-foreground placeholder:text-muted-foreground outline-none"
          @keydown.down.prevent="move(1)"
          @keydown.up.prevent="move(-1)"
          @keydown.enter.prevent="runActive()"
        />
        <kbd
          class="shrink-0 rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
        >
          ESC
        </kbd>
      </div>

      <div
        ref="results"
        class="workspace-scroll-region max-h-[min(460px,60dvh)] space-y-3 overflow-y-auto p-2"
      >
        <template v-if="groupedCommands.length">
          <div v-for="group in groupedCommands" :key="group.category" class="space-y-0.5">
            <div class="px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
              {{ group.category }}
            </div>
            <button
              v-for="cmd in group.items"
              :key="cmd.id"
              :data-command-id="cmd.id"
              type="button"
              :class="[
                'relative flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-[13px] transition-all',
                activeId === cmd.id
                  ? 'bg-blue-500/10 font-semibold text-foreground ring-1 ring-blue-600/25 dark:bg-blue-400/12'
                  : 'text-foreground/85 hover:bg-secondary/60',
              ]"
              @mouseenter="activeId = cmd.id"
              @focus="activeId = cmd.id"
              @click="execute(cmd)"
            >
              <span
                v-if="activeId === cmd.id"
                class="absolute left-1 h-4 w-[3px] rounded-full bg-gradient-to-b from-blue-500 to-sky-600"
                aria-hidden="true"
              />
              <span class="flex items-center gap-2.5 min-w-0 pl-1">
                <component
                  :is="cmd.icon"
                  :class="[
                    'size-4 shrink-0 transition-colors',
                    activeId === cmd.id
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-muted-foreground',
                  ]"
                  aria-hidden="true"
                />
                <span class="truncate">{{ cmd.label }}</span>
              </span>
              <kbd
                v-if="cmd.shortcut"
                class="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground"
              >
                {{ cmd.shortcut }}
              </kbd>
            </button>
          </div>
        </template>
        <div v-else class="py-10 text-center text-[13px] text-muted-foreground">
          {{ isEn ? 'No matching commands found.' : '未找到匹配的命令或页面' }}
        </div>
      </div>

      <!-- Bottom Keyboard Legend Footer -->
      <div
        class="flex items-center justify-between border-t border-border bg-secondary/35 px-4 py-2 text-[11px] text-muted-foreground"
      >
        <span>{{ isEn ? '↑↓ Navigate · Enter Run' : '↑↓ 上下切换 · Enter 立即执行' }}</span>
        <span class="font-mono">Ctrl + K</span>
      </div>
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { computed, nextTick, ref, useId, watch, type Component } from 'vue'
import {
  Activity,
  BookOpen,
  Cpu,
  Download,
  FilePlus2,
  LayoutTemplate,
  MessageSquareText,
  Moon,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Users,
} from '@lucide/vue'
import Dialog from '@/components/ui/Dialog.vue'
import { blankLocalPptistDocument } from '@/modules/exports/local-document'
import { useSession } from '@/modules/identity/session'
import { useLocale } from '@/modules/i18n'
import { useTheme } from '@/modules/shell/use-theme'
import { useStudioStore } from '../state/studio-store'

interface CommandEntry {
  id: string
  category: string
  label: string
  shortcut?: string
  icon: Component
  action: () => void
}

const store = useStudioStore()
const session = useSession()
const { isDark, toggleTheme } = useTheme()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const titleId = useId()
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

const query = ref('')
const activeId = ref('')
const results = ref<HTMLDivElement | null>(null)

const allCommands = computed<CommandEntry[]>(() => {
  const navCat = isEn.value ? 'Workspace' : '工作空间跳转'
  const aiCat = isEn.value ? 'Settings & AI Engine' : '设置与 AI 模型引擎'
  const actCat = isEn.value ? 'Quick Actions' : '快捷动作'

  return [
    {
      id: 'create-canvas',
      category: actCat,
      label: isEn.value ? 'New Blank 16:9 Presentation Canvas' : '新建空白 16:9 演示画布',
      icon: FilePlus2,
      action: () =>
        store.openLocalCanvas({
          title: isEn.value ? 'Untitled Presentation' : '未命名演示文稿',
          document: blankLocalPptistDocument(),
        }),
    },
    {
      id: 'toggle-theme',
      category: actCat,
      label: isDark.value
        ? isEn.value
          ? 'Switch to Studio Light Theme'
          : '切换至浅色工作室主题'
        : isEn.value
          ? 'Switch to Studio Dark Theme'
          : '切换至暗色工作室主题',
      icon: isDark.value ? Sun : Moon,
      action: () => toggleTheme(),
    },
    {
      id: 'nav-home',
      category: navCat,
      label: isEn.value ? 'AI Creation Studio & Decks' : 'AI 创作主页与文稿库',
      icon: Sparkles,
      action: () => store.navigate('home'),
    },
    {
      id: 'nav-chat',
      category: navCat,
      label: isEn.value ? 'AI Chat' : '通用对话',
      icon: MessageSquareText,
      action: () => store.navigate('chat'),
    },
    {
      id: 'nav-templates',
      category: navCat,
      label: isEn.value ? 'Presentation Template Gallery' : '精品演示模板画廊',
      icon: LayoutTemplate,
      action: () => store.navigate('templates'),
    },
    {
      id: 'nav-knowledge',
      category: navCat,
      label: isEn.value ? 'Knowledge Base & RAG Studio' : '知识库与分块检索工作台',
      icon: BookOpen,
      action: () => store.navigate('knowledge'),
    },
    {
      id: 'nav-tasks',
      category: navCat,
      label: isEn.value ? 'Tasks & Scheduled Automations' : '后台任务与定时规则',
      icon: Activity,
      action: () => store.navigate('tasks'),
    },
    {
      id: 'nav-downloads',
      category: navCat,
      label: isEn.value ? 'Published PPTX Exports' : 'PPTX 导出与下载中心',
      icon: Download,
      action: () => store.navigate('downloads'),
    },
    {
      id: 'set-providers',
      category: aiCat,
      label: isEn.value ? 'Model Providers & Remote Catalog' : '模型服务商与全量目录拉取',
      shortcut: 'Ctrl+,',
      icon: Cpu,
      action: () => store.openSettings('providers'),
    },
    {
      id: 'set-defaults',
      category: aiCat,
      label: isEn.value ? 'Default Capability Model Routing' : '默认功能模型绑定',
      icon: SlidersHorizontal,
      action: () => store.openSettings('defaults'),
    },
    {
      id: 'set-team',
      category: aiCat,
      label: isEn.value ? 'Teams, Members & Access Control' : '团队空间、成员与系统权限',
      icon: Users,
      action: () => store.openSettings('team'),
    },
  ].filter(
    (command) =>
      !command.id.startsWith('nav-') ||
      !session.me ||
      (command.id === 'nav-chat'
        ? session.me.personalActions.includes('authoring.read')
        : visibleMenuIds.value.includes(command.id.slice(4)))
  )
})

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return allCommands.value
  return allCommands.value.filter(
    (c) => c.label.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)
  )
})

const groupedCommands = computed(() => {
  const map = new Map<string, CommandEntry[]>()
  for (const item of filtered.value) {
    const arr = map.get(item.category) ?? []
    arr.push(item)
    map.set(item.category, arr)
  }
  return [...map.entries()].map(([category, items]) => ({ category, items }))
})

watch(
  filtered,
  (list) => {
    if (!list.some((item) => item.id === activeId.value)) {
      activeId.value = list[0]?.id ?? ''
    }
  },
  { immediate: true }
)

watch(
  () => store.state.commandOpen,
  (open) => {
    if (open) query.value = ''
  }
)

async function move(delta: number) {
  const list = filtered.value
  if (!list.length) return
  const idx = list.findIndex((c) => c.id === activeId.value)
  const next = (idx + delta + list.length) % list.length
  activeId.value = list[next]!.id
  // 保持输入焦点，同时让方向键选中的结果留在视野内。
  await nextTick()
  results.value
    ?.querySelector(`[data-command-id="${activeId.value}"]`)
    ?.scrollIntoView({ block: 'nearest' })
}

function execute(cmd: CommandEntry) {
  store.state.commandOpen = false
  cmd.action()
}

function runActive() {
  const target = filtered.value.find((c) => c.id === activeId.value)
  if (target) execute(target)
}
</script>
