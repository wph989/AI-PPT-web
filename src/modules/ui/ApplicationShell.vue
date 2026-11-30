<template>
  <div
    class="application-shell"
    :class="{ 'sidebar-collapsed': collapsed, 'management-mode': management }"
  >
    <a
      class="skip-link"
      href="#workspace-content"
      :inert="editing || undefined"
      @click.prevent="content?.focus()"
      >跳到主要内容</a
    >
    <aside class="product-sidebar" :inert="editing || undefined">
      <button class="sidebar-brand" aria-label="页序首页" @click="emit('navigate', 'home')">
        <span class="brand-mark" aria-hidden="true"><AppIcon name="file" /></span>
        <span v-if="!collapsed" class="brand-name">页序<span>PAGECRAFT</span></span>
      </button>
      <div class="workspace-identity" v-if="!collapsed">
        <span class="workspace-dot"></span
        ><span>{{ management ? '管理中心' : '个人创作空间' }}</span
        ><ElTag size="small" effect="plain">{{ management ? '设置' : '工作区' }}</ElTag>
      </div>
      <ElDropdown
        v-if="!management && active !== 'home'"
        ref="creationMenu"
        class="creation-menu"
        trigger="click"
        placement="bottom-start"
        :persistent="false"
        :disabled="!canCreate"
        @command="create"
        @keydown.esc.stop.prevent="closeCreationMenu"
      >
        <ElButton
          ref="creationTrigger"
          class="new-presentation"
          type="primary"
          :disabled="!canCreate"
          :title="canCreate ? '选择创建方式' : '需要创建文稿权限'"
          aria-label="＋ 新建演示文稿"
          ><AppIcon name="plus" /><span v-if="!collapsed">新建演示文稿</span></ElButton
        >
        <template #dropdown>
          <ElDropdownMenu @keydown.esc.stop.prevent="closeCreationMenu">
            <ElDropdownItem command="ai"><AppIcon name="magic" />AI 创作</ElDropdownItem>
            <ElDropdownItem command="blank"><AppIcon name="file" />空白文稿</ElDropdownItem>
            <ElDropdownItem command="import"><AppIcon name="upload" />导入 PPTX</ElDropdownItem>
            <ElDropdownItem command="template"><AppIcon name="layout" />使用模板</ElDropdownItem>
          </ElDropdownMenu>
        </template>
      </ElDropdown>
      <ElButton v-else-if="management" class="return-workspace" @click="emit('navigate', 'home')"
        ><AppIcon name="back" /><span v-if="!collapsed">返回创作空间</span></ElButton
      >
      <nav class="workspace-nav" aria-label="工作台导航">
        <ElMenu
          :default-active="active"
          :collapse="collapsed"
          :collapse-transition="false"
          @select="select"
        >
          <template v-for="group in groups" :key="group.label">
            <ElMenuItemGroup :title="collapsed ? undefined : group.label">
              <ElMenuItem
                v-for="item in group.items"
                :key="item.key"
                :index="item.key"
                :aria-current="active === item.key ? 'page' : undefined"
                @pointerenter="emit('intent', item.key)"
                @focus="emit('intent', item.key)"
              >
                <AppIcon :name="item.icon" /><template #title
                  ><span>{{ item.label }}</span></template
                >
              </ElMenuItem>
            </ElMenuItemGroup>
          </template>
        </ElMenu>
      </nav>
      <div class="sidebar-bottom">
        <ElButton
          v-if="!management"
          class="settings-link"
          aria-label="⚙ 管理设置"
          @pointerenter="emit('intent', 'settings')"
          @focus="emit('intent', 'settings')"
          @click="emit('navigate', 'settings')"
          ><AppIcon name="settings" /><span v-if="!collapsed">管理中心</span></ElButton
        >
        <ElDropdown trigger="click" placement="top-start" @command="profileCommand">
          <button class="profile" aria-label="账号菜单" :title="userName">
            <ElAvatar :size="32">{{ userName.slice(0, 1) }}</ElAvatar><span
              v-if="!collapsed"
              class="profile-name"
              >{{ userName }}<small>当前账号</small></span
            ><AppIcon v-if="!collapsed" name="more" />
          </button>
          <template #dropdown
            ><ElDropdownMenu
              ><ElDropdownItem command="logout" :disabled="busy"
                ><AppIcon name="logout" />退出登录</ElDropdownItem
              ></ElDropdownMenu
            ></template
          >
        </ElDropdown>
      </div>
    </aside>
    <div class="workspace-main">
      <header class="workspace-topbar" :inert="editing || undefined">
        <ElButton
          text
          :aria-label="collapsed ? '展开导航' : '收起导航'"
          :aria-expanded="!collapsed"
          @click="collapsed = !collapsed"
          ><AppIcon name="menu"
        /></ElButton>
        <ElBreadcrumb separator="/" aria-label="面包屑"
          ><ElBreadcrumbItem
            ><button
              class="breadcrumb-home"
              @click="emit('navigate', management ? 'settings' : 'home')"
            >
              {{ management ? '管理中心' : '创作空间' }}
            </button></ElBreadcrumbItem
          ><ElBreadcrumbItem>{{ title }}</ElBreadcrumbItem></ElBreadcrumb
        >
      </header>
      <main id="workspace-content" ref="content" tabindex="-1"><slot /></main>
    </div>
  </div>
</template>
<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import {
  ElAvatar,
  ElBreadcrumb,
  ElBreadcrumbItem,
  ElButton,
  ElDropdown,
  ElDropdownItem,
  ElDropdownMenu,
  ElMenu,
  ElMenuItem,
  ElMenuItemGroup,
  ElTag,
} from 'element-plus'
import AppIcon, { type AppIconName } from './AppIcon.vue'
import type { View } from '../shared/page-location'
export type NavigationGroup = {
  label: string
  items: { key: View; label: string; icon: AppIconName }[]
}
export type CreationAction = 'ai' | 'blank' | 'import' | 'template'
const props = defineProps<{
  active: View
  title: string
  groups: NavigationGroup[]
  userName: string
  management: boolean
  canCreate: boolean
  busy: boolean
  editing: boolean
}>()
const emit = defineEmits<{
  navigate: [view: View]
  /** 指针或键盘焦点落在导航入口上，页面可借此提前加载目标内容。 */
  intent: [view: View]
  create: [action: CreationAction, trigger: HTMLElement]
  logout: []
}>()
const collapsed = ref(false)
const content = ref<HTMLElement>()
const creationTrigger = ref<InstanceType<typeof ElButton>>()
const creationMenu = ref<InstanceType<typeof ElDropdown>>()
function closeCreationMenu() {
  creationMenu.value?.handleClose()
  creationTrigger.value?.$el.focus()
}
function create(action: CreationAction) {
  // 菜单选择项会销毁，后续窗口须把焦点还给侧栏中的稳定入口。
  const trigger = creationTrigger.value?.$el as HTMLElement | undefined
  if (props.canCreate && trigger) emit('create', action, trigger)
}
function select(value: string) {
  emit('navigate', value as View)
}
function profileCommand(value: string) {
  if (value === 'logout') emit('logout')
}
watch(
  () => props.active,
  async () => {
    await nextTick()
    if (!props.editing) content.value?.focus()
  }
)
</script>
