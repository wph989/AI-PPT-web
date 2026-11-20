import { shallowRef, type Ref } from 'vue'

export function useImageTools(contextTab: Ref<string>, revealSources: () => void) {
  const imageTarget = shallowRef<{ slideId: string; elementId: string; altText: string }>()
  function openImageTools(target: NonNullable<typeof imageTarget.value>) {
    // 只交接确切对象身份和替代文本，图片授权、许可与写入继续由资料面板处理。
    imageTarget.value = target
    contextTab.value = 'sources'
    revealSources()
  }
  return { imageTarget, openImageTools }
}
