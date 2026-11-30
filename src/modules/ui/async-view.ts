import {
  defineAsyncComponent,
  defineComponent,
  h,
  shallowRef,
  type AsyncComponentLoader,
  type Component,
} from 'vue'
import AsyncViewState from './AsyncViewState.vue'

interface AsyncViewOptions {
  /** 加载对象的名称，用于等待和失败文案。 */
  label: string
  /** 弹层类内容传入关闭回调：状态以模态窗口呈现，等待或失败时都可以放弃本次打开。 */
  onDismiss?: () => void
}

/**
 * 按需加载页面或弹层。超过短暂延迟才显示占位；加载失败时留在原位重试，
 * 不必刷新整页（刷新会丢掉其他页面里尚未保存的输入）。
 */
export function asyncView<T extends Component>(
  loader: AsyncComponentLoader<T>,
  options: AsyncViewOptions
): T {
  const retry = shallowRef<(() => void) | null>(null)
  const again = () => {
    const request = retry.value
    retry.value = null
    request?.()
  }
  return defineAsyncComponent<T>({
    loader,
    delay: 200,
    loadingComponent: defineComponent({
      name: 'AsyncViewPending',
      // 占位组件会收到目标组件的全部属性和监听器，不能把它们落到占位元素上。
      inheritAttrs: false,
      setup() {
        // 上次失败后被关闭或离开的内容再次打开时直接重新请求，不让用户先看到旧的失败。
        again()
        return () =>
          h(AsyncViewState, {
            label: options.label,
            failed: !!retry.value,
            dismissible: !!options.onDismiss,
            onRetry: again,
            onDismiss: () => options.onDismiss?.(),
          })
      },
    }),
    // 不结束这次加载：保持等待并交给状态组件重试，结果仍在原位置渲染。
    onError(error, request) {
      retry.value = request
      // 失败原因照常进入控制台和全局错误处理，便于定位是网络还是模块自身的问题。
      reportError(error)
    },
  })
}
