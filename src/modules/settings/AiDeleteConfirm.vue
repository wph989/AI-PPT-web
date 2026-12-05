<template>
  <div class="mt-5 border-t border-border pt-5 space-y-2.5">
    <h3 class="text-sm font-semibold text-foreground">
      {{ translate('delete.heading', { noun }) }}
    </h3>
    <p class="text-[13px] text-muted-foreground"><slot /></p>
    <p v-if="impact" class="text-[13px] text-muted-foreground">
      {{
        translate('delete.references', {
          bindings: impact.bindingCount,
          indexes: impact.indexCount,
        })
      }}
    </p>
    <ul
      v-if="impact?.references.length"
      class="list-disc pl-5 text-[13px] text-muted-foreground space-y-1"
    >
      <li v-for="(reference, index) in impact.references" :key="index">
        {{ reference.kind === 'index' ? translate('索引') : translate('功能绑定') }} ·
        {{ reference.label }}
      </li>
    </ul>
    <!-- 行内“删除”已经表明意图，这里给出影响并只确认一次。 -->
    <div
      class="my-4 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-4 space-y-2.5 text-[var(--status-danger-fg)]"
      role="group"
      :aria-labelledby="titleId"
    >
      <h3 :id="titleId" class="text-sm font-semibold">
        {{ translate('delete.confirm', { name }) }}
      </h3>
      <p class="text-[13px] opacity-90">
        {{ translate('未展示的其他授权范围引用也可能阻止删除。') }}
      </p>
      <div class="flex flex-wrap items-center gap-2 pt-1">
        <Button
          variant="destructive"
          size="sm"
          :disabled="disabled || !ready"
          :title="
            ready ? undefined : translate('请先读取当前{value1}，再确认删除', { value1: noun })
          "
          type="button"
          @click="emit('confirm')"
        >
          {{ translate('确认删除') }}{{ noun }}
        </Button>
        <Button
          variant="outline"
          size="sm"
          :disabled="disabled"
          type="button"
          @click="emit('cancel')"
        >
          {{ translate('取消') }}
        </Button>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { translate } from './messages'

import type { AiResourceImpact } from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'

/** 供应商与模型共用的删除确认区。默认插槽写这类资源删除后的后果。 */
defineProps<{
  noun: string
  name: string
  titleId: string
  impact: AiResourceImpact | null
  /** 手里有保存版本才能删除；没有时按钮置灰并说明先读取。 */
  ready: boolean
  disabled: boolean
}>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()
</script>
