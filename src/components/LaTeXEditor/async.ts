import { defineAsyncComponent, h } from 'vue'

// 公式编辑器连同公式排版库只在打开时加载。失败时在弹层内说明；弹层关闭即卸载，重新打开会再次请求。
export default defineAsyncComponent({
  loader: () => import('./index.vue'),
  errorComponent: () => h(
    'p',
    { role: 'alert', style: 'margin: 0; padding: 24px; font-size: 15px; line-height: 1.6; color: #a93434;' },
    '公式编辑器加载失败。按 Esc 关闭后重新打开；仍然失败时请刷新页面。',
  ),
})
