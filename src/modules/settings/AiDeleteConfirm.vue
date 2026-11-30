<template>
  <div class="delete-section">
    <h3>删除{{ noun }}</h3>
    <p class="muted"><slot /></p>
    <p v-if="impact" class="muted">
      可见引用：{{ impact.bindingCount }} 个功能绑定、{{ impact.indexCount }} 个索引。
    </p>
    <ul v-if="impact?.references.length">
      <li v-for="(reference, index) in impact.references" :key="index">
        {{ reference.kind === 'index' ? '索引' : '功能绑定' }} · {{ reference.label }}
      </li>
    </ul>
    <!-- 行内“删除”已经表明意图，这里给出影响并只确认一次。 -->
    <div class="delete-confirm" role="group" :aria-labelledby="titleId">
      <h3 :id="titleId">确认删除 {{ name }}？</h3>
      <p>未展示的其他授权范围引用也可能阻止删除。</p>
      <ElButton
        :disabled="disabled || !ready"
        :title="ready ? undefined : `请先读取当前${noun}，再确认删除`"
        native-type="button"
        @click="emit('confirm')"
      >
        确认删除{{ noun }}
      </ElButton>
      <ElButton :disabled="disabled" native-type="button" @click="emit('cancel')">取消</ElButton>
    </div>
  </div>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
import type { AiResourceImpact } from '@aippt/protocol/types'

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
<style scoped>
.delete-section {
  border-top: 1px solid #e5eaf1;
  padding-top: 20px;
  margin-top: 20px;
}
.delete-confirm {
  margin: 16px 0;
  padding: 18px;
  border: 1px solid #f2d5d0;
  border-radius: 8px;
  background: #fff8f6;
}
.delete-confirm button {
  margin-right: 8px;
}
</style>
