/**
 * 逐项处理一组内容，同时进行的不超过 limit 个，结果按原顺序返回。
 * 任何一项失败，尚未开始的不再开始；已经开始的等它们结束后才抛出第一个失败，
 * 调用方收到失败时不会再有迟到的结果需要收拾。
 */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0,
    failure: { reason: unknown } | undefined
  const run = async () => {
    while (!failure && next < items.length) {
      const index = next++
      try {
        results[index] = await work(items[index], index)
      } catch (reason) {
        failure ??= { reason }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run))
  if (failure) throw failure.reason
  return results
}
