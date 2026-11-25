import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

export default () => {
  const mainStore = useMainStore()
  const slidesStore = useSlidesStore()
  const { activeElementIdList, activeGroupElementId } = storeToRefs(mainStore)
  const { currentSlide } = storeToRefs(slidesStore)

  const { addHistorySnapshot } = useHistorySnapshot()

  const deleteElementByTarget = (target: { slideId: string; elementIds: string[] }) => {
    if (mainStore.disableHotkeys) return
    const slide = slidesStore.slides.find(item => item.id === target.slideId)
    if (!slide || !target.elementIds.some(id => slide.elements.some(el => el.id === id))) return

    // 异步剪切只删除写入剪贴板时的原目标，不能读取用户后来切换的选区。
    const elements = slide.elements.filter(el => !target.elementIds.includes(el.id))
    if (currentSlide.value.id === target.slideId) mainStore.setActiveElementIdList([])
    slidesStore.updateSlide({ elements }, target.slideId)
    addHistorySnapshot()
  }

  // 菜单会传入HTMLElement；无参包装只读取当前选区，不把菜单参数当成冻结目标。
  const deleteElement = () => {
    if (!currentSlide.value || !activeElementIdList.value.length) return
    deleteElementByTarget({
      slideId: currentSlide.value.id,
      elementIds: activeGroupElementId.value ? [activeGroupElementId.value] : [...activeElementIdList.value],
    })
  }

  // 删除内面内全部元素(无论是否选中)
  const deleteAllElements = () => {
    if (!currentSlide.value.elements.length) return
    mainStore.setActiveElementIdList([])
    slidesStore.updateSlide({ elements: [] })
    addHistorySnapshot()
  }

  return {
    deleteElement,
    deleteElementByTarget,
    deleteAllElements,
  }
}
