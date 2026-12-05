<template>
  <Alert tone="warning" class="flex flex-wrap items-center justify-between gap-3">
    <span>{{ translate('knowledge.detail.previousRequestUnknown') }}</span>
    <div class="flex flex-wrap items-center gap-2">
      <Button
        variant="secondary"
        size="sm"
        :disabled="upload.busy || !!restriction"
        :title="restriction || undefined"
        @click="upload.reconcile()"
      >
        {{ translate('knowledge.detail.verifyPreviousRequest') }}
      </Button>
      <Button
        v-if="upload.canDiscard"
        variant="outline"
        size="sm"
        :disabled="upload.busy || !!restriction"
        :title="restriction || undefined"
        @click="upload.discard()"
      >
        {{ translate('knowledge.detail.endUpload') }}
      </Button>
    </div>
  </Alert>
</template>
<script setup lang="ts">
import { translate } from './messages'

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
