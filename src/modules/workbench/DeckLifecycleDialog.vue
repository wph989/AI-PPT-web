<template>
  <DeckDialog
    title-id="deck-lifecycle-title"
    :title="lifecycleLabels[action]"
    :busy="busy"
    :trigger="trigger"
    @close="emit('close')"
  >
    <p class="text-sm text-muted-foreground leading-relaxed">{{ descriptions[action] }}</p>
    <form class="space-y-4" @submit.prevent="submit">
      <template v-if="action === 'version'">
        <Alert v-if="!canRestoreVersion" tone="info" live-role="status">
          当前仅可查看历史；恢复需要文稿编辑、保存及任务读取权限。
        </Alert>
        <p v-if="versionsBusy" role="status" class="text-sm text-muted-foreground">
          正在读取完整历史版本…
        </p>
        <Alert v-if="versionsError" tone="error">{{ versionsError }}</Alert>
        <div class="grid gap-1.5">
          <label for="lifecycle-version-select" class="text-sm font-medium text-foreground">
            选择保存版本
          </label>
          <Select
            id="lifecycle-version-select"
            v-model="selectedVersion"
            :options="versionOptions"
            :disabled="busy || !!pending || versionsBusy"
            placeholder="请选择历史版本"
          />
        </div>
        <div v-if="selected" class="text-xs text-muted-foreground tabular-nums">
          {{ selected.snapshot.brief.topic }} · 共 {{ selected.snapshot.model.pages.length }} 页
        </div>
        <p
          v-if="!versionsBusy && !versionsError && !versions.length"
          role="status"
          class="text-sm text-muted-foreground"
        >
          此文稿还没有保存版本。
        </p>
        <div class="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            :disabled="busy || versionsBusy || !!pending"
            @click="reloadVersions"
          >
            刷新历史版本
          </Button>
          <LoadMoreButton
            v-if="versionsCursor"
            :disabled="busy || versionsBusy || !!pending"
            @click="moreVersions"
          >
            加载更多版本
          </LoadMoreButton>
        </div>
        <Checkbox v-if="!pending" v-model="confirmRestore" :disabled="busy">
          已确认编辑已保存，允许取消旧任务并恢复所选版本
        </Checkbox>
      </template>

      <div v-if="action === 'purge'" class="grid gap-1.5">
        <label for="lifecycle-purge-confirm" class="text-sm font-medium text-foreground">
          输入当前完整标题以确认永久删除
        </label>
        <Input id="lifecycle-purge-confirm" v-model="confirmTitle" :disabled="busy || !!pending" />
      </div>

      <div v-if="action === 'copy'" class="grid gap-1.5">
        <label for="lifecycle-copy-title" class="text-sm font-medium text-foreground"
          >副本名称</label
        >
        <Input
          id="lifecycle-copy-title"
          v-model="title"
          :maxlength="200"
          :disabled="busy || !!pending"
        />
      </div>

      <div v-if="action === 'trash'" class="grid gap-1.5">
        <label for="lifecycle-trash-policy" class="text-sm font-medium text-foreground">
          运行中任务处置
        </label>
        <Select
          id="lifecycle-trash-policy"
          v-model="policy"
          :options="policyOptions"
          :disabled="busy || !!pending"
        />
      </div>

      <template v-if="action === 'copy' && current">
        <Alert v-if="!current.currentVersionId && !pending" tone="info" live-role="status">
          此文稿还没有保存版本，请先在工作室中保存一次。
        </Alert>
      </template>

      <p v-if="busy" role="status" class="text-sm text-muted-foreground">正在核对文稿…</p>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <Alert v-if="pending" tone="info" live-role="status">{{ pendingNotice }}</Alert>

      <footer class="flex items-center justify-end gap-2.5 pt-2">
        <Button
          v-if="!current && !pending"
          variant="outline"
          :disabled="busy || !allowed || unreadable"
          @click="reload"
        >
          重新读取文稿
        </Button>
        <Button
          v-if="pending"
          :loading="busy"
          :disabled="busy || !allowed || unreadable"
          @click="reconcile"
        >
          {{ pending.accepted ? '核对处理状态' : '核对原请求' }}
        </Button>
        <Button
          v-else
          type="submit"
          :variant="action === 'purge' || action === 'trash' ? 'destructive' : 'default'"
          :loading="busy"
          :disabled="busy || !ready"
        >
          {{ action === 'version' ? '确认恢复所选版本' : '确认' + lifecycleLabels[action] }}
        </Button>
      </footer>
    </form>
  </DeckDialog>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { Deck, DeckVersion } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import { formatDateTime } from '../shared/format'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import DeckDialog from './DeckDialog.vue'
import { lifecycleLabels, type LifecycleAction } from './deck-lifecycle'
import { useDeckLifecycle } from './use-deck-lifecycle'

const props = defineProps<{
  deck: Deck
  action: LifecycleAction
  trigger: HTMLElement | null
}>()

const emit = defineEmits<{ close: []; changed: [notice: string] }>()

const descriptions: Record<LifecycleAction, string> = {
  copy: '复制已保存的完整版本，当前未保存的编辑不会进入副本。',
  trash: '正文、历史版本和正式导出将保留在回收站；恢复不会重启旧任务。',
  restore: '恢复文稿和历史版本的可见性，不恢复旧任务。',
  version:
    '恢复前会完整保存当前内容，取消本稿任务并等待安全终结；历史内容恢复为新版本，旧任务不会重启。请先确认其他窗口的编辑已保存。',
  purge: '永久删除正文、完整历史版本和导出历史，无法恢复。共享资产仍按引用和保留期限清理。',
}

const versionReasons: Record<DeckVersion['reason'], string> = {
  auto: '自动保存',
  manual: '手动保存',
  ai_applied: 'AI采用',
  generation_stage: '生成阶段',
  restore: '历史恢复',
  export_before: '导出前保存',
}

const policyOptions = [
  { label: '有未完成任务时暂不回收', value: 'reject_if_running' as const },
  { label: '取消任务并等待安全终结', value: 'cancel_and_wait' as const },
]

const {
  allowed,
  canRestoreVersion,
  current,
  busy,
  error,
  title,
  policy,
  selectedVersion,
  confirmTitle,
  confirmRestore,
  versions,
  versionsBusy,
  versionsError,
  versionsCursor,
  unreadable,
  pending,
  selected,
  ready,
  pendingNotice,
  reload,
  reloadVersions,
  moreVersions,
  reconcile,
  submit,
} = useDeckLifecycle(props, {
  changed: (notice) => emit('changed', notice),
  close: () => emit('close'),
})

const versionOptions = computed(() => [
  { label: '请选择历史版本', value: '' },
  ...versions.value.map((version) => ({
    label: `${formatDateTime(version.createdAt)} · ${versionReasons[version.reason]} · 修订 ${version.contentRevision}`,
    value: version.id,
  })),
])
</script>
