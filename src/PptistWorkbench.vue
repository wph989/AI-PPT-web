<template>
  <Screen v-if="screening" />
  <Editor v-else-if="isDesktop" />
  <Mobile v-else />
</template>
<script setup lang="ts">
import { onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useScreenStore, useSnapshotStore, useSlidesStore } from '@/store'
import type { Slide } from '@/types/slides'
import Editor from './views/Editor/index.vue'
import Screen from './views/Screen/index.vue'
import Mobile from './views/Mobile/index.vue'
const props = defineProps<{ initialSlides: Slide[] }>()
const slidesStore = useSlidesStore()
const snapshotStore = useSnapshotStore()
const { screening } = storeToRefs(useScreenStore())
const isDesktop = window.matchMedia('(min-width: 900px)').matches
onMounted(async () => {
  // 只接收权威模型适配后的页面；不加载上游演示数据，也不删除离线编辑草稿。
  slidesStore.setSlides(props.initialSlides)
  await snapshotStore.initSnapshotDatabase()
})
</script>
