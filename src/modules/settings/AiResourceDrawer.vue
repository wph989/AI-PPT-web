<template>
  <EditorDrawer class="ai-editor" :labelledby="titleId" :aria-busy="busy" @dismiss="emit('close')">
    <header class="editor-topline">
      <h2 :id="titleId" tabindex="-1">{{ title }}</h2>
      <ElButton
        :aria-label="closeLabel"
        :disabled="!closable"
        :title="closable ? undefined : '保存或测试结束、结果核对之后才能关闭'"
        native-type="button"
        @click="emit('close')"
      >
        <AppIcon name="close" />
      </ElButton>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="design-notice" role="status">{{ notice }}</p>
    <slot />
  </EditorDrawer>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
import AppIcon from '../ui/AppIcon.vue'
import EditorDrawer from '../ui/EditorDrawer.vue'

/**
 * 模型管理各抽屉的共用外壳：标题、关闭按钮和顶部的失败 / 提示。
 * 能不能关由调用方决定：close 事件只是请求，写入途中或结果待核对时调用方不响应即可。
 */
withDefaults(
  defineProps<{
    titleId: string
    title: string
    closeLabel: string
    busy?: boolean
    closable?: boolean
    error?: string
    notice?: string
  }>(),
  { closable: true, error: '', notice: '' }
)
const emit = defineEmits<{ close: [] }>()
</script>
