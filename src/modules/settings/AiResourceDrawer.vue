<template>
  <Sheet
    :open="true"
    :collapsed="workspaceBlocked"
    :labelledby="titleId"
    :aria-busy="busy"
    :close-disabled="!closable"
    :class="cn('max-w-[min(780px,calc(100vw-48px))]', props.class)"
    @dismiss="emit('close')"
  >
    <template #header>
      <header
        class="flex shrink-0 items-center justify-between gap-4 border-b border-border bg-white/88 px-6 py-4 backdrop-blur-xl backdrop-saturate-180"
      >
        <DialogTitle
          :id="titleId"
          as="h2"
          tabindex="-1"
          class="text-base font-semibold tracking-tight text-foreground focus:outline-none"
        >
          {{ title }}
        </DialogTitle>
        <Button
          variant="ghost"
          size="icon-sm"
          :aria-label="closeLabel"
          :disabled="!closable"
          :title="closable ? undefined : translate('保存或测试结束、结果核对之后才能关闭')"
          type="button"
          @click="emit('close')"
        >
          <X class="size-4" aria-hidden="true" />
        </Button>
      </header>
    </template>
    <Alert v-if="error" tone="error" class="mt-0 mb-4">{{ error }}</Alert>
    <Alert v-if="notice" tone="info" live-role="status" class="mt-0 mb-4">{{ notice }}</Alert>
    <slot />
    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
  </Sheet>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, inject, type HTMLAttributes } from 'vue'
import { DialogTitle } from 'reka-ui'
import { X } from '@lucide/vue'
import { cn } from '@/lib/utils'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Sheet from '@/components/ui/Sheet.vue'
import { aiWorkspaceBlockedKey } from './ai-workspace-context'

/**
 * 模型管理各抽屉的共用外壳：标题、关闭按钮和顶部的失败 / 提示。
 * 能不能关由调用方决定：close 事件只是请求，写入途中或结果待核对时调用方不响应即可。
 */
const props = withDefaults(
  defineProps<{
    titleId: string
    title: string
    closeLabel: string
    busy?: boolean
    closable?: boolean
    error?: string
    notice?: string
    class?: HTMLAttributes['class']
  }>(),
  { closable: true, error: '', notice: '', class: '' }
)
const emit = defineEmits<{ close: [] }>()
const workspaceBlocked = inject(
  aiWorkspaceBlockedKey,
  computed(() => false)
)
</script>
