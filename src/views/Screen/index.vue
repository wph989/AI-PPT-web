<template>
  <main ref="screen" class="pptist-screen" :aria-label="ariaLabel" tabindex="-1">
    <AudienceView v-if="audienceSession" />
    <BaseView v-else-if="viewMode === 'base'" :changeViewMode="changeViewMode" :openAudience="openAudience" />
    <PresenterView v-else :changeViewMode="changeViewMode" :openAudience="openAudience" />
  </main>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, onUnmounted, provide, ref } from 'vue'
import { KEYS } from '@/configs/hotkey'
import useScreening from '@/hooks/useScreening'
import { useLocale } from '@/modules/i18n'
import { audienceChannelKey } from './audience-channel'

import AudienceView from './AudienceView.vue'
import BaseView from './BaseView.vue'
import PresenterView from './PresenterView.vue'

const props = defineProps<{ audienceSession?: string }>()
const audienceSession = props.audienceSession
const sessionId = audienceSession ?? crypto.randomUUID()
const channelName = `pptist-audience-${sessionId}`
provide(audienceChannelKey, channelName)
const screen = ref<HTMLElement>()
const viewMode = ref<'base' | 'presenter'>('base')
const { locale } = useLocale()
const ariaLabel = computed(() => {
  if (locale.value === 'en-US') return audienceSession ? 'Audience view' : 'Slide show'
  return audienceSession ? '观众视图' : '幻灯片放映'
})

const focusStage = () => screen.value?.focus({ preventScroll: true })

const changeViewMode = (mode: 'base' | 'presenter') => {
  viewMode.value = mode
  void nextTick(focusStage)
}

const openAudience = () => {
  const url = new URL(location.pathname, location.origin)
  url.search = new URLSearchParams({ mode: 'audience', presentation: sessionId }).toString()
  window.open(url, `pptist-audience-${sessionId}`, 'popup')
}

const { exitScreening } = useScreening()
const syncChannel = audienceSession ? null : new BroadcastChannel(channelName)

// 快捷键退出放映（观众视图中 ESC 不响应，由用户直接关闭窗口）
const keydownListener = (e: KeyboardEvent) => {
  const key = e.key.toUpperCase()
  if (key === KEYS.ESC) exitScreening()
}

onMounted(() => {
  if (!audienceSession) {
    document.addEventListener('keydown', keydownListener)
    focusStage()
  }
})
onUnmounted(() => {
  if (!audienceSession) document.removeEventListener('keydown', keydownListener)
  // 主窗口离开放映后结束对应观众窗口，其他放映会话不受影响。
  syncChannel?.postMessage({ type: 'EXIT' })
  syncChannel?.close()
})
</script>

<style lang="scss" scoped>
.pptist-screen {
  position: fixed;
  inset: 0;
  z-index: 40;
  isolation: isolate;
  overflow: hidden;
  background: #1d1d1d;
}
</style>
