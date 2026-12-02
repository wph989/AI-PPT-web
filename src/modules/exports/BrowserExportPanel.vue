<template>
  <Card
    as="section"
    class="browser-export p-5 space-y-4 my-4"
    aria-labelledby="browser-export-title"
  >
    <div>
      <h3 id="browser-export-title" class="text-base font-semibold text-foreground">
        导出保存版本
      </h3>
      <p class="mt-1 text-xs text-muted-foreground leading-relaxed">
        先在编辑器保存历史版本，再选择导出。文件固定于所选版本，后续编辑不影响本次导出。
      </p>
    </div>

    <ol class="flex flex-wrap items-center gap-2 text-xs" aria-label="导出步骤">
      <li
        v-for="(name, index) in stages"
        :key="name"
        :aria-current="index === model.stage ? 'step' : undefined"
        :class="
          cn(
            'rounded-full border px-3 py-1 font-medium transition-colors',
            index === model.stage
              ? 'border-[var(--status-brand-border)] bg-[var(--status-brand-bg)] text-[var(--status-brand-fg)]'
              : index < model.stage
                ? 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]'
                : 'border-border bg-secondary text-muted-foreground'
          )
        "
      >
        {{ index + 1 }}. {{ name }}
      </li>
    </ol>

    <Alert v-if="model.error" tone="error">{{ model.error }}</Alert>
    <p v-if="model.notice" role="status" class="text-xs text-[var(--status-success-fg)]">
      {{ model.notice }}
    </p>
    <p v-if="!model.allowed" role="status" class="text-xs text-muted-foreground">
      当前导出资格已变化，请关闭面板后重新核对。
    </p>

    <template v-else-if="!model.state">
      <div class="grid gap-1.5 max-w-md">
        <label for="export-version" class="text-xs font-medium text-foreground">保存版本</label>
        <Select
          id="export-version"
          v-model="model.selected"
          :options="versionOptions"
          :disabled="model.busy || !model.versions.length"
          placeholder="请选择保存版本"
        />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" :disabled="model.busy" @click="model.reloadVersions">
          刷新版本
        </Button>
        <LoadMoreButton
          v-if="model.hasMoreVersions"
          :disabled="model.busy"
          @click="model.moreVersions"
        >
          加载更多版本
        </LoadMoreButton>
        <Button
          size="sm"
          :disabled="model.busy || !model.selected"
          :title="model.selected ? undefined : '请先选择保存版本'"
          @click="model.start"
        >
          准备 PPTX
        </Button>
      </div>
      <div
        v-if="!model.busy && !model.error && !model.versions.length"
        class="rounded-xl border border-dashed border-border p-4 space-y-2.5"
      >
        <p role="status" class="text-xs text-muted-foreground">
          还没有完整保存版本，请先在编辑器保存历史版本。
        </p>
        <Button
          variant="outline"
          size="sm"
          :disabled="!model.canSaveVersion"
          @click="emit('saveVersion')"
        >
          前往保存历史版本
        </Button>
        <p v-if="!model.canSaveVersion" class="text-xs text-muted-foreground">
          需要文稿编辑与历史版本保存权限，请联系文稿维护者。
        </p>
      </div>
    </template>

    <template v-else>
      <p class="text-xs text-foreground leading-relaxed">
        保存版本 <span class="font-mono">{{ model.state.versionId }}</span><br />{{ model.status }}
      </p>
      <Alert v-if="model.state.terminal" tone="error">
        本次导出无法继续：{{ model.state.terminal.message }}
        结束本次导出后，可以重新选择保存版本。
      </Alert>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          v-if="!model.state.terminal || model.state.blob"
          variant="outline"
          size="sm"
          :disabled="model.busy"
          @click="model.resume(false)"
        >
          {{ model.state.blob ? '下载同一 PPTX' : '核对并准备原 PPTX' }}
        </Button>
        <Button
          v-if="!model.state.terminal"
          size="sm"
          :disabled="!!model.publishReason"
          :title="model.publishReason || undefined"
          @click="model.resume(true)"
        >
          {{ model.run?.state === 'verifying' ? '后台正在发布' : '上传并发布历史' }}
        </Button>
        <Button
          v-if="!model.state.terminal || model.state.accepted"
          variant="outline"
          size="sm"
          :disabled="model.busy"
          @click="model.refresh"
        >
          核对发布状态
        </Button>
        <Button
          v-if="model.canCancel"
          variant="outline"
          size="sm"
          class="text-destructive hover:bg-destructive/10 hover:text-destructive"
          :disabled="model.busy"
          @click="model.cancel"
        >
          取消导出
        </Button>
        <Button
          v-if="model.finished"
          variant="outline"
          size="sm"
          :disabled="model.busy"
          @click="model.reset"
        >
          结束本次导出
        </Button>
      </div>
      <p class="text-xs text-muted-foreground">
        关闭后保留原请求和已生成文件。后台发布成功后才可从导出历史下载；取消或失败后不会采用迟到文件。
      </p>
    </template>

    <p v-if="model.busy" role="status" class="text-xs text-muted-foreground">
      {{ model.state ? '正在处理原导出请求…' : '正在读取保存版本…' }}
    </p>
  </Card>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { Deck } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Select from '@/components/ui/Select.vue'
import { cn } from '@/lib/utils'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { useBrowserExport } from './use-browser-export'

const props = defineProps<{ deck: Deck }>()
const emit = defineEmits<{
  changed: []
  saveVersion: []
}>()
const stages = ['选择保存版本', '准备 PPTX', '发布与下载']
const model = useBrowserExport({ deck: () => props.deck, onChanged: () => emit('changed') })
const versionOptions = computed(() =>
  model.versions.map((version) => ({
    label: version.label,
    value: version.id,
  }))
)
</script>
