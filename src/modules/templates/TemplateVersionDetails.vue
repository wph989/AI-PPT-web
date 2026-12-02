<template>
  <article
    class="version-details mt-6 space-y-4 border-t border-border pt-6"
    aria-labelledby="version-detail-title"
  >
    <header class="flex flex-wrap items-center justify-between gap-4">
      <h3
        id="version-detail-title"
        ref="reportHeading"
        tabindex="-1"
        class="scroll-mt-6 text-lg font-semibold text-foreground focus:outline-none"
      >
        版本解析与验证
      </h3>
      <Button
        variant="outline"
        size="sm"
        :disabled="busy || previewPending || blocked"
        :title="blocked || previewPending ? actionLock : undefined"
        @click="version.reload"
      >
        刷新状态
      </Button>
    </header>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
    <p v-if="!current.parserSnapshot" class="text-sm text-muted-foreground" role="status">
      {{
        awaitingServer
          ? '原件正在解析，完成后会自动显示布局和对象报告。'
          : '原件尚未完成解析，完成后可查看布局和对象报告。'
      }}
    </p>
    <template v-else>
      <p class="text-sm text-muted-foreground">
        已确认
        {{ current.mapping?.layouts.filter((layout) => layout.confirmed).length ?? 0 }} 个布局 ·
        {{ current.blockingIssueCount }} 项待解决问题
      </p>
      <Accordion>
        <AccordionItem value="parser" title="解析信息">
          <p class="text-sm text-muted-foreground">解析器：{{ current.parserSnapshot.parserId }}</p>
        </AccordionItem>
      </Accordion>
      <ul
        v-if="current.generationReadiness.issues.length"
        class="space-y-1.5 rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-4 pl-8 text-sm text-[var(--status-warning-fg)] list-disc"
      >
        <li
          v-for="(issue, index) in current.generationReadiness.issues"
          :key="index"
          class="break-words"
        >
          {{ issue.message }}
        </li>
      </ul>
      <p
        v-else-if="current.generationReadiness.state !== 'ready'"
        class="text-sm text-muted-foreground"
      >
        生成准备尚未完成，请查看验证结果。
      </p>
      <Accordion v-if="current.capabilityReport">
        <AccordionItem value="capability" title="查看对象检查报告">
          <ul class="space-y-2 pl-5 text-sm text-foreground list-disc">
            <li
              v-for="(issue, index) in current.capabilityReport.issues"
              :key="index"
              class="break-words"
            >
              {{ issue.message }}
              <small v-if="issue.sourcePart" class="block text-xs text-muted-foreground">
                来源部件：{{ issue.sourcePart }}
              </small>
            </li>
          </ul>
        </AccordionItem>
      </Accordion>
      <div
        v-if="mapping"
        class="mapping-workspace grid grid-cols-1 items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.9fr)]"
      >
        <TemplateMappingForm
          v-model="mapping"
          v-model:layout-index="layoutIndex"
          v-model:selected-slot="selectedSlot"
          :readonly="!canManage || !editable"
          :lock="operationLock"
          :dirty="mappingDirty"
          :conflict="draftConflict"
          @save="version.saveMapping"
          @discard="version.discardMapping"
        />
        <TemplateMappingPreview
          :key="`${current.id}:${current.revision}`"
          :version-id="current.id"
          :workspace-id="workspaceId"
          :layout-id="mapping.layouts[layoutIndex]?.layoutId"
          :object-id="selectedSlot"
          @denied="emit('denied')"
        />
      </div>
    </template>
    <div>
      <Button
        v-if="current.parserSnapshot && current.status !== 'validating'"
        variant="outline"
        size="sm"
        :disabled="!!actionLock"
        :title="actionLock || undefined"
        @click="showPreview = !showPreview"
      >
        {{ showPreview ? '收起实际预览' : '实际预览与容量核验' }}
      </Button>
    </div>
    <TemplatePreviewPanel
      v-if="showPreview"
      :key="`${current.id}:${current.revision}`"
      :version="current"
      :can-manage="canManage"
      :workspace-id="workspaceId"
      :actions="actions"
      @updated="version.update"
      @pending="previewPending = $event"
      @denied="emit('denied')"
    />
    <div v-if="canManage" class="flex flex-wrap items-center gap-2.5 pt-2">
      <Button
        variant="outline"
        :disabled="!!validateReason"
        :title="validateReason || undefined"
        @click="version.validate"
      >
        验证当前版本
      </Button>
      <Button v-if="pending" variant="secondary" :disabled="busy" @click="version.reconcile">
        核对上次操作
      </Button>
      <Button
        :disabled="!!publishReason"
        :title="publishReason || undefined"
        @click="version.publish"
      >
        发布版本
      </Button>
      <template v-if="canDeleteVersion">
        <template v-if="confirmingDelete">
          <Button variant="destructive" size="sm" :disabled="!!actionLock" @click="confirmRemove">
            确认删除此版本
          </Button>
          <Button variant="outline" size="sm" :disabled="busy" @click="confirmingDelete = false">
            取消
          </Button>
        </template>
        <Button
          v-else
          variant="ghost"
          size="sm"
          class="text-destructive hover:bg-destructive/10 hover:text-destructive"
          :disabled="!!actionLock"
          :title="actionLock || '删除此非当前草稿或失败版本'"
          @click="confirmingDelete = true"
        >
          删除此版本
        </Button>
      </template>
      <span v-else-if="deleteVersionBlock" class="text-xs text-muted-foreground">{{
        deleteVersionBlock
      }}</span>
    </div>
    <p v-if="blocked" class="text-xs text-muted-foreground">
      共享、停用或目录信息里还有未完成的操作，处理完后才能操作此版本。
    </p>
    <p v-if="current.status === 'validating'" class="text-sm text-muted-foreground" role="status">
      {{
        awaitingServer
          ? '验证进行中，完成后会自动显示结果。'
          : '验证进行中，请稍后点击“刷新状态”查看结果。'
      }}
    </p>
    <p v-else-if="validation" class="text-sm text-muted-foreground" role="status">
      {{ validationLabels[validation.status] }}：{{ validation.blockingIssueCount }} 项阻断问题。
    </p>
  </article>
