import { defineAsyncComponent, h } from 'vue'

// 图表渲染器依赖ECharts，体积大；只有页面含图表时才加载。截图等流程可先等待同一请求完成。
export const loadChart = () => import('./Chart.vue')

export const AsyncChart = defineAsyncComponent({
  loader: loadChart,
  // 加载失败时在图表位置说明，避免留下看似正常的空白区域。
  errorComponent: () => h(
    'p',
    { style: 'margin: 0; padding: 8px; font-size: 14px; color: #a93434;' },
    '图表组件加载失败，请刷新页面',
  ),
})
