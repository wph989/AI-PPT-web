<template>
  <div class="application-shell min-h-dvh flex flex-col bg-background text-foreground">
    <a class="skip-link" href="#workspace-content" @click.prevent="content?.focus()">{{
      translate('navigation.skip')
    }}</a>

    <div
      class="topbar-sticky-shell sticky top-0 z-30 border-b border-border/85 bg-card/88 backdrop-blur-xl"
    >
      <header
        :class="
          cn(
            'app-topbar flex h-[var(--app-topbar-height)] shrink-0 items-center justify-between gap-4',
            editing ? 'px-[var(--workspace-gutter)]' : 'workspace-frame'
          )
        "
      >
        <div class="flex items-center gap-6 min-w-0">
          <div class="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              class="inline-flex items-center gap-2.5 rounded-lg px-1.5 py-1 text-foreground hover:bg-secondary transition-colors duration-[var(--motion-fast)] cursor-pointer shrink-0"
              :aria-label="translate('brand.name')"
              @click="emit('navigate', 'home')"
            >
              <img
                src="/pagecraft.svg"
                alt=""
                width="28"
                height="28"
                class="block shrink-0"
                draggable="false"
              />
              <span class="text-[1.125rem] font-bold tracking-[-0.025em] leading-none">{{
                translate('brand.name')
              }}</span>
            </button>
            <span
              v-if="guest"
              class="hidden xl:inline-flex items-center gap-1.5 rounded-full border border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] px-2.5 py-0.5 text-[0.75rem] font-semibold text-[var(--status-brand-fg)]"
            >
              <span class="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              {{ translate('guest.openBadge') }}
            </span>
          </div>

          <span aria-hidden="true" class="hidden sm:block h-4 w-px bg-border shrink-0" />

          <nav
            class="topbar-nav relative flex items-center gap-1"
            :aria-label="translate('navigation.primary')"
          >
            <button
              v-for="item in items"
              :key="item.key"
              type="button"
              class="topbar-nav-link"
              :class="navigationClass"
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
          <LanguageSelect />
          <template v-if="guest">
            <Button variant="ghost" size="sm" :loading="loginBusy" @click="emit('ssoLogin')">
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
              :class="navigationClass"
              @pointerenter="emit('intent', 'console')"
              @focus="emit('intent', 'console')"
              @click="emit('navigate', 'console')"
            >
              <Settings class="size-4" aria-hidden="true" />
              <span>{{ translate('navigation.settings') }}</span>
            </button>

            <span aria-hidden="true" class="mx-1 h-4 w-px bg-border" />
            <DropdownMenuRoot :modal="false">
              <DropdownMenuTrigger as-child>
                <button
                  ref="accountTrigger"
                  type="button"
                  :aria-label="translate('navigation.accountMenu')"
                  :title="userName"
                  class="inline-flex min-h-[34px] items-center gap-2 rounded-lg border border-transparent pl-1.5 pr-2.5 text-control text-foreground hover:border-border hover:bg-secondary transition-colors duration-[var(--motion-fast)] cursor-pointer"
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
                  class="studio-menu z-[65] min-w-48 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-[var(--shadow-floating)]"
                >
                  <DropdownMenuItem
                    class="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-control outline-none data-[highlighted]:bg-secondary"
                    @select="emit('navigate', 'console')"
                  >
                    <Settings class="size-4 text-muted-foreground" aria-hidden="true" />
                    <span>{{ translate('navigation.settingsAndAdmin') }}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    v-if="canDownloads"
                    class="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-control outline-none data-[highlighted]:bg-secondary"
                    @select="emit('navigate', 'downloads')"
                  >
                    <Download class="size-4 text-muted-foreground" aria-hidden="true" />
                    <span>{{ translate('navigation.downloads') }}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    class="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-control outline-none data-[highlighted]:bg-secondary"
                    @select="emit('accountSecurity', accountTrigger)"
                  >
                    <UserCog class="size-4 text-muted-foreground" aria-hidden="true" />
                    <span>{{ translate('navigation.personalSettings') }}</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator class="my-1 h-px bg-border" />
                  <DropdownMenuItem
                    :disabled="busy"
                    class="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-control text-[var(--status-danger-fg)] outline-none data-[highlighted]:bg-[var(--status-danger-bg)] data-[disabled]:pointer-events-none data-[disabled]:bg-[var(--disabled-bg)] data-[disabled]:text-[var(--disabled-text)]"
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
      <div v-if="guest" class="topbar-scroll-progress" />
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
const navigationClass =
  'relative inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-control font-medium text-[var(--text-secondary)] transition-colors duration-[var(--motion-fast)] cursor-pointer whitespace-nowrap hover:bg-secondary hover:text-foreground aria-[current=page]:bg-secondary/85 aria-[current=page]:font-semibold aria-[current=page]:text-foreground'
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
<style scoped>
/* 遵循 anchor-positioning-tab-underline：使用伪元素与 border-block-end 锚定当前导航项，保障高对比模式与弹簧滑动 */
.topbar-nav-link[aria-current='page'] {
  anchor-name: --topbar-active-nav;
}
.topbar-nav::before {
  content: '';
  position: absolute;
  position-anchor: --topbar-active-nav;
  inset-block-start: calc(anchor(self-end) + 7px);
  inset-inline-start: calc(anchor(self-start) + 10px);
  inset-inline-end: calc(anchor(self-end) + 10px);
  border-block-end: 2px solid var(--primary);
  pointer-events: none;
}
@media (prefers-reduced-motion: no-preference) {
  .topbar-nav::before {
    transition: inset 320ms var(--ease-spring);
  }
}
@supports not (position-anchor: --topbar-active-nav) {
  .topbar-nav::before {
    content: none;
  }
  .topbar-nav-link[aria-current='page'] {
    border-block-end: 2px solid var(--primary);
  }
}
</style>
