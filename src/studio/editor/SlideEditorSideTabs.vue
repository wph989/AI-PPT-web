<template>
  <!-- TAB 2: Brief & Slide Outline -->
  <fieldset
    v-if="tab === 'outline'"
    :disabled="!!restoringId"
    class="workspace-scroll-region min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto p-3.5"
  >
    <p v-if="restoringId" role="status" class="text-xs text-muted-foreground">
      {{ isEn ? 'Restoring the saved plan…' : '正在恢复该版本的创作计划…' }}
    </p>
    <div class="rounded-2xl border border-border bg-secondary/25 p-3.5 space-y-2.5">
      <div class="flex items-center justify-between">
        <h2 class="workspace-section-title">
          {{ isEn ? 'Creation brief' : '创作目标' }}
        </h2>
        <Button
          size="xs"
          variant="outline"
          :disabled="savingBrief || importingCloud"
          @click="$emit('save-brief')"
        >
          {{ savingBrief ? (isEn ? 'Saving…' : '保存中…') : isEn ? 'Save' : '保存目标' }}
        </Button>
      </div>

      <p class="text-[11px] leading-relaxed text-muted-foreground">
        {{
          isEn
            ? 'Optional. New tasks use your saved preferences. To change a presentation in progress, ask in chat.'
            : '可选。保存后，助手会在新任务中参考这些要求。正在生成的 PPT 可以直接在对话里调整。'
        }}
      </p>

      <div class="space-y-2 text-[12px]">
        <div>
          <label :for="`${fieldId}-topic`" class="text-[11px] text-muted-foreground">
            {{ isEn ? 'Core Topic' : '核心主题' }}
          </label>
          <Input
            :id="`${fieldId}-topic`"
            :model-value="briefDraft.topic"
            size="sm"
            class="mt-0.5"
            @update:model-value="$emit('update-brief', { topic: String($event) })"
          />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label :for="`${fieldId}-audience`" class="text-[11px] text-muted-foreground">
              {{ isEn ? 'Audience' : '目标受众' }}
            </label>
            <Input
              :id="`${fieldId}-audience`"
              :model-value="briefDraft.audience"
              size="sm"
              class="mt-0.5"
              @update:model-value="$emit('update-brief', { audience: String($event) })"
            />
          </div>
          <div>
            <label :for="`${fieldId}-page-count`" class="text-[11px] text-muted-foreground">
              {{ isEn ? 'Target Pages' : '目标页数' }}
            </label>
            <Input
              :id="`${fieldId}-page-count`"
              :model-value="briefDraft.pageCount"
              type="number"
              min="1"
              max="60"
              size="sm"
              class="mt-0.5"
              @update:model-value="
                $emit('update-brief', { pageCount: Math.max(1, Number($event) || 1) })
              "
            />
          </div>
        </div>
        <div>
          <label :for="`${fieldId}-goal`" class="text-[11px] text-muted-foreground">
            {{ isEn ? 'Presentation Goal' : '希望听众了解什么' }}
          </label>
          <Input
            :id="`${fieldId}-goal`"
            :model-value="briefDraft.goal"
            size="sm"
            class="mt-0.5"
            @update:model-value="$emit('update-brief', { goal: String($event) })"
          />
        </div>
      </div>
    </div>

    <div class="space-y-2.5">
      <div class="flex items-center justify-between">
        <span class="text-[12.5px] font-semibold text-foreground">
          {{ isEn ? 'Slide plan' : '逐页内容计划' }} ({{ outlinePages.length }})
        </span>
        <div class="flex items-center gap-1.5">
          <Button size="xs" variant="outline" @click="$emit('add-outline-page')">
            <Plus class="size-3" />
            {{ isEn ? 'Add' : '加页' }}
          </Button>
          <Button
            size="xs"
            :disabled="savingOutline || importingCloud"
            @click="$emit('save-outline')"
          >
            {{ savingOutline ? (isEn ? 'Saving…' : '保存中…') : isEn ? 'Save' : '保存大纲' }}
          </Button>
        </div>
      </div>

      <div
        v-if="!outlinePages.length"
        class="rounded-xl border border-dashed border-border py-8 text-center text-[12px] text-muted-foreground"
      >
        {{ isEn ? 'No outline items yet.' : '暂无结构化大纲，可点击右上「加页」规划' }}
      </div>

      <div
        v-for="(pg, idx) in outlinePages"
        :key="pg.clientItemId"
        v-spotlight
        class="rounded-xl border border-border bg-card p-3 space-y-1.5 shadow-2xs"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="font-mono text-[11px] font-bold text-blue-700 dark:text-blue-300">
            P{{ String(idx + 1).padStart(2, '0') }}
          </span>
          <button
            type="button"
            class="cursor-pointer text-[11px] text-muted-foreground hover:text-destructive"
            @click="$emit('remove-outline-page', idx)"
          >
            {{ isEn ? 'Remove' : '移除' }}
          </button>
        </div>
        <Input
          :model-value="pg.title"
          size="sm"
          :placeholder="isEn ? 'Slide title…' : '本页核心标题…'"
          @update:model-value="
            $emit('update-outline-page', { index: idx, patch: { title: String($event) } })
          "
        />
        <Input
          :model-value="pg.purpose"
          size="sm"
          :placeholder="isEn ? 'Key takeaway / purpose…' : '本页叙事目的与关键论点…'"
          @update:model-value="
            $emit('update-outline-page', { index: idx, patch: { purpose: String($event) } })
          "
        />
      </div>
    </div>
  </fieldset>

  <!-- TAB 3: Grounded Citations & Quality Check -->
  <div v-else-if="tab === 'review'" class="flex-1 space-y-4 overflow-y-auto p-3.5">
    <div class="rounded-2xl border border-border bg-secondary/25 p-3.5 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div>
          <div class="text-[12.5px] font-semibold text-foreground">
            {{ isEn ? 'Slide Quality Check' : '全稿叙事与证据质检' }}
          </div>
          <div class="text-[11px] text-muted-foreground">
            {{
              latestCheck
                ? `${latestCheck.status} · ${latestCheck.findingCount} 项提示`
                : isEn
                  ? 'Checks narrative, terminology & citations'
                  : '核查叙事连贯性、术语口径与数据出处'
            }}
          </div>
        </div>
        <Button
          size="xs"
          :disabled="runningCheck || importingCloud"
          @click="$emit('run-quality-check')"
        >
          <ShieldCheck class="size-3.5" />
          {{ runningCheck ? (isEn ? 'Running…' : '检查中…') : isEn ? 'Check' : '发起质检' }}
        </Button>
      </div>

      <div v-if="findings.length" class="space-y-2 pt-1">
        <div
          v-for="f in findings"
          :key="f.id"
          class="rounded-xl border border-border bg-card p-2.5 text-[12px] space-y-1"
        >
          <div class="flex items-center justify-between">
            <CapabilityBadge
              :tone="
                f.severity === 'blocking' ? 'rose' : f.severity === 'warning' ? 'amber' : 'sky'
              "
            >
              {{ f.severity }}
            </CapabilityBadge>
            <span class="text-[11px] text-muted-foreground">{{ f.claimKind }}</span>
          </div>
          <div class="font-medium text-foreground">{{ f.message }}</div>
          <div v-if="f.suggestion" class="text-[11.5px] text-muted-foreground">
            {{ f.suggestion }}
          </div>
        </div>
      </div>
    </div>

    <div class="space-y-2">
      <div class="flex items-center justify-between">
        <span class="text-[12.5px] font-semibold text-foreground">
          {{ isEn ? 'Source Citations' : '知识库溯源引用' }} ({{ citations.length }})
        </span>
        <button
          type="button"
          class="cursor-pointer text-[11.5px] text-blue-700 hover:underline dark:text-blue-300"
          @click="$emit('refresh-review')"
        >
          {{ isEn ? 'Refresh' : '刷新' }}
        </button>
      </div>

      <div
        v-if="!citations.length"
        class="rounded-xl border border-dashed border-border py-8 text-center text-[12px] text-muted-foreground"
      >
        {{ isEn ? 'No grounded citations recorded yet.' : '当前文稿暂无知识库引用条目' }}
      </div>

      <div
        v-for="cit in citations"
        :key="cit.id"
        v-spotlight
        class="rounded-xl border border-border bg-card p-3 space-y-1.5 text-[12px]"
      >
        <div class="flex items-center justify-between gap-2">
          <CapabilityBadge :tone="cit.status === 'valid' ? 'emerald' : 'amber'" dot>
            {{ cit.status === 'valid' ? (isEn ? 'Verified' : '有效溯源') : cit.status }}
          </CapabilityBadge>
          <span class="truncate font-mono text-[11px] text-muted-foreground">
            {{ cit.location }}
          </span>
        </div>
        <div class="font-medium text-foreground">{{ cit.claim }}</div>
        <p
          v-if="cit.excerpt"
          class="line-clamp-2 rounded-lg bg-secondary/50 px-2.5 py-1.5 text-[11.5px] text-muted-foreground"
        >
          {{ cit.excerpt }}
        </p>
      </div>
    </div>
  </div>

  <!-- TAB 4: Version Snapshots & Restore -->
  <div v-else class="flex-1 space-y-3 overflow-y-auto p-3.5">
    <div class="flex items-center justify-between">
      <span class="text-[12.5px] font-semibold text-foreground">
        {{ isEn ? 'Saved Snapshots' : '历史保存版本' }} ({{ versions.length }})
      </span>
      <Button
        size="xs"
        variant="outline"
        :disabled="savingVersion || importingCloud"
        @click="$emit('save-version')"
      >
        <Plus class="size-3" />
        {{ isEn ? 'Snapshot' : '新建快照' }}
      </Button>
    </div>

    <div
      v-if="!versions.length"
      class="rounded-xl border border-dashed border-border py-10 text-center text-[12px] text-muted-foreground"
    >
      {{
        isEn
          ? 'No snapshots saved yet. Click Snapshot above to freeze current slides.'
          : '暂无已保存快照，点击右上角「新建快照」冻结当前版本。'
      }}
    </div>

    <div
      v-for="ver in versions"
      :key="ver.id"
      v-spotlight
      class="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 shadow-2xs"
    >
      <div class="min-w-0 space-y-0.5">
        <div class="flex items-center gap-1.5">
          <span class="font-mono text-[12px] font-semibold text-foreground">
            v{{ ver.contentRevision }}
          </span>
          <CapabilityBadge tone="teal">
            {{ ver.snapshot.model.slideOrder.length }}
            {{ isEn ? (ver.snapshot.model.slideOrder.length === 1 ? 'slide' : 'slides') : '页' }}
          </CapabilityBadge>
          <CapabilityBadge tone="zinc">{{ ver.reason }}</CapabilityBadge>
        </div>
        <div class="tabular-nums text-[11px] text-muted-foreground">
          {{ formatDateTime(ver.createdAt) }}
        </div>
      </div>

      <Button
        size="xs"
        variant="outline"
        :disabled="
          !!restoringId ||
          savingBrief ||
          savingOutline ||
          savingVersion ||
          runningCheck ||
          importingCloud
        "
        @click="$emit('restore-version', ver)"
      >
        {{
          restoringId === ver.id
            ? isEn
              ? 'Restoring…'
              : '恢复中…'
            : savingBrief || savingOutline
              ? isEn
                ? 'Saving plan…'
                : '计划保存中…'
              : isEn
                ? 'Restore'
                : '恢复此版'
        }}
      </Button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useId } from 'vue'
