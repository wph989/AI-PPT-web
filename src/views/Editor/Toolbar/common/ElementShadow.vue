<template>
  <div class="element-shadow">
    <div class="row">
      <Checkbox :value="hasShadow" @update:value="toggleShadow">启用阴影</Checkbox>
    </div>
    <template v-if="hasShadow && shadow">
      <div class="row">
        <div style="width: 40%;">水平阴影：</div>
        <NumberInput label="水平阴影"
          style="width: 60%;"
          :min="-20" 
          :max="20" 
          :step="1" 
          :value="shadow.h" 
          @update:value="value => updateShadow({ h: value as number })"
        />
      </div>
      <div class="row">
        <div style="width: 40%;">垂直阴影：</div>
        <NumberInput label="垂直阴影"
          style="width: 60%;"
          :min="-20"
          :max="20"
          :step="1"
          :value="shadow.v"
          @update:value="value => updateShadow({ v: value as number })"
        />
      </div>
      <div class="row">
        <div style="width: 40%;">模糊距离：</div>
        <NumberInput label="阴影模糊距离"
          style="width: 60%;"
          :min="1"
          :max="30"
          :step="1"
          :value="shadow.blur"
          @update:value="value => updateShadow({ blur: value as number })"
        />
      </div>
      <div class="row">
        <div style="width: 40%;">阴影颜色：</div>
        <Popover trigger="click" focus-content style="width: 60%;">
          <template #content>
            <ColorPicker
              :modelValue="shadow.color"
              @update:modelValue="value => updateShadow({ color: value })"
            />
          </template>
          <ColorButton aria-label="阴影颜色" :color="shadow.color" />
        </Popover>
      </div>
    </template>
  </div>
</template>

<script lang="ts" setup>
import { ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTElementShadow } from '@/types/slides'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import tinycolor from 'tinycolor2'

import ColorButton from '@/components/ColorButton.vue'
import ColorPicker from '@/components/ColorPicker/index.vue'
import Checkbox from '@/components/Checkbox.vue'
// 数值输入沿用原生范围限制，并让键盘用户可以精确设置阴影偏移与模糊。
import NumberInput from '@/components/NumberInput.vue'
import Popover from '@/components/Popover.vue'

const slidesStore = useSlidesStore()
const { theme } = storeToRefs(slidesStore)
const { handleElement } = storeToRefs(useMainStore())

const shadow = ref<PPTElementShadow>()
const hasShadow = ref(false)

watch(handleElement, () => {
  if (!handleElement.value) return
  shadow.value = 'shadow' in handleElement.value ? handleElement.value.shadow : undefined
  hasShadow.value = !!shadow.value
}, { deep: true, immediate: true })

const { addHistorySnapshot } = useHistorySnapshot()

const updateShadow = (shadowProps: Partial<PPTElementShadow>) => {
  if (!handleElement.value || !shadow.value) return
  const _shadow = { ...shadow.value, ...shadowProps }
  slidesStore.updateElement({ id: handleElement.value.id, props: { shadow: _shadow } })
  addHistorySnapshot()
}

const toggleShadow = (checked: boolean) => {
  if (!handleElement.value) return
  if (checked) {
    // 云端无阴影主题投影为透明零偏移；开启效果时给出可见默认值，保留已有有效主题阴影。
    const _shadow: PPTElementShadow = tinycolor(theme.value.shadow.color).getAlpha() > 0
      ? { ...theme.value.shadow }
      : { h: 3, v: 3, blur: 4, color: 'rgba(0, 0, 0, 0.25)' }
    slidesStore.updateElement({ id: handleElement.value.id, props: { shadow: _shadow } })
  }
  else {
    slidesStore.removeElementProps({ id: handleElement.value.id, propName: 'shadow' })
  }
  addHistorySnapshot()
}
</script>

<style lang="scss" scoped>
.row {
  width: 100%;
  min-height: 38px;
  display: flex;
  align-items: center;
  margin-bottom: 10px;
}
</style>
