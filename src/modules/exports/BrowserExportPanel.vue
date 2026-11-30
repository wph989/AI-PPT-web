<template>
  <SurfaceCard as="section" class="browser-export" aria-labelledby="browser-export-title">
    <h3 id="browser-export-title">导出保存版本</h3>
    <p class="muted">
      先在编辑器保存历史版本，再选择导出。文件固定于所选版本，后续编辑不影响本次导出。
    </p>
    <ol class="export-stages" aria-label="导出步骤">
      <li
        v-for="(name, index) in stages"
        :key="name"
        :aria-current="index === model.stage ? 'step' : undefined"
      >
        {{ name }}
      </li>
    </ol>
    <p v-if="model.error" class="error" role="alert">{{ model.error }}</p>
    <p v-if="model.notice" role="status">{{ model.notice }}</p>
    <p v-if="!model.allowed" role="status">当前导出资格已变化，请关闭面板后重新核对。</p>
    <template v-else-if="!model.state">
      <label for="export-version">保存版本</label>
      <select
        id="export-version"
        v-model="model.selected"
        :disabled="model.busy || !model.versions.length"
      >
        <option disabled value="">请选择保存版本</option>
        <option v-for="version in model.versions" :key="version.id" :value="version.id">
          {{ version.label }}
        </option>
      </select>
      <div class="row-actions">
        <ElButton :disabled="model.busy" native-type="button" @click="model.reloadVersions">
          刷新版本
        </ElButton>
        <LoadMoreButton
          v-if="model.hasMoreVersions"
          :disabled="model.busy"
          @click="model.moreVersions"
        >
          加载更多版本
        </LoadMoreButton>
        <ElButton
          :disabled="model.busy || !model.selected"
          :title="model.selected ? undefined : '请先选择保存版本'"
          native-type="button"
          type="primary"
          @click="model.start"
        >
          准备 PPTX
        </ElButton>
      </div>
      <div v-if="!model.busy && !model.error && !model.versions.length" class="export-empty">
        <p role="status">还没有完整保存版本，请先在编辑器保存历史版本。</p>
        <ElButton
          :disabled="!model.canSaveVersion"
          native-type="button"
          @click="emit('saveVersion')"
        >
          前往保存历史版本
        </ElButton>
        <p v-if="!model.canSaveVersion" class="muted">
          需要文稿编辑与历史版本保存权限，请联系文稿维护者。
        </p>
      </div>
    </template>
    <template v-else>
      <p>保存版本 {{ model.state.versionId }}<br />{{ model.status }}</p>
      <p v-if="model.state.terminal" class="error" role="alert">
        本次导出无法继续：{{ model.state.terminal.message }}
        结束本次导出后，可以重新选择保存版本。
      </p>
      <div class="row-actions">
        <ElButton
          v-if="!model.state.terminal || model.state.blob"
          :disabled="model.busy"
          native-type="button"
          @click="model.resume(false)"
        >
          {{ model.state.blob ? '下载同一 PPTX' : '核对并准备原 PPTX' }}
        </ElButton>
        <ElButton
          v-if="!model.state.terminal"
          :disabled="!!model.publishReason"
          :title="model.publishReason || undefined"
          native-type="button"
          type="primary"
          @click="model.resume(true)"
        >
          {{ model.run?.state === 'verifying' ? '后台正在发布' : '上传并发布历史' }}
        </ElButton>
        <ElButton
          v-if="!model.state.terminal || model.state.accepted"
          :disabled="model.busy"
          native-type="button"
          @click="model.refresh"
        >
          核对发布状态
        </ElButton>
        <ElButton
          v-if="model.finished"
          :disabled="model.busy"
          native-type="button"
          @click="model.reset"
        >
          结束本次导出
        </ElButton>
      </div>
      <p class="muted">
        关闭后保留原请求和已生成文件。后台发布成功后才可从导出历史下载；取消或失败后不会采用迟到文件。
      </p>
    </template>
    <p v-if="model.busy" role="status">
      {{ model.state ? '正在处理原导出请求…' : '正在读取保存版本…' }}
    </p>
  </SurfaceCard>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
import type { Deck } from '@aippt/protocol/types'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { useBrowserExport } from './use-browser-export'

/** 导出面板：选保存版本、准备 PPTX、发布到导出历史。这里只呈现，状态和动作在 use-browser-export.ts。 */
const props = defineProps<{ deck: Deck }>()
const emit = defineEmits<{
  /** 服务器上的导出记录有了变化，历史列表该重读了。 */
  changed: []
  /** 还没有保存版本：请外面带用户去保存一份历史版本。 */
  saveVersion: []
}>()
const stages = ['选择保存版本', '准备 PPTX', '发布与下载']
const model = useBrowserExport({ deck: () => props.deck, onChanged: () => emit('changed') })
</script>
<style scoped>
.browser-export {
  margin: 20px 0;
  padding: 20px;
}
.browser-export h3 {
  margin-top: 0;
  font-size: 21px;
}
.browser-export select {
  display: block;
  width: 100%;
  margin: 8px 0 16px;
}
.browser-export p {
  overflow-wrap: anywhere;
}
/* 固定版本、浏览器文件与后台发布是三个实际步骤，不能把本地下载误写成历史已发布。 */
.export-stages {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 20px 0;
  padding: 0;
  list-style: none;
  counter-reset: export-stage;
}
.export-stages li {
  padding: 8px 12px;
  border: 1px solid #d3dce8;
  border-radius: 6px;
  background: #f7f9fc;
  color: #52647d;
  font-size: 15px;
  counter-increment: export-stage;
}
.export-stages li::before {
  content: counter(export-stage) '. ';
}
/* 当前步骤除了换色还加粗：颜色不是唯一的区分。 */
.export-stages li[aria-current='step'] {
  border-color: #3157d5;
  background: #eef3ff;
  color: #3157d5;
  font-weight: 600;
}
.export-empty {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-top: 16px;
}
.export-empty p {
  margin: 0;
}
</style>
