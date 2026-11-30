<template>
  <p class="design-notice">
    上次请求结果尚未确认。保留原请求身份核对后，再开始新的上传。
    <ElButton
      :disabled="upload.busy || !!restriction"
      :title="restriction || undefined"
      @click="upload.reconcile()"
      native-type="button"
    >
      核对上次请求
    </ElButton>
    <ElButton
      v-if="upload.canDiscard"
      :disabled="upload.busy || !!restriction"
      :title="restriction || undefined"
      @click="upload.discard()"
      native-type="button"
    >
      结束本次上传
    </ElButton>
  </p>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
import type { SourceUploadModel } from './use-source-upload'

// 待核对上传的说明与出口：上传窗口内外各显示一次，窗口关着时也能核对。
defineProps<{
  upload: SourceUploadModel
  /** 当前账号不能上传时的原因；空串表示可以核对或结束。 */
  restriction: string
}>()
</script>
