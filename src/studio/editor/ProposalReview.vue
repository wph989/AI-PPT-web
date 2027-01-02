<template>
  <Dialog
    size="xl"
    :title="
      applied
        ? isEn
          ? 'Current presentation'
          : '当前文稿预览'
        : isEn
          ? 'Preview changes'
          : '预览修改'
    "
    :trigger="trigger"
    show-close
    :aria-busy="!review && !error"
    @dismiss="emit('dismiss')"
  >
    <div v-if="error" class="flex flex-col items-center gap-4 py-12">
      <p role="alert">{{ error }}</p>
      <Button variant="outline" @click="load">{{ isEn ? 'Retry' : '重新读取' }}</Button>
    </div>
    <template v-else-if="review && current && visibleModel">
      <div class="mb-3 flex items-center justify-between gap-4">
        <p class="min-w-0 line-clamp-2 text-sm" :title="proposal.summary">
          {{ applied ? (isEn ? 'Latest saved version' : '最新保存的文稿') : proposal.summary }}
        </p>
        <div
          v-if="!applied && current.original && !current.removed"
          class="flex shrink-0 gap-1 rounded-lg bg-secondary p-1"
        >
          <Button
            v-for="original in [true, false]"
            :key="String(original)"
            size="sm"
            :variant="original === before ? 'outline' : 'ghost'"
            :aria-pressed="original === before"
            @click="before = original"
          >
            {{ original ? (isEn ? 'Before' : '修改前') : isEn ? 'After' : '修改后' }}
          </Button>
        </div>
      </div>
      <div
        class="grid h-[min(54vh,540px)] shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-secondary/60"
      >
        <ReadonlySlide
          :key="pageKey"
          :model="visibleModel"
          :slide-id="current.id"
          :workspace-id="workspaceId"
          :label="current.label"
          @ready="ready = true"
        />
      </div>
      <details v-if="notes" class="mt-2 text-sm" :key="pageKey">
        <summary class="cursor-pointer text-muted-foreground">
          {{ isEn ? 'Speaker notes' : '演讲者备注' }}
        </summary>
        <p class="mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-words">{{ notes }}</p>
      </details>
      <div class="mt-4 flex flex-wrap items-center gap-3">
        <div class="flex items-center gap-2">
          <Button
            v-if="review.pages.length > 1"
            variant="outline"
            size="icon-sm"
            :disabled="index === 0"
            :aria-label="isEn ? 'Previous slide' : '上一页'"
            @click="index--"
            ><ChevronLeft class="size-4"
          /></Button>
          <select
            v-if="review.pages.length > 1"
            v-model.number="index"
            :aria-label="isEn ? 'Select slide' : '选择页面'"
            class="rounded-lg border border-border bg-card px-2 py-1.5 text-sm"
          >
            <option v-for="(page, i) in review.pages" :key="page.id" :value="i">
              {{ page.label }}
            </option>
          </select>
          <span v-else class="text-sm font-medium">{{ current.label }}</span>
          <Button
            v-if="review.pages.length > 1"
            variant="outline"
            size="icon-sm"
            :disabled="index === review.pages.length - 1"
            :aria-label="isEn ? 'Next slide' : '下一页'"
            @click="index++"
            ><ChevronRight class="size-4"
          /></Button>
        </div>
        <p class="text-sm text-muted-foreground" role="status">
          {{ applied ? (isEn ? 'Total' : '共') : isEn ? 'After applying' : '应用后共' }}
          {{ review.total }} {{ isEn ? 'slides' : '页' }}
        </p>
        <div class="ml-auto flex gap-2">
          <Button variant="outline" @click="emit('dismiss')">{{
            isEn ? 'Close' : '关闭预览'
          }}</Button>
          <Button
            v-if="review.proof"
            :disabled="disabled || !ready || before"
            @click="emit('apply', review.proof)"
          >
            {{ isEn ? 'Apply all changes' : '应用全部修改' }} ({{ review.pages.length
            }}{{ isEn ? '' : ' 页' }})
          </Button>
        </div>
      </div>
    </template>
    <p v-else class="py-16 text-center text-sm" role="status">
      {{ isEn ? 'Preparing preview…' : '正在准备预览…' }}
    </p>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { ChevronLeft, ChevronRight } from '@lucide/vue'
import type { Proposal } from '@aippt/protocol/types'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import ReadonlySlide from '@/modules/authoring/ReadonlySlide.vue'
import { readWorkspaceSnapshot } from '@/modules/authoring/use-workspace-sync'
import { readProposal, type ReviewedProposal } from '@/modules/authoring/use-proposal-application'
import { proposalSlides } from './proposal-slides'

const props = defineProps<{
  proposal: Proposal
  trigger: HTMLElement
  isEn: boolean
  disabled: boolean
  workspaceId?: string
}>()
const emit = defineEmits<{ dismiss: []; apply: [proof: ReviewedProposal] }>()
const applied = computed(() => props.proposal.status === 'applied')
const review = shallowRef<ReturnType<typeof proposalSlides> & { proof?: ReviewedProposal }>()
const index = ref(0)
const before = ref(false)
const ready = ref(false)
const error = ref('')
const current = computed(() => review.value?.pages[index.value])
const visibleModel = computed(() =>
  before.value || current.value?.removed ? review.value?.source : review.value?.candidate
)
const notes = computed(
  () => visibleModel.value?.pages.find((p) => p.slideId === current.value?.id)?.notes
)
const pageKey = computed(() => index.value + ':' + before.value)
watch(index, () => {
  before.value = false
})
watch(pageKey, () => {
  ready.value = false
})

async function load() {
  error.value = ''
  try {
    // 只读云端快照和服务端试算结果。预览期间不保存画布，不执行补丁。
    const { proposal, workspaceId } = props
    const [result, snapshot] = await Promise.all([
      applied.value ? null : readProposal(proposal, workspaceId),
      readWorkspaceSnapshot(proposal.deckId, workspaceId ?? null),
    ])
    const source = snapshot.documentModel
    if (
      source.deckId !== proposal.deckId ||
      !source.pages.length ||
      (result && !result.data.preview)
    )
      throw new Error(props.isEn ? 'Preview unavailable.' : '暂时无法获取预览。')
    // 已应用的补丁不可重复试算，历史消息只展示最新保存的页面。
    if (!result) {
      review.value = {
        source,
        candidate: source,
        total: source.slideOrder.length,
        pages: source.slideOrder.map((id, i) => ({
          id,
          original: i + 1,
          removed: false,
          label: props.isEn ? 'Slide ' + (i + 1) : '第 ' + (i + 1) + ' 页',
        })),
      }
      return
    }
    const preview = result.data.preview!
    review.value = {
      ...proposalSlides(source, preview, props.isEn),
      proof: { etag: result.etag, candidateSha256: preview.candidateSha256 },
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : props.isEn ? 'Preview failed.' : '预览加载失败。'
  }
}
onMounted(load)
</script>
