import { onBeforeUnmount, onMounted } from 'vue'

/**
 * 还有未保存的内容、进行中的写入或待核对的结果时，关闭或刷新标签页前让浏览器先询问。
 * 须在组件 setup 中调用。所在页面被缓存隐藏后仍然生效：草稿和待核对的请求还留在内存里。
 */
export function useUnloadGuard(shouldAsk: () => boolean) {
  function ask(event: BeforeUnloadEvent) {
    if (!shouldAsk()) return
    event.preventDefault()
    // 部分版本的浏览器只认 returnValue，两种写法都保留。
    event.returnValue = ''
  }
  onMounted(() => window.addEventListener('beforeunload', ask))
  onBeforeUnmount(() => window.removeEventListener('beforeunload', ask))
}
