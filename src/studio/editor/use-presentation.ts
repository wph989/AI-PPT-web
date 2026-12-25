import { computed, ref, watch } from 'vue'
import type Button from '@/components/ui/Button.vue'
import useScreening from '@/hooks/useScreening'
import { useScreenStore, useSlidesStore } from '@/store'

export function usePresentation() {
  const screenStore = useScreenStore()
  const slidesStore = useSlidesStore()
  const { enterScreening: startSlideshow } = useScreening()
  const screening = computed(() => screenStore.screening)
  const hasSlides = computed(() => slidesStore.slides.length > 0)
  const presentButton = ref<InstanceType<typeof Button> | null>(null)

  // 结束放映时恢复启动按钮焦点；侧栏和原文稿状态继续由编辑器维护。
  watch(
    screening,
    (active) => {
      if (!active) presentButton.value?.focus({ preventScroll: true })
    },
    { flush: 'post' }
  )

  return { screening, hasSlides, presentButton, startSlideshow }
}
