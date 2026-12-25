<template>
  <MoveablePanel 
    class="countdown-timer"
    role="region"
    :aria-label="isEn ? 'Presentation timer' : '放映计时器'"
    :width="244"
    :height="124"
    :left="left" 
    :top="top"
    @keydown.esc.stop="emit('close')"
  >
    <div class="header">
      <button ref="startButton" type="button" class="text-btn" @mousedown.stop @click="toggle()">
        {{ inTiming ? (isEn ? 'Pause' : '暂停') : (isEn ? 'Start' : '开始') }}
      </button>
      <button type="button" class="text-btn" @mousedown.stop @click="reset()">{{ isEn ? 'Reset' : '重置' }}</button>
      <button type="button" class="text-btn" :aria-pressed="isCountdown" @mousedown.stop @click="toggleCountdown()">
        {{ isEn ? 'Countdown' : '倒计时' }}
      </button>
      <button type="button" class="close-btn" :aria-label="isEn ? 'Close timer' : '关闭计时器'" @mousedown.stop @click="emit('close')">
        <i-icon-park-outline:close aria-hidden="true" />
      </button>
    </div>
    <div class="content">
      <div class="timer">
        <input 
          type="text"
          inputmode="numeric"
          :aria-label="isEn ? 'Minutes' : '分钟'"
          :value="fillDigit(minute, 2)"
          :maxlength="3" :disabled="inputEditable"
          @mousedown.stop 
          @blur="$event => changeTime($event, 'minute')"
          @keydown.enter.prevent="$event => changeTime($event, 'minute')"
        >
      </div>
      <div class="colon" aria-hidden="true">:</div>
      <div class="timer">
        <input 
          type="text"
          inputmode="numeric"
          :aria-label="isEn ? 'Seconds' : '秒'"
          :value="fillDigit(second, 2)"
          :maxlength="3" :disabled="inputEditable"
          @mousedown.stop 
          @blur="$event => changeTime($event, 'second')"
          @keydown.enter.prevent="$event => changeTime($event, 'second')"
        >
      </div>
    </div>

  </MoveablePanel>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import { fillDigit } from '@/utils/common'
import { useLocale } from '@/modules/i18n'

import MoveablePanel from '@/components/MoveablePanel.vue'

withDefaults(defineProps<{
  left?: number
  top?: number
}>(), {
  left: 5,
  top: 5,
})

const emit = defineEmits<{
  (event: 'close'): void
}>()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const startButton = useTemplateRef<HTMLButtonElement>('startButton')
onMounted(() => startButton.value?.focus({ preventScroll: true }))

const timer = ref<number | null>(null)
const inTiming = ref(false)
const isCountdown = ref(false)
const time = ref(0)
const minute = computed(() => Math.floor(time.value / 60))
const second = computed(() => time.value % 60)

const inputEditable = computed(() => {
  return !isCountdown.value || inTiming.value
})

const clearTimer = () => {
  if (timer.value) clearInterval(timer.value)
}

onUnmounted(clearTimer)

const pause = () => {
  clearTimer()
  inTiming.value = false
}

const reset = () => {
  clearTimer()
  inTiming.value = false
  
  if (isCountdown.value) time.value = 600
  else time.value = 0
}

const start = () => {
  clearTimer()

  if (isCountdown.value) {
    timer.value = setInterval(() => {
      time.value = time.value - 1

      if (time.value <= 0) reset()
    }, 1000)
  }
  else {
    timer.value = setInterval(() => {
      time.value = time.value + 1

      if (time.value > 36000) pause()
    }, 1000)
  }

  inTiming.value = true
}

const toggle = () => {
  if (inTiming.value) pause()
  else start()
}

const toggleCountdown = () => {
  isCountdown.value = !isCountdown.value
  reset()
}

const changeTime = (e: FocusEvent | KeyboardEvent, type: 'minute' | 'second') => {
  const inputRef = e.target as HTMLInputElement
  let value = inputRef.value
  const isNumber = /^(\d)+$/.test(value)
  if (isNumber) {
    if (type === 'second' && +value >= 60) value = '59'
    time.value = type === 'minute' ? (+value * 60 + second.value) : (+value + minute.value * 60)
  }
  else inputRef.value = type === 'minute' ? fillDigit(minute.value, 2) : fillDigit(second.value, 2)
}
</script>

<style lang="scss" scoped>
.countdown-timer {
  color: var(--foreground);
  background: var(--card);
  border-color: var(--border);
  border-radius: 12px;
  user-select: none;
}
.header {
  font-size: 12px;
  padding-bottom: 9px;
  margin-bottom: 10px;
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  gap: 4px;

  button {
    min-height: 26px;
    padding-inline: 7px;
    border-radius: 6px;
    cursor: pointer;

    &:hover, &[aria-pressed='true'] {
      color: var(--accent-teal-fg);
      background: var(--secondary);
    }
  }
  .close-btn {
    margin-inline-start: auto;
    min-width: 26px;
    font-size: 15px;
  }
}
.content {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 10px;
  font-variant-numeric: tabular-nums;
}
.timer {
  width: 64px;
  height: 48px;

  input {
    width: 100%;
    height: 100%;
    border: 1px solid var(--border);
    border-radius: 8px;
    color: var(--foreground);
    background-color: var(--secondary);
    text-align: center;
    font-size: 24px;
  }
}
.colon {
  color: var(--muted-foreground);
  font-size: 23px;
}
</style>
