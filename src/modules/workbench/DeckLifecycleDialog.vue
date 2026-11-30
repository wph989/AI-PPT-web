<template>
  <DeckDialog
    title-id="deck-lifecycle-title"
    :title="lifecycleLabels[action]"
    :busy="busy"
    :trigger="trigger"
    @close="emit('close')"
  >
    <p class="muted">{{ deck.title }}</p>
    <p>{{ descriptions[action] }}</p>
    <form @submit.prevent="submit">
      <template v-if="action === 'version'">
        <p v-if="!canRestoreVersion" class="design-notice" role="status">
          当前仅可查看历史；恢复需要文稿编辑、保存及任务读取权限。
        </p>
        <p v-if="versionsBusy" role="status">正在读取完整历史版本…</p>
        <p v-if="versionsError" class="error" role="alert">{{ versionsError }}</p>
        <label
          >选择保存版本<select
            v-model="selectedVersion"
            :disabled="busy || !!pending || versionsBusy"
          >
            <option value="">请选择历史版本</option>
            <option v-for="version in versions" :key="version.id" :value="version.id">
              {{ formatDateTime(version.createdAt) }} · {{ versionReasons[version.reason] }} · 修订
              {{ version.contentRevision }}
            </option>
          </select></label
        >
        <p v-if="selected" class="version-note">
          {{ selected.snapshot.brief.topic }} ·
          {{ selected.snapshot.model.pages.length }} 页<br />版本：{{ selected.id }}
        </p>
        <p v-if="!versionsBusy && !versionsError && !versions.length" role="status">
          此文稿还没有保存版本。
        </p>
        <div class="row-actions">
          <ElButton
            native-type="button"
            :disabled="busy || versionsBusy || !!pending"
            @click="reloadVersions"
          >
            刷新历史版本
          </ElButton>
          <LoadMoreButton
            v-if="versionsCursor"
            :disabled="busy || versionsBusy || !!pending"
            @click="moreVersions"
          >
            加载更多版本
          </LoadMoreButton>
        </div>
        <label v-if="!pending" class="confirmation"
          ><input
            v-model="confirmRestore"
            type="checkbox"
            :disabled="busy"
          />已确认编辑已保存，允许取消旧任务并恢复所选版本</label
        >
      </template>
      <label v-if="action === 'purge'"
        >输入当前完整标题以确认永久删除<input
          v-model="confirmTitle"
          required
          :disabled="busy || !!pending"
      /></label>
      <label v-if="action === 'copy'"
        >副本名称<input v-model="title" required maxlength="200" :disabled="busy || !!pending"
      /></label>
      <label v-if="action === 'trash'"
        >运行中任务处置<select v-model="policy" :disabled="busy || !!pending">
          <option value="reject_if_running">有未完成任务时暂不回收</option>
          <option value="cancel_and_wait">取消任务并等待安全终结</option>
        </select></label
      >
      <template v-if="action === 'copy' && current">
        <p v-if="current.currentVersionId" class="version-note">
          保存版本：{{ current.currentVersionId }}
        </p>
        <p v-else-if="!pending" class="design-notice" role="status">
          此文稿还没有保存版本，请先在编辑器中保存。
        </p>
      </template>
      <p v-if="busy" role="status">正在核对文稿…</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="pending" class="design-notice" role="status">{{ pendingNotice }}</p>
      <footer>
        <ElButton
          v-if="!current && !pending"
          native-type="button"
          :disabled="busy || !allowed || unreadable"
          @click="reload"
        >
          重新读取文稿
        </ElButton>
        <ElButton
          v-if="pending"
          native-type="button"
          type="primary"
          :disabled="busy || !allowed || unreadable"
          @click="reconcile"
        >
          {{ pending.accepted ? '核对处理状态' : '核对原请求' }}
        </ElButton>
        <ElButton v-else native-type="submit" type="primary" :disabled="busy || !ready">
          {{ action === 'version' ? '确认恢复所选版本' : '确认' + lifecycleLabels[action] }}
        </ElButton>
      </footer>
    </form>
  </DeckDialog>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'
import type { Deck, DeckVersion } from '@aippt/protocol/types'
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
const {
  allowed,
  canRestoreVersion,
  current,
  confirmTitle,
  title,
  policy,
  selectedVersion,
  confirmRestore,
  selected,
  busy,
  error,
  pending,
  pendingNotice,
  unreadable,
  ready,
  versions,
  versionsBusy,
  versionsError,
  versionsCursor,
  reloadVersions,
  moreVersions,
  reload,
  reconcile,
  submit,
} = useDeckLifecycle(props, {
  changed: (notice) => emit('changed', notice),
  close: () => emit('close'),
})
</script>
<style scoped>
.version-note {
  font-size: 13px;
  color: #52647d;
}
.row-actions {
  margin: 12px 0;
}
.confirmation {
  flex-direction: row;
  align-items: flex-start;
}
.confirmation input {
  width: auto;
  margin-top: 4px;
}
</style>
