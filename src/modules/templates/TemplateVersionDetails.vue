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
        {{ translate('templates.detail.versionDetails') }}
      </h3>
      <Button
        variant="outline"
        size="sm"
        :disabled="busy || blocked"
        :title="blocked ? actionLock : undefined"
        @click="version.reload"
      >
        {{ translate('templates.detail.refreshState') }}
      </Button>
    </header>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
    <p v-if="!current.parserSnapshot" class="text-sm text-muted-foreground" role="status">
      {{
        awaitingServer
          ? translate('templates.detail.parsingLive')
          : translate('templates.detail.parsingPending')
      }}
    </p>
    <template v-else>
      <p class="text-sm text-muted-foreground">
        {{
          translate('templates.detail.layoutSummary', {
            layouts: current.mapping?.layouts.length ?? 0,
            issues: current.blockingIssueCount,
          })
        }}
      </p>
      <Accordion>
        <AccordionItem value="parser" :title="translate('templates.detail.parserInfo')">
          <p class="text-sm text-muted-foreground">
            {{ translate('templates.detail.parser') }}{{ current.parserSnapshot.parserId }}
          </p>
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
        {{ translate('templates.detail.awaitingParsing') }}
      </p>
      <Accordion v-if="current.capabilityReport">
        <AccordionItem value="capability" :title="translate('templates.detail.objectReport')">
          <ul class="space-y-2 pl-5 text-sm text-foreground list-disc">
            <li
              v-for="(issue, index) in current.capabilityReport.issues"
              :key="index"
              class="break-words"
            >
              {{ issue.message }}
              <small v-if="issue.sourcePart" class="block text-xs text-muted-foreground">
                {{ translate('templates.detail.sourcePart') }}{{ issue.sourcePart }}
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
    <div
      v-if="canManage && (pending || canDeleteVersion || deleteVersionBlock)"
      class="flex flex-wrap items-center gap-2.5 pt-2"
    >
      <Button v-if="pending" variant="secondary" :disabled="busy" @click="version.reconcile">
        {{ translate('templates.detail.verifyPrevious') }}
      </Button>
      <template v-if="canDeleteVersion">
        <template v-if="confirmingDelete">
          <Button variant="destructive" size="sm" :disabled="!!actionLock" @click="confirmRemove">
            {{ translate('templates.detail.confirmDeleteVersion') }}
          </Button>
          <Button variant="outline" size="sm" :disabled="busy" @click="confirmingDelete = false">
            {{ translate('templates.detail.cancel') }}
          </Button>
        </template>
        <Button
          v-else
          variant="ghost"
          size="sm"
          class="text-destructive hover:bg-destructive/10 hover:text-destructive"
          :disabled="!!actionLock"
          :title="actionLock || translate('templates.detail.deleteVersionHint')"
          @click="confirmingDelete = true"
        >
          {{ translate('templates.detail.deleteVersion') }}
        </Button>
      </template>
      <span v-else-if="deleteVersionBlock" class="text-xs text-muted-foreground">{{
        deleteVersionBlock
      }}</span>
    </div>
    <p v-if="blocked" class="text-xs text-muted-foreground">
      {{ translate('templates.detail.versionBlocked') }}
    </p>
    <p v-if="current.status === 'validating'" class="text-sm text-muted-foreground" role="status">
      {{
        awaitingServer
          ? translate('templates.detail.validationLive')
          : translate('templates.detail.validationPending')
      }}
    </p>
    <p v-else-if="validation" class="text-sm text-muted-foreground" role="status">
      {{
        translate('templates.detail.validationSummary', {
          status: validationLabels[validation.status],
          count: validation.blockingIssueCount,
        })
      }}
    </p>
  </article>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { TemplateVersion } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import { validationLabels } from './template-labels'
import TemplateMappingForm from './TemplateMappingForm.vue'
import TemplateMappingPreview from './TemplateMappingPreview.vue'
import { useTemplateVersion } from './use-template-version'

/**
 * 一个模板版本的解析报告与布局槽位管理区。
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
  mappingDirty,
  draftConflict,
  editable,
  awaitingServer,
  operationLock,
  actionLock,
} = version

const reportHeading = ref<HTMLElement>(),
  layoutIndex = ref(0),
  selectedSlot = ref<string>()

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
