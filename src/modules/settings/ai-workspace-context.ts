import type { InjectionKey, Ref } from 'vue'

/** AI 工作区授权受阻标记：授权未通过时自动折叠内部 Teleport 抽屉，避免弹层越过 inert 容器继续遮挡。 */
export const aiWorkspaceBlockedKey: InjectionKey<Ref<boolean>> = Symbol('aiWorkspaceBlocked')
