<template>
  <Card
    as="aside"
    class="resource-editor scroll-mt-6 p-6 space-y-5"
    role="region"
    aria-labelledby="template-version-title"
  >
    <header class="flex flex-wrap items-center justify-between gap-4">
      <h1
        id="template-version-title"
        ref="heading"
        tabindex="-1"
        class="text-xl font-semibold tracking-tight text-foreground focus:outline-none"
      >
        {{ template.name }} · {{ translate('templates.detail.version') }}
      </h1>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          :disabled="!!lock"
          :title="lock || undefined"
          @click="emit('preview', $event.currentTarget as HTMLElement)"
        >
          {{ translate('templates.detail.onlinePreview') }}
        </Button>
        <Button
          variant="outline"
          size="sm"
          :disabled="!!lock"
          :title="lock || undefined"
          @click="emit('close')"
        >
          {{ translate('templates.detail.backToList') }}
        </Button>
      </div>
    </header>
    <Accordion v-model="managementPanel">
      <AccordionItem value="management" :title="translate('templates.detail.sharingManagement')">
        <TemplateLifecyclePanel
          :template="template"
          :can-manage="canManage"
          :workspace-id="workspaceId"
          :blocked="versionPending || detailDirty || metadataPending"
          @pending="lifecyclePending = $event"
          @updated="emit('updated', $event)"
          @deleted="emit('deleted')"
          @changed="reload"
          @denied="emit('denied')"
        />
        <TemplateCatalogMetadataPanel
          :template="template"
          :workspace-id="workspaceId"
          :can-manage="canManage"
          :blocked="versionPending || lifecyclePending || detailDirty"
          @pending="metadataPending = $event"
          @updated="emit('updated', $event)"
          @denied="emit('denied')"
        />
      </AccordionItem>
    </Accordion>
    <!-- 已读到的版本在重读、追加和读取失败时都留在原处；只有还没有任何版本时才整块显示读取状态。 -->
    <div class="flex flex-wrap items-center justify-end gap-4">
      <p v-if="busy && !versions.length" class="mr-auto text-sm text-foreground" role="status">
        {{ translate('templates.detail.loadingTemplateVersions') }}
      </p>
      <p v-else-if="busy" class="mr-auto text-sm text-muted-foreground" role="status">
        {{ translate('templates.detail.loadingVersions') }}
      </p>
      <p
        v-else-if="!versions.length && !error"
        class="mr-auto text-sm text-foreground"
        role="status"
      >
        {{ translate('templates.detail.noVersions') }}
      </p>
      <Button variant="outline" size="sm" :disabled="busy" @click="reload">{{
        translate('templates.detail.refreshVersions')
      }}</Button>
    </div>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <div class="min-w-0 space-y-4">
      <div class="min-w-0 space-y-4">
        <Table v-if="versions.length">
          <TableHeader>
            <TableRow>
              <TableHead class="min-w-[200px]">{{
                translate('templates.detail.version')
              }}</TableHead>
              <TableHead class="min-w-[140px]">{{
                translate('templates.detail.status')
              }}</TableHead>
              <TableHead class="min-w-[140px]">{{
                translate('templates.detail.generationReadiness')
              }}</TableHead>
              <TableHead class="min-w-[240px]">{{
                translate('templates.detail.actions')
              }}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow
              v-for="version in versions"
              :key="version.id"
              :data-selected="version.id === detail?.id || undefined"
            >
              <TableCell>
                <div class="template-version-number space-y-1.5" :data-version-id="version.id">
                  <strong class="block text-sm font-semibold text-foreground tabular-nums">
                    {{ translate('templates.detail.version') }} {{ version.id.slice(-8) }}
                  </strong>
                  <Accordion class="border-0 bg-transparent">
                    <AccordionItem
                      value="id"
                      :title="translate('templates.detail.versionNumber')"
                      class="border-0"
                    >
                      <span class="break-all font-mono text-xs text-muted-foreground">{{
                        version.id
                      }}</span>
                    </AccordionItem>
                  </Accordion>
                </div>
              </TableCell>
              <TableCell class="whitespace-nowrap">
                <Badge :tone="versionStatusTones[version.status]">
                  {{ versionStatusLabels[version.status] }}
                </Badge>
              </TableCell>
              <TableCell class="whitespace-nowrap">
                <Badge :tone="readinessTones[version.generationReadiness.state]">
                  {{ readinessLabels[version.generationReadiness.state] }}
                </Badge>
              </TableCell>
              <TableCell class="whitespace-nowrap">
                <div class="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    :disabled="!!lock"
                    :title="lock || undefined"
                    :aria-pressed="detail?.id === version.id"
                    @click="detail = version"
                  >
                    {{ translate('templates.detail.viewReport') }}
                  </Button>
                  <Button
                    size="sm"
                    :disabled="!!lock || !canStart(version)"
                    :title="startTitle(version)"
                    @click="emit('start', version.id, $event.currentTarget as HTMLElement)"
                  >
                    {{
                      selectionMode === 'initial'
                        ? translate('templates.detail.chooseInitialVersion')
                        : selectionMode === 'change'
                          ? translate('templates.detail.selectVersion')
                          : translate('templates.detail.createWithVersion')
                    }}
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <LoadMoreButton v-if="hasMore" :disabled="busy" @click="more">{{
          translate('templates.detail.moreVersions')
        }}</LoadMoreButton>
      </div>
      <TemplateVersionDetails
        v-if="detail"
        :key="detail.id"
        :version="detail"
        :can-manage="canManage"
        :can-delete-version="
          versions.length > 1 &&
          detail.id !== template.publishedVersionId &&
          !['parsing', 'validating'].includes(detail.status)
        "
        :delete-version-block="
          detail.id === template.publishedVersionId
            ? translate('templates.detail.currentVersionDelete')
            : ['parsing', 'validating'].includes(detail.status)
              ? translate('templates.detail.parsingVersionDelete')
              : versions.length <= 1
                ? translate('templates.detail.lastVersionDelete')
                : ''
        "
        :workspace-id="workspaceId"
        :actions="actions"
        :blocked="lifecyclePending || metadataPending"
        @updated="updateVersion"
        @deleted="removeVersion"
        @pending="versionPending = $event"
        @dirty="detailDirty = $event"
        @denied="emit('denied')"
      />
    </div>
  </Card>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Template } from '@aippt/protocol/types'
