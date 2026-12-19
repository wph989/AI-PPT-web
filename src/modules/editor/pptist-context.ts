import type { ComputedRef, InjectionKey } from 'vue'

// 画布及本地动作复用PPTist；云端写入和已确认历史通过受控业务出口。
export const cloudEditorKey: InjectionKey<boolean> = Symbol('cloud-editor')
export const cloudOverlayKey: InjectionKey<() => Element> = Symbol('cloud-overlay')
// 工作室切换视图时画布仍挂载，只有可见画布可以接管全局输入。
export const canvasActiveKey: InjectionKey<ComputedRef<boolean>> = Symbol('canvas-active')

// 业务保护不混入PPTist视图字段；原生解锁与功能区统一查询权威品牌资格。
export const cloudBrandProtectionKey: InjectionKey<ComputedRef<ReadonlySet<string>>> =
  Symbol('cloud-brand-protection')

// 连接线的对象锚点属于正文语义，样式面板不能通过换类型或反向把绑定改成自由端点。
export const cloudLinkedConnectorKey: InjectionKey<ComputedRef<ReadonlySet<string>>> =
  Symbol('cloud-linked-connector')

// 替换图片必须经现有来源与许可流程；原生面板只传递当前稳定目标，不写入本地文件地址。
export const cloudImageToolsKey: InjectionKey<(elementId: string) => void> =
  Symbol('cloud-image-tools')

// 功能区和原生快捷键共用同一出口，已确认的云端动作只能由受控逆操作恢复。
export const cloudHistoryKey: InjectionKey<{
  canUndo: ComputedRef<boolean>
  canRedo: ComputedRef<boolean>
  undo(): void
  redo(): void
}> = Symbol('cloud-history')
