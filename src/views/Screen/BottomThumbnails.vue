<template>
  <div class="bottom-thumbnails">
    <div class="thumbnails"
      ref="thumbnailsRef"
      @wheel.prevent="$event => handleMousewheelThumbnails($event)"
    >
      <button
        type="button"
        class="thumbnail"
        :class="{ 'active': index === slideIndex }"
        :aria-current="index === slideIndex ? 'page' : undefined"
        :aria-label="locale === 'en-US' ? `Slide ${index + 1}` : `第 ${index + 1} 页`"
        v-for="(slide, index) in slides"
        :key="slide.id"
        @click="turnSlideToIndex(index)"
      >
        <ThumbnailSlide :slide="slide" :size="100 / viewportRatio" :visible="index < slidesLoadLimit" />
      </button>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { nextTick, useTemplateRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import useLoadSlides from '@/hooks/useLoadSlides'
import { useLocale } from '@/modules/i18n'

import ThumbnailSlide from '@/views/components/ThumbnailSlide/index.vue'

const { slides, slideIndex, viewportRatio } = storeToRefs(useSlidesStore())
const { locale } = useLocale()
defineProps<{ turnSlideToIndex: (index: number) => void }>()

const thumbnailsRef = useTemplateRef<HTMLElement>('thumbnailsRef')

const { slidesLoadLimit } = useLoadSlides()

const handleMousewheelThumbnails = (e: WheelEvent) => {
  if (!thumbnailsRef.value) return
  thumbnailsRef.value.scrollBy(e.deltaY, 0)
}

watch(slideIndex, () => {
  nextTick(() => {
    if (!thumbnailsRef.value) return

    const activeThumbnailRef: HTMLElement | null = thumbnailsRef.value.querySelector('.thumbnail.active')
    if (!activeThumbnailRef) return

    const width = thumbnailsRef.value.offsetWidth
    const offsetLeft = activeThumbnailRef.offsetLeft + activeThumbnailRef.clientWidth / 2
    thumbnailsRef.value.scrollTo({ left: offsetLeft - width / 2, behavior: 'smooth' })
  })
})
</script>

<style lang="scss" scoped>
.bottom-thumbnails {
  width: 100%;
  position: fixed;
  left: 0;
  bottom: -120px;
  z-index: 4;
  transition: bottom $transitionDelay;

  &::after {
    content: '';
    width: 100%;
    height: 3px;
    position: absolute;
    left: 0;
    top: -3px;
  }

  &:hover, &:focus-within {
    bottom: 0;
    z-index: 20;
  }
}
.thumbnails {
  height: 120px;
  padding: 10px;
  white-space: nowrap;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  background-color: rgba($color: #000, $alpha: .75);
  position: relative;
}
.thumbnail {
  display: inline-block;
  cursor: pointer;
  outline: 2px solid #aaa;

  & + .thumbnail {
    margin-left: 10px;
  }

  &:hover {
    outline-color: $themeColor;
  }

  &.active {
    outline-width: 3px;
    outline-color: $themeColor;
  }

  &:focus-visible {
    outline: 2px solid #5eead4;
    outline-offset: 3px;
  }
}

</style>
