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
      class="app-topbar sticky top-0 z-20 flex h-[54px] items-center justify-between gap-4 border-b border-border bg-white/82 px-[var(--workspace-gutter)] backdrop-blur-xl backdrop-saturate-180"
      :inert="editing || undefined"
    >
      <div class="flex items-center gap-5 min-w-0">
        <button
          type="button"
          class="inline-flex items-center gap-2.5 rounded-md px-1.5 py-1 text-[15px] font-semibold tracking-[-0.015em] text-foreground hover:bg-accent/70 transition-colors duration-[160ms] ease-[var(--ease-apple)] cursor-pointer shrink-0"
          aria-label="页序首页"
          @click="emit('navigate', 'home')"
        >
          <span
            class="inline-flex size-[26px] items-center justify-center rounded-sm bg-foreground text-background"
            aria-hidden="true"
          >
            <svg class="size-3.5" viewBox="0 0 20 20" fill="none">
              <rect
                x="2.75"
                y="3.75"
                width="14.5"
                height="10.25"
                rx="2"
                stroke="currentColor"
                stroke-width="1.65"
              />
              <path
                d="M6.5 16.5h7"
                stroke="currentColor"
                stroke-width="1.65"
                stroke-linecap="round"
              />
            </svg>
          </span>
          <span class="text-[15px] font-semibold">页序</span>
        </button>

        <nav class="topbar-nav flex items-center gap-1" aria-label="主工作区">
          <button
            v-for="item in items"
            :key="item.key"
            type="button"
            :class="
              cn(
                'topbar-nav-link inline-flex h-[34px] items-center gap-1.5 rounded-md px-3 text-[15px] transition-colors duration-[160ms] ease-[var(--ease-apple)] cursor-pointer whitespace-nowrap',
                active === item.key
                  ? 'bg-accent font-semibold text-foreground'
                  : 'font-medium text-[var(--text-secondary)] hover:bg-accent/70 hover:text-foreground'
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

      <div class="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          aria-label="设置与后台"
          title="任务队列、AI 模型配置、团队与权限设置"
          :aria-current="management ? 'page' : undefined"
          :class="
            cn(
              'inline-flex h-[34px] items-center gap-1.5 rounded-md px-2.5 text-[15px] transition-colors duration-[160ms] ease-[var(--ease-apple)] cursor-pointer whitespace-nowrap',
              management
                ? 'bg-[var(--status-brand-bg)] font-semibold text-[var(--status-brand-fg)]'
                : 'font-medium text-[var(--text-secondary)] hover:bg-accent/70 hover:text-foreground'
            )
          "
          @pointerenter="emit('intent', 'console')"
          @focus="emit('intent', 'console')"
          @click="emit('navigate', 'console')"
        >
          <Settings class="size-4" aria-hidden="true" />
          <span>设置</span>
        </button>

        <DropdownMenuRoot :modal="false">
          <DropdownMenuTrigger as-child>
            <button
              type="button"
              aria-label="账号菜单"
              :title="userName"
              class="inline-flex h-[34px] items-center gap-2 rounded-md pl-1.5 pr-2 text-sm text-foreground hover:bg-accent/70 transition-colors duration-[160ms] ease-[var(--ease-apple)] cursor-pointer"
            >
              <Avatar :fallback="userName.slice(0, 1)" size="sm" />
              <span
                class="max-w-28 truncate text-[14px] font-medium text-[var(--text-secondary)]"
                >{{ userName }}</span
              >
              <ChevronDown class="size-3.5 text-muted-foreground" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent
              align="end"
              :side-offset="8"
              class="z-[65] min-w-44 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-[0_4px_20px_rgba(0,0,0,0.06),0_1px_3px_rgba(0,0,0,0.04)]"
            >
              <DropdownMenuItem
                class="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-accent"
                @select="emit('navigate', 'console')"
              >
                <Settings class="size-4 text-muted-foreground" aria-hidden="true" />
                <span>设置与后台</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                v-if="canDownloads"
                class="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-accent"
                @select="emit('navigate', 'downloads')"
              >
                <Download class="size-4 text-muted-foreground" aria-hidden="true" />
                <span>导出与下载记录</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                class="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-accent"
                @select="emit('accountSecurity')"
              >
                <UserCog class="size-4 text-muted-foreground" aria-hidden="true" />
                <span>个人设置与安全</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator class="my-1 h-px bg-border" />
              <DropdownMenuItem
                :disabled="busy"
                class="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm text-[var(--status-danger-fg)] outline-none data-[highlighted]:bg-[var(--status-danger-bg)] data-[disabled]:opacity-50"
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
import { ChevronDown, Download, LogOut, Settings, UserCog } from '@lucide/vue'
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
  accountSecurity: []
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