import { Plus, ShieldCheck } from '@lucide/vue'
import type {
  Brief,
  Citation,
  DeckVersion,
  Finding,
  OutlinePage,
  QualityCheck,
} from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import { formatDateTime } from '@/modules/shared/format'
import CapabilityBadge from '../components/CapabilityBadge.vue'
import { vSpotlight } from '../directives/v-spotlight'

const fieldId = useId()

defineProps<{
  tab: 'outline' | 'review' | 'versions'
  isEn: boolean
  importingCloud: boolean
  savingBrief: boolean
  briefDraft: Brief
  outlinePages: OutlinePage[]
  savingOutline: boolean
  latestCheck: QualityCheck | null
  runningCheck: boolean
  findings: Finding[]
  citations: Citation[]
  versions: DeckVersion[]
  savingVersion: boolean
  restoringId: string | null
}>()

defineEmits<{
  'save-brief': []
  'update-brief': [patch: Partial<Brief>]
  'add-outline-page': []
  'remove-outline-page': [index: number]
  'update-outline-page': [
    payload: { index: number; patch: Partial<Pick<OutlinePage, 'title' | 'purpose'>> },
  ]
  'save-outline': []
  'run-quality-check': []
  'refresh-review': []
  'save-version': []
  'restore-version': [version: DeckVersion]
}>()
</script>