</template>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { TemplateVersion } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import { validationLabels } from './template-labels'
import TemplateMappingForm from './TemplateMappingForm.vue'
import TemplateMappingPreview from './TemplateMappingPreview.vue'
import TemplatePreviewPanel from './TemplatePreviewPanel.vue'
import { useTemplateVersion } from './use-template-version'

/**
 * 一个模板版本的报告与操作区：解析结果、布局确认、实际预览核验、验证和发布。
 * 状态与写入在 use-template-version；这里负责版面，并把“有未完成的操作 / 有未保存的布局”上报给模板页。
 */
const props = defineProps<{
  version: TemplateVersion
  canManage: boolean
  canDeleteVersion?: boolean
  deleteVersionBlock?: string
  workspaceId?: string
  actions: string[]
  /** 模板上的其他操作（共享、停用、目录信息）还没有结束。 */
  blocked?: boolean
}>()
const emit = defineEmits<{
  updated: [TemplateVersion]
  deleted: [string]
  pending: [boolean]
  dirty: [boolean]
  denied: []
}>()
const confirmingDelete = ref(false)
const version = useTemplateVersion(props, {
  updated: (value) => emit('updated', value),
  deleted: (versionId) => emit('deleted', versionId),
  denied: () => emit('denied'),
})
async function confirmRemove() {
  await version.remove()
  confirmingDelete.value = false
}
const {
  current,
  mapping,
  validation,
  busy,
  error,
  notice,
  pending,
  previewPending,
  mappingDirty,
  draftConflict,
  editable,
  awaitingServer,
  operationLock,
  actionLock,
  validateReason,
  publishReason,
} = version

const reportHeading = ref<HTMLElement>(),
  layoutIndex = ref(0),
  selectedSlot = ref<string>(),
  showPreview = ref(false)

// 同步上报：模板页靠这两项决定能否切换版本、返回列表或换范围，不能晚一拍。
watch(version.engaged, (value) => emit('pending', value), { flush: 'sync' })
watch(mappingDirty, (value) => emit('dirty', value), { flush: 'sync' })
onMounted(() => {
  reportHeading.value?.focus({ preventScroll: true })
  reportHeading.value?.scrollIntoView({ block: 'start' })
})
onBeforeUnmount(() => {
  // 模板页的锁不能依赖已卸载的实例来释放。
  emit('pending', false)
  emit('dirty', false)
})
</script>
