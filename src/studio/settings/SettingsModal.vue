<template>
  <DialogRoot
    :open="store.state.settingsOpen"
    @update:open="(val) => !val && store.closeSettings()"
  >
    <DialogPortal>
      <DialogOverlay
        class="studio-overlay fixed inset-0 z-50 bg-[var(--overlay)] backdrop-blur-[6px]"
      />
      <DialogContent
        :aria-labelledby="titleId"
        :aria-describedby="undefined"
        class="studio-dialog fixed left-1/2 top-1/2 z-50 flex h-[min(700px,88vh)] w-[min(1080px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-slate-900/[0.1] bg-card text-card-foreground shadow-[0_32px_96px_-16px_rgba(11,17,32,0.36)] outline-none dark:border-white/[0.13]"
      >
        <DialogTitle :id="titleId" class="sr-only">
          {{ isEn ? 'Studio Settings & AI Engine' : '设置与 AI 模型中心' }}
        </DialogTitle>

        <!-- Left Categorized Frosted Tinted Rail (Notion / Cursor Style) -->
        <aside
          class="flex w-[216px] shrink-0 flex-col gap-3 border-r border-border bg-gradient-to-b from-blue-50/60 via-secondary/65 to-sky-50/45 p-3 select-none dark:from-blue-950/30 dark:via-secondary/55 dark:to-sky-950/20"
        >
          <div class="workspace-scroll-region min-h-0 flex-1 space-y-4 overflow-y-auto p-0.5">
            <!-- Scope Indicator Pill -->
            <div
              class="rounded-xl border border-slate-900/[0.06] bg-white/75 px-2.5 py-2 shadow-2xs backdrop-blur-sm dark:border-white/[0.08] dark:bg-white/[0.04]"
            >
              <div class="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                {{ isEn ? 'Active Scope' : '当前配置空间' }}
              </div>
              <div class="mt-1 flex items-center gap-2 text-[12.5px] font-semibold text-foreground">
                <span class="relative flex size-2">
                  <span
                    class="relative inline-flex size-2 rounded-full bg-blue-600 dark:bg-blue-400"
                  />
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
              </div>
            </div>

            <div v-for="group in navGroups" :key="group.title" class="space-y-0.5">
              <div
                class="px-2.5 pb-1 text-[10.5px] font-semibold tracking-wider text-muted-foreground/85 uppercase"
              >
                {{ group.title }}
              </div>
              <button
                v-for="item in group.items"
                :key="item.key"
                type="button"
                :class="[
                  'group relative flex h-8.5 w-full cursor-pointer items-center gap-2.5 rounded-xl pl-3.5 pr-2.5 text-[12.5px] transition-all duration-180 active:scale-[0.98]',
                  store.state.settingsTab === item.key
                    ? 'bg-white font-semibold text-foreground shadow-[0_2px_8px_-2px_rgba(15,23,42,0.08)] ring-1 ring-slate-900/[0.07] dark:bg-white/[0.11] dark:ring-white/[0.1]'
                    : 'text-muted-foreground hover:bg-white/60 hover:text-foreground dark:hover:bg-white/[0.06]',
                ]"
                :aria-current="store.state.settingsTab === item.key ? 'true' : undefined"
                @click="store.state.settingsTab = item.key"
              >
                <span
                  v-if="store.state.settingsTab === item.key"
                  class="absolute left-1 h-4 w-[3px] rounded-full bg-gradient-to-b from-blue-500 to-sky-600"
                  aria-hidden="true"
                />
                <component
                  :is="item.icon"
                  :class="[
                    'size-3.5 shrink-0 transition-transform duration-200 group-hover:scale-110',
                    store.state.settingsTab === item.key && 'text-blue-600 dark:text-blue-400',
                  ]"
                  aria-hidden="true"
                />
                <span class="truncate">{{ item.label }}</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            class="flex h-8.5 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-white/80 text-[12px] font-medium text-muted-foreground shadow-2xs transition-all hover:border-blue-600/35 hover:bg-white hover:text-foreground active:scale-[0.98] dark:bg-white/[0.05] dark:hover:bg-white/[0.09]"
            @click="store.closeSettings()"
          >
            <span>{{ isEn ? 'Close (Esc)' : '完成并返回 (Esc)' }}</span>
          </button>
        </aside>

        <!-- Right Studio Content Area with Smooth Pane Transition -->
        <div class="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-card">
          <!-- Floating Close Button -->
          <button
            type="button"
            :aria-label="isEn ? 'Close settings' : '关闭设置窗口'"
            class="absolute right-3.5 top-3 z-20 inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-all hover:bg-secondary hover:text-foreground active:scale-95"
            @click="store.closeSettings()"
          >
            <X class="size-4" aria-hidden="true" />
          </button>

          <div ref="settingsContent" class="workspace-scroll-region min-h-0 flex-1 overflow-y-auto">
            <Transition name="studio-pane" mode="out-in">
              <p
                v-if="
                  !navGroups.some((group) =>
                    group.items.some((item) => item.key === store.state.settingsTab)
                  )
                "
                class="p-6 text-sm"
                role="status"
              >
                {{
                  isEn
                    ? 'This account cannot access this setting.'
                    : '当前账号没有此设置项的访问权限。'
                }}
              </p>
              <ModelProvidersPane
                v-else-if="store.state.settingsTab === 'providers'"
                key="providers"
              />
              <DefaultModelsPane
                v-else-if="store.state.settingsTab === 'defaults'"
                key="defaults"
              />
              <CallActivityPane v-else-if="store.state.settingsTab === 'logs'" key="logs" />
              <PlatformAdminPanes
                v-else-if="
                  store.state.settingsTab === 'users' ||
                  store.state.settingsTab === 'roles' ||
                  store.state.settingsTab === 'runtime'
                "
                :key="store.state.settingsTab"
                :mode="store.state.settingsTab"
              />
              <SystemSettingsPanes
                v-else
                :key="store.state.settingsTab"
                :mode="store.state.settingsTab"
              />
            </Transition>
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch, type Component } from 'vue'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import {
  Bot,
  Cpu,
  Gauge,
  ScrollText,
  Server,
  ShieldCheck,
  Sliders,
  UserCog,
  Users,
  X,
} from '@lucide/vue'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import { useStudioStore, type SettingsTab } from '../state/studio-store'
import CallActivityPane from './CallActivityPane.vue'
import DefaultModelsPane from './DefaultModelsPane.vue'
import ModelProvidersPane from './ModelProvidersPane.vue'
import PlatformAdminPanes from './PlatformAdminPanes.vue'
import SystemSettingsPanes from './SystemSettingsPanes.vue'
import { usePlatformAccess } from '@/modules/settings/access'

