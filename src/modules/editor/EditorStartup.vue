<template>
  <section
    class="editor-startup grid h-full flex-1 grid-cols-1 grid-rows-[48px_42px_minmax(0,1fr)_28px] bg-[var(--editor-stage)]"
    aria-label="在线编辑器准备状态"
  >
    <header class="flex items-center gap-3 border-b border-border bg-card px-4">
      <Button variant="ghost" size="sm" aria-label="返回工作台" @click="$emit('close')">
        <ArrowLeft class="size-4" aria-hidden="true" />
        <span>工作台</span>
      </Button>
      <h2 id="editor-title" class="m-0 truncate text-sm font-semibold text-foreground">
        {{ initialSnapshot?.deck.title || '文稿编辑' }}
      </h2>
    </header>

    <div
      class="flex items-center gap-2 border-b border-border bg-background/95 px-4 text-xs text-muted-foreground"
      aria-hidden="true"
    >
      <span
        v-for="pill in ['插入元素', '文字样式', '图层排列']"
        :key="pill"
        class="rounded-md bg-secondary px-2.5 py-1"
      >
        {{ pill }}
      </span>
    </div>

    <div
      class="grid place-items-center p-8 text-center text-muted-foreground"
      :aria-busy="!failed && !error"
    >
      <div class="max-w-sm space-y-4">
        <div
          v-if="!failed && !error"
          class="mx-auto w-10 h-1 rounded-full bg-[var(--status-brand-border)] animate-pulse"
        />
        <p :role="failed || error ? 'alert' : 'status'" class="text-sm text-foreground">
          {{ error ? '在线编辑器加载失败，请重新加载。' : message || '正在准备在线编辑器…' }}
        </p>
        <Button v-if="error" variant="outline" size="sm" @click="reload">重新加载</Button>
        <Button v-else-if="failed" variant="outline" size="sm" @click="$emit('retry')">
          重新读取
        </Button>
      </div>
    </div>

    <footer
      class="flex items-center border-t border-border bg-card px-4 text-xs text-muted-foreground"
    >
      {{ failed || error ? '编辑器尚未就绪' : '正文、草稿与编辑工具正在准备' }}
    </footer>
  </section>
</template>
<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
import type { WorkspaceSnapshot } from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'

/**
 * 编辑器就绪之前占住它的位置：版式与单行页头 + 42px 平铺工具栏对齐，就绪时不跳动。
 */
defineProps<{
  initialSnapshot?: WorkspaceSnapshot
  error?: Error
  failed?: boolean
  message?: string
}>()
defineEmits<{ close: []; retry: [] }>()
function reload() {
  window.location.reload()
}
</script>
