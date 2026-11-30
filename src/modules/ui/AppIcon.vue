<template><component :is="icons[name]" aria-hidden="true" class="app-icon" /></template>
<script setup lang="ts">
import Home from '~icons/icon-park-outline/home'
import Folder from '~icons/icon-park-outline/folder-open'
import Book from '~icons/icon-park-outline/book-open'
import Layout from '~icons/icon-park-outline/layout-two'
import Tasks from '~icons/icon-park-outline/checklist'
import Settings from '~icons/icon-park-outline/setting-two'
import Plus from '~icons/icon-park-outline/plus'
import ArrowLeft from '~icons/icon-park-outline/arrow-left'
import ArrowRight from '~icons/icon-park-outline/arrow-right'
import Menu from '~icons/icon-park-outline/hamburger-button'
import Search from '~icons/icon-park-outline/search'
import Upload from '~icons/icon-park-outline/upload'
import Magic from '~icons/icon-park-outline/magic'
import File from '~icons/icon-park-outline/file-ppt'
import More from '~icons/icon-park-outline/more'
import User from '~icons/icon-park-outline/user'
import Shield from '~icons/icon-park-outline/shield'
import Cpu from '~icons/icon-park-outline/cpu'
import Logout from '~icons/icon-park-outline/logout'
import Down from '~icons/icon-park-outline/down'
import Close from '~icons/icon-park-outline/close'
import Refresh from '~icons/icon-park-outline/refresh'
import ArrowDown from '~icons/icon-park-outline/arrow-down'
import FullScreen from '~icons/icon-park-outline/full-screen-one'
const icons = {
  home: Home,
  folder: Folder,
  book: Book,
  layout: Layout,
  tasks: Tasks,
  settings: Settings,
  plus: Plus,
  back: ArrowLeft,
  arrow: ArrowRight,
  menu: Menu,
  search: Search,
  upload: Upload,
  magic: Magic,
  file: File,
  more: More,
  user: User,
  shield: Shield,
  cpu: Cpu,
  logout: Logout,
  down: Down,
  close: Close,
  refresh: Refresh,
  arrowDown: ArrowDown,
  fullScreen: FullScreen,
}
export type AppIconName = keyof typeof icons
defineProps<{ name: AppIconName }>()
</script>