interface NavGroup {
  title: string
  items: Array<{ key: SettingsTab; label: string; icon: Component }>
}

const store = useStudioStore()
const session = useSession()
const { runtimeRead, platformManage } = usePlatformAccess()
const { currentWorkspace } = useWorkspaceScope()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const titleId = useId()
const settingsContent = ref<HTMLDivElement | null>(null)

// 切换设置项时从标题开始，避免沿用上一页的阅读位置。
watch(
  () => store.state.settingsTab,
  () => {
    settingsContent.value?.scrollTo({ top: 0 })
  }
)

// 各管理页的读取权限相互独立，单项权限不能代表整个平台。
const adminTabs = computed(() => {
  const actions = session.me?.platformActions ?? []
  const tabs: NavGroup['items'] = []
  if (actions.includes('platform.identity.read'))
    tabs.push({ key: 'users', label: isEn.value ? 'Platform Users' : '系统账号', icon: UserCog })
  if (actions.includes('platform.roles.manage'))
    tabs.push({
      key: 'roles',
      label: isEn.value ? 'Roles & RBAC' : '角色与权限',
      icon: ShieldCheck,
    })
  if (
    ['platform.status.read', 'queue.read', 'platform.manage'].some((action) =>
      actions.includes(action)
    )
  )
    tabs.push({
      key: 'runtime',
      label: isEn.value ? 'Runtime & Queues' : '运行与队列',
      icon: Server,
    })
  return tabs
})

const navGroups = computed<NavGroup[]>(() => {
  const groups: NavGroup[] = [
    {
      title: isEn.value ? 'AI Model Engine' : 'AI 模型中心',
      items: [
        {
          key: 'providers',
          label: isEn.value ? 'Model Providers' : '模型服务商',
          icon: Cpu,
        },
        {
          key: 'defaults',
          label: isEn.value ? 'Default Models' : '默认功能模型',
          icon: Bot,
        },
        {
          key: 'logs',
          label: isEn.value ? 'Call Activity' : '调用监控',
          icon: ScrollText,
        },
        ...(runtimeRead.value || platformManage.value
          ? [
              {
                key: 'policies' as const,
                label: isEn.value ? 'Quotas & Policy' : '配额与策略',
                icon: Gauge,
              },
            ]
          : []),
      ],
    },
    {
      title: isEn.value ? 'Account & Space' : '账号与协作',
      items: [
        {
          key: 'profile',
          label: isEn.value ? 'Preferences' : '偏好与个人安全',
          icon: Sliders,
        },
        {
          key: 'team',
          label: isEn.value ? 'Teams & Members' : '团队与成员',
          icon: Users,
        },
      ],
    },
  ]

  if (adminTabs.value.length)
    groups.push({ title: isEn.value ? 'Platform Admin' : '平台全局管理', items: adminTabs.value })

  return groups
})
</script>
