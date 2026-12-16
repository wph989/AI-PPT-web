<template>
  <div class="select-wrap" v-if="disabled">
    <button
      type="button"
      disabled
      class="select disabled"
      ref="selectRef"
      :aria-label="label || searchLabel"
    >
      <div class="selector">{{ value }}</div>
      <div class="icon">
        <slot name="icon">
          <i-icon-park-outline:down />
        </slot>
      </div>
    </button>
  </div>
  <Popover
    class="select-wrap"
    trigger="click"
    v-model:value="popoverVisible"
    placement="bottom"
    :contentStyle="{
      padding: 0,
      boxShadow: '0 6px 16px 0 rgba(0, 0, 0, 0.08)',
    }"
    v-else
  >
    <template #content>
      <template v-if="search">
        <input
          ref="searchInputRef"
          class="select-search"
          role="combobox"
          :aria-label="searchLabel"
          aria-expanded="true"
          :aria-controls="listId"
          :aria-activedescendant="activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined"
          aria-autocomplete="list"
          :placeholder="searchLabel"
          v-model="searchKey"
          @keydown="onKeydown"
          :style="{ width: width + 2 + 'px' }"
        />
        <Divider :margin="0" />
      </template>
      <div
        class="options"
        role="listbox"
        :id="listId"
        :aria-label="label || searchLabel"
        ref="optionsRef"
        :style="{ width: width + 2 + 'px' }"
      >
        <div
          class="option"
          role="option"
          :id="`${listId}-${index}`"
          :aria-selected="option.value === value"
          :aria-disabled="option.disabled || undefined"
          :class="{
            disabled: option.disabled,
            selected: option.value === value,
            highlighted: index === activeIndex,
          }"
          v-for="(option, index) in showOptions"
          :key="option.value"
          @click="handleSelect(option)"
        >
          {{ option.label }}
        </div>
        <p v-if="!showOptions.length" role="status">没有匹配选项</p>
      </div>
    </template>
    <button
      type="button"
      class="select"
      ref="selectRef"
      role="combobox"
      :aria-label="label || searchLabel"
      :aria-expanded="popoverVisible"
      :aria-controls="listId"
      aria-haspopup="listbox"
      :aria-activedescendant="
        popoverVisible && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined
      "
      @keydown="onKeydown"
    >
      <div class="selector">{{ showLabel }}</div>
      <div class="icon">
        <slot name="icon">
          <i-icon-park-outline:down />
        </slot>
      </div>
    </button>
  </Popover>
</template>

<script lang="ts" setup>
import {
  computed,
  onMounted,
  onUnmounted,
  ref,
  watch,
  nextTick,
  onBeforeUnmount,
  useTemplateRef,
  useId,
} from 'vue'
import Popover from './Popover.vue'
import Divider from './Divider.vue'

interface SelectOption {
  label: string
  value: string | number
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    value: string | number
    options: SelectOption[]
    disabled?: boolean
    autofocus?: boolean
    defaultLabel?: string
    search?: boolean
    searchLabel?: string
    label?: string
  }>(),
  {
    disabled: false,
    autofocus: false,
    defaultLabel: '',
    search: false,
    searchLabel: '搜索',
  }
)

const emit = defineEmits<{
  (event: 'update:value', payload: string | number): void
}>()

const popoverVisible = ref(false)
const listId = `select-${useId()}`
const activeIndex = ref(-1)
function onKeydown(event: KeyboardEvent) {
  // 收起后让下一次 Escape 交给父弹层，键盘用户才能逐层退出并恢复焦点。
  if (event.key === 'Escape' && popoverVisible.value) {
    event.preventDefault()
    event.stopPropagation()
    popoverVisible.value = false
    selectRef.value?.focus()
  }
  else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
    event.preventDefault()
    event.stopPropagation()
    popoverVisible.value = true
    const enabled = showOptions.value
      .map((option, index) => (option.disabled ? -1 : index))
      .filter((index) => index >= 0)
    const position = enabled.indexOf(activeIndex.value)
    activeIndex.value =
      event.key === 'Home'
        ? (enabled[0] ?? -1)
        : event.key === 'End'
          ? (enabled[enabled.length - 1] ?? -1)
          : (enabled[
            (position + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length
          ] ?? -1)
    nextTick(() =>
      document
        .getElementById(`${listId}-${activeIndex.value}`)
        ?.scrollIntoView({ block: 'nearest' })
    )
  }
  else if (event.key === 'Enter' || (event.key === ' ' && event.target === selectRef.value)) {
    event.preventDefault()
    event.stopPropagation()
    if (popoverVisible.value && activeIndex.value >= 0) {
      handleSelect(showOptions.value[activeIndex.value])
    }
    else popoverVisible.value = true
  }
  else if (event.key === 'Tab') popoverVisible.value = false
}
const width = ref(0)
const searchKey = ref('')
const selectRef = useTemplateRef<HTMLElement>('selectRef')
const optionsRef = useTemplateRef<HTMLElement>('optionsRef')
const searchInputRef = useTemplateRef<HTMLInputElement>('searchInputRef')

