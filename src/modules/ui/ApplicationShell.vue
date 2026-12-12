<template>
  <div class="application-shell min-h-dvh flex flex-col bg-background text-foreground">
    <a class="skip-link" href="#workspace-content" @click.prevent="content?.focus()">{{
      translate('navigation.skip')
    }}</a>

    <div
      class="sticky top-0 z-30 border-b border-border/80 bg-background/85 backdrop-blur-xl backdrop-saturate-180"
    >
      <header
        :class="
          cn(
            'app-topbar flex h-[var(--app-topbar-height)] shrink-0 items-center justify-between gap-4 px-[var(--workspace-gutter)]',
            !editing && 'mx-auto w-full max-w-[1680px]'
          )
        "
      >
        <div class="flex items-center gap-5 min-w-0">
          <button
            type="button"
            class="inline-flex items-center gap-2.5 rounded-md px-1.5 py-1 text-[15px] font-semibold tracking-[-0.015em] text-foreground hover:bg-accent/70 transition-colors duration-[160ms] ease-[var(--ease-apple)] cursor-pointer shrink-0"
            :aria-label="translate('brand.name')"
            @click="emit('navigate', 'home')"
          >
            <span
              class="inline-flex size-[26px] items-center justify-center rounded-md bg-gradient-to-br from-[#2563eb] to-[#0284c7] text-white shadow-[0_2px_6px_rgba(37,99,235,0.28)]"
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
            <span class="text-[15px] font-semibold">{{ translate('brand.name') }}</span>
          </button>

          <nav
            class="topbar-nav flex items-center gap-1"
            :aria-label="translate('navigation.primary')"
          >
            <button
              v-for="item in items"
              :key="item.key"
              type="button"
              :class="
                cn(
                  'topbar-nav-link inline-flex h-[34px] items-center gap-1.5 rounded-md px-3 text-[15px] transition-colors duration-[160ms] ease-[var(--ease-apple)] cursor-pointer whitespace-nowrap',
                  active === item.key
                    ? 'bg-card font-semibold text-foreground shadow-[0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-border/75'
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
          <LanguageSelect />
          <template v-if="guest">
            <Button variant="outline" size="sm" :loading="loginBusy" @click="emit('ssoLogin')">
              {{ loginBusy ? translate('login.connecting') : translate('guest.ssoLogin') }}
            </Button>
            <Button
              size="sm"
              :disabled="loginBusy"
              @click="emit('requestLogin', $event.currentTarget as HTMLElement)"
            >
              {{ translate('guest.loginAction') }}
            </Button>
          </template>
          <template v-else>
            <button
              type="button"
              :aria-label="translate('navigation.settingsAndAdmin')"
              :title="translate('navigation.settingsDescription')"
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
              <span>{{ translate('navigation.settings') }}</span>
            </button>

            <DropdownMenuRoot :modal="false">
              <DropdownMenuTrigger as-child>
                <button
                  ref="accountTrigger"
                  type="button"
                  :aria-label="translate('navigation.accountMenu')"
                  :title="userName"
                  class="inline-flex h-[34px] items-center gap-2 rounded-md pl-1.5 pr-2 text-control text-foreground hover:bg-accent/70 transition-colors duration-[160ms] ease-[var(--ease-apple)] cursor-pointer"
                >
                  <Avatar :fallback="userName.slice(0, 1)" size="sm" />
                  <span class="max-w-28 truncate font-medium text-[var(--text-secondary)]">{{
                    userName
                  }}</span>
                  <ChevronDown class="size-3.5 text-muted-foreground" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent
                  align="end"
                  :side-offset="8"
                  class="studio-menu z-[65] min-w-44 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-[0_4px_20px_rgba(0,0,0,0.06),0_1px_3px_rgba(0,0,0,0.04)]"
                >
                  <DropdownMenuItem
                    class="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-accent"
                    @select="emit('navigate', 'console')"
                  >
                    <Settings class="size-4 text-muted-foreground" aria-hidden="true" />
                    <span>{{ translate('navigation.settingsAndAdmin') }}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    v-if="canDownloads"
                    class="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-accent"
                    @select="emit('navigate', 'downloads')"
                  >
                    <Download class="size-4 text-muted-foreground" aria-hidden="true" />
                    <span>{{ translate('navigation.downloads') }}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    class="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-accent"
                    @select="emit('accountSecurity', accountTrigger)"
                  >
                    <UserCog class="size-4 text-muted-foreground" aria-hidden="true" />
                    <span>{{ translate('navigation.personalSettings') }}</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator class="my-1 h-px bg-border" />
                  <DropdownMenuItem
                    :disabled="busy"
                    class="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm text-[var(--status-danger-fg)] outline-none data-[highlighted]:bg-[var(--status-danger-bg)] data-[disabled]:pointer-events-none data-[disabled]:bg-[var(--disabled-bg)] data-[disabled]:text-[var(--disabled-text)]"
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
      </header>
    </div>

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
import Button from '@/components/ui/Button.vue'
import { cn } from '@/lib/utils'
import { useLocale } from '../i18n'
import AppIcon from './AppIcon.vue'
import type { View } from '../shared/page-location'
import LanguageSelect from './LanguageSelect.vue'
import type { NavItem } from './app-navigation'

const props = defineProps<{
  active: View
  title: string
  items: NavItem[]
  userName: string
  guest?: boolean
  loginBusy?: boolean
  management?: boolean
  canDownloads?: boolean
  busy: boolean
  editing: boolean
}>()

const emit = defineEmits<{
  navigate: [view: View]
  intent: [view: View]
  ssoLogin: []
  requestLogin: [trigger: HTMLElement | null]
  accountSecurity: [trigger: HTMLElement | null]
  logout: [trigger: HTMLElement | null]
}>()

const content = ref<HTMLElement>()
const accountTrigger = ref<HTMLElement | null>(null)
const { translate } = useLocale()

watch(
  () => props.active,
  async () => {
    await nextTick()
    if (!props.editing) content.value?.focus()
  }
)
</script>
