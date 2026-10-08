import type { Slide, SlideTheme } from '@/types/slides'
interface LegacyStream { state: number; body: ReadableStream<Uint8Array> }
interface LegacyImages { data: Array<{ id: number; width: number; height: number; src: string }>; total: number }
interface LegacyTemplate { slides: Slide[]; theme: SlideTheme }
// 原上游演示接口不能作为产品提供方；这些控件在业务端口接入前明确失败。
function unavailable<T>(): Promise<T> {
  return Promise.reject(new Error('该编辑器入口尚未接入当前文稿业务，请使用工作台的授权功能'))
}
export default {
  getMockData: <T = LegacyTemplate>(_filename: string) => unavailable<T>(),
  searchImage: (_body: unknown) => unavailable<LegacyImages>(),
  AIPPT_Outline: (_body: unknown) => unavailable<LegacyStream>(),
  AIPPT: (_body: unknown) => unavailable<LegacyStream>(),
  AI_Writing: (_body: unknown) => unavailable<LegacyStream>(),
}
