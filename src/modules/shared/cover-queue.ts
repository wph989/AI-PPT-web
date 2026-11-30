// 同时读取的封面数量上限，文稿封面和模板封面共用。每张封面都要读取页面内容并下载字体或图片，
// 首屏十几张卡片一起开始会让列表在这段时间里明显卡顿。
const limit = 4
let running = 0
const waiting: (() => void)[] = []

/** 等到有名额时返回；调用方读完（或发现已不需要）后必须调用返回的函数交还名额。 */
export async function acquireCoverSlot(): Promise<() => void> {
  if (running < limit) running++
  else await new Promise<void>((resolve) => waiting.push(resolve))
  let released = false
  return () => {
    if (released) return
    released = true
    const next = waiting.shift()
    // 有排队的就把名额直接交给它，否则才空出来。
    if (next) next()
    else running--
  }
}
