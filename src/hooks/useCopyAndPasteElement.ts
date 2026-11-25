import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import { copyText, readClipboard } from '@/utils/clipboard'
import { encrypt } from '@/utils/crypto'
import message from '@/utils/message'
import usePasteTextClipboardData from '@/hooks/usePasteTextClipboardData'
import useDeleteElement from './useDeleteElement'

export default () => {
  const mainStore = useMainStore()
  const { activeElementIdList, activeElementList, activeGroupElementId } = storeToRefs(mainStore)
  const slidesStore = useSlidesStore()
  const { currentSlide } = storeToRefs(slidesStore)

  const { pasteTextClipboardData } = usePasteTextClipboardData()
  const { deleteElementByTarget } = useDeleteElement()

  // 将选中元素数据加密后复制到剪贴板
  const copyElement = async (): Promise<string | null> => {
    if (!activeElementIdList.value.length) return null
    const slideId = currentSlide.value.id

    const text = encrypt(JSON.stringify({
      type: 'elements',
      data: activeElementList.value,
    }))

    try {
      await copyText(text)
      if (!mainStore.disableHotkeys && currentSlide.value?.id === slideId) mainStore.setEditorareaFocus(true)
      return text
    }
    catch (error) {
      message.warning(error instanceof Error ? error.message : '复制失败，请重试。')
      return null
    }
  }

  // 将选中元素复制后删除（剪切）
  const cutElement = async () => {
    if (mainStore.disableHotkeys || !currentSlide.value) return
    const target = {
      slideId: currentSlide.value.id,
      elementIds: activeGroupElementId.value ? [activeGroupElementId.value] : [...activeElementIdList.value],
    }
    const sourceSlides = slidesStore.slides
    const original = JSON.stringify(currentSlide.value.elements.filter(el => target.elementIds.includes(el.id)))
    if (!await copyElement()) return
    // 剪贴板确认期间生成锁或权限可能变化，冻结身份不能代替当前编辑资格。
    if (mainStore.disableHotkeys) return
    const source = slidesStore.slides.find(slide => slide.id === target.slideId)
    // 权限确认期间可能改字或重开文稿，不能删除尚未复制的新内容。
    if (slidesStore.slides === sourceSlides && source &&
      JSON.stringify(source.elements.filter(el => target.elementIds.includes(el.id))) === original) deleteElementByTarget(target)
    else message.warning('原对象已变化，已复制原内容并保留当前对象。')
  }

  // 尝试将剪贴板元素数据解密后进行粘贴
  const pasteElement = () => {
    readClipboard().then(text => {
      if (!mainStore.disableHotkeys) pasteTextClipboardData(text)
    }).catch(err => message.warning(err instanceof Error ? err.message : '粘贴失败，请重试。'))
  }

  // 将选中元素复制后立刻粘贴
  const quickCopyElement = async () => {
    if (mainStore.disableHotkeys || !currentSlide.value) return
    const slideId = currentSlide.value.id
    const sourceSlides = slidesStore.slides
    const text = await copyElement()
    // 复用刚确认写入的同一份内容，避免写后读再次请求权限或读到其他应用的新内容。
    if (text && !mainStore.disableHotkeys && slidesStore.slides === sourceSlides && currentSlide.value?.id === slideId) pasteTextClipboardData(text)
  }

  return {
    copyElement,
    cutElement,
    pasteElement,
    quickCopyElement,
  }
}
