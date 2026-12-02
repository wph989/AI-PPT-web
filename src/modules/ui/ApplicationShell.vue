<template>
  <div class="application-shell min-h-dvh flex flex-col bg-background text-foreground">
    <a
      class="skip-link"
      href="#workspace-content"
      :inert="editing || undefined"
      @click.prevent="content?.focus()"
      >跳到主要内容</a
    >

    <header
      v-show="!editing"
      class="app-topbar sticky top-0 z-20 flex h-[54px] items-center justify-between gap-4 border-b border-border/80 bg-background/85 px-[var(--workspace-gutter)] backdrop-blur-md"
      :inert="editing || undefined"
    >
      <div class="flex items-center gap-6 min-w-0">
        <button
          type="button"
          class="inline-flex items-center gap-2.5 rounded-lg px-1.5 py-1 text-sm font-semibold tracking-tight text-foreground hover:bg-accent transition-colors cursor-pointer shrink-0"
          aria-label="页序首页"
          @click="emit('navigate', 'home')"
        >
          <span
            class="inline-flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-xs"
            aria-hidden="true"
          >
            <svg class="size-4" viewBox="0 0 20 20" fill="none">
              <rect
                x="3"
                y="4"
                width="14"
                height="10"
                rx="2"
                stroke="currentColor"
                stroke-width="1.6"
              />
              <path
                d="M6.5 16.5h7"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
              />
            </svg>
          </span>
          <span class="text-[15px]">页序</span>
        </button>

        <nav class="topbar-nav flex items-center gap-1" aria-label="主工作区">
          <button
            v-for="item in items"
            :key="item.key"
            type="button"
            :class="
              cn(
                'topbar-nav-link inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap',
                active === item.key
                  ? 'bg-secondary text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground'
              )
            "
            :aria-current="active === item.key ? 'page' : undefined"
            @pointerenter="emit('intent', item.key)"
            @focus="emit('intent', item.key)"
            @click="emit('navigate', item.key)"
          >
            <AppIcon :name="item.icon" />
            <span>{{ item.label }}</span>
          </button>
        </nav>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <button
          type="button"
          aria-label="设置与后台"
          title="任务队列、AI 模型配置、团队与权限设置"
          :aria-current="management ? 'page' : undefined"
          :class="
            cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
              management
                ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                : 'border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground'
            )
          "
          @pointerenter="emit('intent', 'console')"
          @focus="emit('intent', 'console')"
          @click="emit('navigate', 'console')"
        >
          <Settings class="size-3.5" aria-hidden="true" />
          <span>设置</span>
        </button>

        <DropdownMenuRoot :modal="false">
          <DropdownMenuTrigger as-child>
            <button
              type="button"
              aria-label="账号菜单"
              :title="userName"
              class="inline-flex items-center gap-2 rounded-full border border-border bg-card py-1 pl-1 pr-2.5 text-sm text-foreground shadow-2xs hover:bg-accent/70 transition-colors cursor-pointer"
            >
              <Avatar :fallback="userName.slice(0, 1)" size="sm" />
              <span class="max-w-28 truncate text-xs font-medium">{{ userName }}</span>
              <ChevronDown class="size-3.5 text-muted-foreground" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent
              align="end"
              :side-offset="8"
              class="z-[65] min-w-44 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg"
            >
              <DropdownMenuItem
                class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-accent"
                @select="emit('navigate', 'console')"
              >
                <Settings class="size-4 text-muted-foreground" aria-hidden="true" />
                <span>设置与后台</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                v-if="canDownloads"
                class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-accent"
                @select="emit('navigate', 'downloads')"
              >
                <Download class="size-4 text-muted-foreground" aria-hidden="true" />
                <span>导出与下载记录</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator class="my-1 h-px bg-border" />
              <DropdownMenuItem
                :disabled="busy"
                class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-red-600 outline-none data-[highlighted]:bg-red-50 data-[disabled]:opacity-50"
                @select="emit('logout')"
              >
                <LogOut class="size-4" aria-hidden="true" />
                <span>退出登录</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
      </div>
    </header>

    <main
      id="workspace-content"
      ref="content"
      class="flex-1 min-w-0 focus:outline-none"
      tabindex="-1"
    >
      <slot />
    </main>
  </div>
</template>
<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { ChevronDown, Download, LogOut, Settings } from '@lucide/vue'
import Avatar from '@/components/ui/Avatar.vue'
import { cn } from '@/lib/utils'
import AppIcon, { type AppIconName } from './AppIcon.vue'
import type { View } from '../shared/page-location'

export type NavItem = { key: View; label: string; icon: AppIconName }

const props = defineProps<{
  active: View
  title: string
  items: NavItem[]
  userName: string
  management?: boolean
  canDownloads?: boolean
  busy: boolean
  editing: boolean
}>()

const emit = defineEmits<{
  navigate: [view: View]
  intent: [view: View]
  logout: []
}>()

const content = ref<HTMLElement>()

watch(
  () => props.active,
  async () => {
    await nextTick()
    if (!props.editing) content.value?.focus()
  }
)
</script>
