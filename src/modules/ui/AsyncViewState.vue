<template>
  <Dialog
    v-if="dismissible"
    open
    class="max-w-md"
    :title="translate(failed ? 'async.failed' : 'async.loading', { label })"
    :aria-busy="!failed"
    @dismiss="emit('dismiss')"
  >
    <div class="space-y-4">
      <template v-if="failed">
        <Alert tone="error">
          {{ translate('async.retryHint') }}
        </Alert>
        <div class="flex items-center justify-end gap-2">
          <Button variant="outline" @click="emit('dismiss')">{{
            translate('dialog.close')
          }}</Button>
          <Button @click="emit('retry')">{{ translate('async.retry') }}</Button>
        </div>
      </template>
      <template v-else>
        <div class="space-y-2.5">
          <Skeleton class="h-4 w-3/4" />
          <Skeleton class="h-4 w-full" />
          <Skeleton class="h-4 w-2/3" />
        </div>
        <div class="flex justify-end">
          <Button variant="outline" size="sm" @click="emit('dismiss')">{{
            translate('async.cancel')
          }}</Button>
        </div>
      </template>
    </div>
  </Dialog>

  <section
    v-else
    class="async-view-state mx-auto w-full max-w-[1680px] px-[var(--workspace-gutter)] py-10"
    :aria-busy="!failed"
  >
    <div class="max-w-2xl space-y-4 text-control text-muted-foreground">
      <template v-if="failed">
        <Alert tone="error" :title="translate('async.failed', { label })">
          {{ translate('async.retryHint') }}
        </Alert>
        <div class="flex items-center gap-2">
          <Button @click="emit('retry')">{{ translate('async.retry') }}</Button>
        </div>
      </template>
      <template v-else>
        <div class="space-y-3">
          <Skeleton class="h-5 w-1/3" />
          <Skeleton class="h-4 w-full" />
          <Skeleton class="h-4 w-5/6" />
          <Skeleton class="h-4 w-2/3" />
        </div>
        <p role="status">{{ translate('async.loading', { label }) }}</p>
      </template>
    </div>
  </section>
</template>
<script setup lang="ts">
import { translate } from '../i18n'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Skeleton from '@/components/ui/Skeleton.vue'

// 按需加载内容的等待与失败状态；弹层类内容以模态窗口呈现，页面类内容占据原位置。
defineProps<{ label: string; failed: boolean; dismissible?: boolean }>()
const emit = defineEmits<{ retry: []; dismiss: [] }>()
</script>
