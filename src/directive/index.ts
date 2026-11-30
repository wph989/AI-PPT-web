import { getCurrentInstance } from 'vue'

import Contextmenu from './contextmenu'
import ClickOutside from './clickOutside'
import Tooltip from './tooltip'

/**
 * 这些指令只服务PPTist原生视图：由承载原生视图的组件在setup中注册到当前应用，
 * 登录页和业务页面不必随入口下载提示与菜单实现。重复调用只注册一次。
 */
export function usePptistDirectives() {
  const app = getCurrentInstance()?.appContext.app
  if (!app || app.directive('tooltip')) return
  app.directive('contextmenu', Contextmenu)
  app.directive('click-outside', ClickOutside)
  app.directive('tooltip', Tooltip)
}
