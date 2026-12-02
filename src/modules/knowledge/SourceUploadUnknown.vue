<template>
  <Alert tone="warning" class="flex flex-wrap items-center justify-between gap-3">
    <span>上次请求结果尚未确认。保留原请求身份核对后，再开始新的上传。</span>
    <div class="flex flex-wrap items-center gap-2">
      <Button
        variant="secondary"
        size="sm"
        :disabled="upload.busy || !!restriction"
        :title="restriction || undefined"
        @click="upload.reconcile()"
      >
        核对上次请求
      </Button>
      <Button
        v-if="upload.canDiscard"
        variant="outline"
        size="sm"
        :disabled="upload.busy || !!restriction"
        :title="restriction || undefined"
        @click="upload.discard()"
      >
        结束本次上传
      </Button>
    </div>
  </Alert>
</template>
<script setup lang="ts">
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import type { SourceUploadModel } from './use-source-upload'

// 待核对上传的说明与出口：上传窗口内外各显示一次，窗口关着时也能核对。
defineProps<{
  upload: SourceUploadModel
  /** 当前账号不能上传时的原因；空串表示可以核对或结束。 */
  restriction: string
}>()
</script>
