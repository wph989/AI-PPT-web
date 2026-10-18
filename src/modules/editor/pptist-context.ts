import type { InjectionKey } from 'vue'

// 只限制产品尚未接通的持久化动作；画布、工具和撤销仍由固定PPTist实现。
export const cloudEditorKey: InjectionKey<boolean> = Symbol('cloud-editor')
export const cloudOverlayKey: InjectionKey<() => Element> = Symbol('cloud-overlay')