import Accordion from '@/components/ui/Accordion.vue'
import AccordionItem from '@/components/ui/AccordionItem.vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import {
  readinessLabels,
  readinessTones,
  versionStatusLabels,
  versionStatusTones,
} from './template-labels'
import TemplateCatalogMetadataPanel from './TemplateCatalogMetadataPanel.vue'
import TemplateLifecyclePanel from './TemplateLifecyclePanel.vue'
import TemplateVersionDetails from './TemplateVersionDetails.vue'
import { useTemplateVersions } from './use-template-versions'

/**
 * 一个模板的版本区：共享与管理、版本列表、所选版本的报告与布局确认。
 * 它替换模板列表显示在主区；有未保存或未结束的内容时把原因上报给模板页，由模板页锁住离开和换范围。
 */
const props = defineProps<{
  template: Template
  workspaceId?: string
  actions: string[]
  canRead: boolean
  canManage: boolean
  selectionMode?: 'create' | 'change' | 'initial'
}>()
const emit = defineEmits<{
  /** 模板本身有变化：共享范围、状态、目录信息，或随版本发布变为可选。 */
  updated: [Template]
  deleted: []
  /** 版本区被占用的原因；空串表示可以离开。 */
  locked: [string]
  denied: []
  preview: [trigger: HTMLElement]
  close: []
  start: [versionId: string, trigger: HTMLElement]
}>()
const {
  versions,
  busy,
  error,
  hasMore,
  reload,
  more,
  detail,
  versionPending,
  detailDirty,
  lifecyclePending,
  metadataPending,
  lock,
  updateVersion,
  removeVersion,
  canStart,
  startTitle,
} = useTemplateVersions(props, {
  updated: (template) => emit('updated', template),
  denied: () => emit('denied'),
})

const heading = ref<HTMLElement>(),
  managementPanel = ref<string[]>([])
watch(
  () => lifecyclePending.value || metadataPending.value,
  (pending) => {
    // 待核对的共享、停用或目录保存必须看得到核对入口；结束后保留用户的展开状态。
    if (pending && !managementPanel.value.includes('management')) {
      managementPanel.value = ['management']
    }
  }
)
// 同步上报：模板页靠它决定能否返回列表、换范围或关闭外层窗口，不能晚一拍。
watch(lock, (value) => emit('locked', value), { flush: 'sync' })
onMounted(() => {
  // 版本区替换了列表：焦点跟到新的工作上下文，返回时由模板页交还原入口。
  heading.value?.focus({ preventScroll: true })
  heading.value?.scrollIntoView({ block: 'start' })
})
onBeforeUnmount(() => emit('locked', ''))
</script>
