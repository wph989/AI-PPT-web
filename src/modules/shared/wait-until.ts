import { watch } from 'vue'

/**
 * 等到条件成立；超过时限仍不成立则返回 false。条件须读取响应式状态，状态变化时才会重新判断。
 * 用来等异步加载的界面就绪，不必隔一会儿查一次。
 */
export function waitUntil(done: () => boolean, timeout: number): Promise<boolean> {
  if (done()) return Promise.resolve(true)
  return new Promise((resolve) => {
    const finish = (value: boolean) => {
      stop()
      clearTimeout(timer)
      resolve(value)
    }
    const timer = setTimeout(() => finish(done()), timeout)
    const stop = watch(done, (value) => value && finish(true), { flush: 'post' })
  })
}

/**
 * 等后台把一件事做完：从已经读到的 first 开始，结果仍属“未完成”就每隔 interval 毫秒重读一次，
 * 直到完成或超过时限。返回最后一次读到的结果，到时限仍未完成也照常返回，由调用方判断；
 * 读取抛出的错误原样抛出。只用于短暂的后台阶段，长时间的跟进用 useBackgroundPolling。
 */
export async function pollWhile<T>(
  first: T,
  read: () => Promise<T>,
  pending: (value: T) => boolean,
  timeout: number,
  interval = 500
): Promise<T> {
  const deadline = Date.now() + timeout
  let value = first
  while (pending(value) && Date.now() < deadline) {
    await new Promise<void>((resolve) => setTimeout(resolve, interval))
    value = await read()
  }
  return value
}