const showLabel = computed(() => {
  return (
    props.options.find((item) => item.value === props.value)?.label ||
    props.defaultLabel ||
    props.value
  )
})

const showOptions = computed(() => {
  if (!props.search) return props.options
  if (!searchKey.value.trim()) return props.options
  const opts = props.options.filter((item) => {
    return item.label.toLowerCase().indexOf(searchKey.value.toLowerCase()) !== -1
  })
  return opts
})
watch(searchKey, () => {
  activeIndex.value = showOptions.value.findIndex((option) => !option.disabled)
})

watch(popoverVisible, () => {
  if (popoverVisible.value) {
    activeIndex.value = showOptions.value.findIndex(
      (option) => option.value === props.value && !option.disabled
    )
    nextTick(() => {
      if (searchInputRef.value) searchInputRef.value.focus()
      if (props.autofocus && optionsRef.value) {
        optionsRef.value.querySelector('.option.selected')?.scrollIntoView({ block: 'center' })
      }
    })
  }
  else searchKey.value = ''
})
onBeforeUnmount(() => {
  searchKey.value = ''
})

const updateWidth = () => {
  if (!selectRef.value) return
  width.value = selectRef.value.clientWidth
}
const resizeObserver = new ResizeObserver(updateWidth)
onMounted(() => {
  if (!selectRef.value) return
  resizeObserver.observe(selectRef.value)
})
onUnmounted(() => {
  if (!selectRef.value) return
  resizeObserver.unobserve(selectRef.value)
})

const handleSelect = (option: SelectOption) => {
  if (option.disabled) return

  emit('update:value', option.value)
  popoverVisible.value = false
  selectRef.value?.focus()
}
</script>

<style lang="scss" scoped>
.select {
  display: block;
  text-align: left;
  min-height: 32px;
  padding: 0 32px 0 0;
  width: 100%;
  height: 32px;
  padding-right: 32px;
  border-radius: $borderRadius;
  transition: border-color 0.25s;
  font-size: 13px;
  user-select: none;
  background-color: #fff;
  border: 1px solid #d9d9d9;
  position: relative;
  cursor: pointer;

  &:not(.disabled):hover {
    border-color: $themeColor;
  }

  &.disabled {
    background-color: #f5f5f5;
    border-color: #dcdcdc;
    color: #b7b7b7;
    cursor: default;
  }

  .selector {
    min-width: 50px;
    height: 30px;
    line-height: 30px;
    padding-left: 10px;
    @include ellipsis-oneline();
  }
}
.options {
  max-height: 260px;
  padding: 5px;
  overflow: auto;
  text-align: left;
  font-size: 13px;
  user-select: none;
}
.option {
  height: 32px;
  line-height: 32px;
  padding: 0 5px;
  border-radius: $borderRadius;
  &.highlighted {
    background-color: #e7edff;
    outline: 2px solid #3157d5;
    outline-offset: -2px;
  }
  @include ellipsis-oneline();

  &.disabled {
    color: #b7b7b7;
  }
  &:not(.disabled, .selected):hover {
    background-color: rgba($color: $themeColor, $alpha: 0.05);
    cursor: pointer;
  }

  &.selected {
    color: $themeColor;
    font-weight: 700;
  }
}
.icon {
  width: 32px;
  height: 30px;
  color: #bfbfbf;
  position: absolute;
  top: 0;
  right: 0;
  display: flex;
  justify-content: center;
  align-items: center;
}
</style>
