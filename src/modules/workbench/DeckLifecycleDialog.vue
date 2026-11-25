<template>
  <dialog
    ref="dialog"
    class="deck-dialog resource-dialog"
    aria-labelledby="deck-lifecycle-title"
    @cancel.prevent="close"
  >
    <header>
      <h2 id="deck-lifecycle-title" ref="heading" tabindex="-1">{{ label }}</h2>
      <ElButton :disabled="busy" @click="close" native-type="button">关闭</ElButton>
    </header>
    <p class="muted">{{ deck.title }}</p>
    <p v-if="action === 'copy'">复制已保存的完整版本，当前未保存的编辑不会进入副本。</p>
    <p v-else-if="action === 'trash'">
      正文、历史版本和正式导出将保留在回收站；恢复不会重启旧任务。
    </p>
    <p v-else-if="action === 'restore'">恢复文稿和历史版本的可见性，不恢复旧任务。</p>
    <p v-else-if="action === 'purge'">
      永久删除正文、完整历史版本和导出历史，无法恢复。共享资产仍按引用和保留期限清理。
    </p>
    <p v-else>
      恢复前会完整保存当前内容，取消本稿任务并等待安全终结；历史内容恢复为新版本，旧任务不会重启。请先确认其他窗口的编辑已保存。
    </p>
    <form @submit.prevent="submit">
      <template v-if="action === 'version'">
        <p v-if="!canRestoreVersion" class="design-notice" role="status">
          当前仅可查看历史；恢复需要文稿编辑、保存及任务读取权限。
        </p>
        <p v-if="versionsLoading" role="status">正在读取完整历史版本…</p>
        <p v-if="versionsError" class="error" role="alert">{{ versionsError }}</p>
        <label
          >选择保存版本<select
            v-model="selectedVersion"
            :disabled="busy || !!pending || versionsLoading"
          >
            <option value="">请选择历史版本</option>
            <option v-for="version in versions" :key="version.id" :value="version.id">
              {{ new Date(version.createdAt).toLocaleString('zh-CN', { hour12: false }) }} ·
              {{ reasons[version.reason] }} · 修订 {{ version.contentRevision }}
            </option>
          </select></label
        >
        <p v-if="selected" class="version-note">
          {{ selected.snapshot.brief.topic }} ·
          {{ selected.snapshot.model.pages.length }} 页<br />版本：{{ selected.id }}
        </p>
        <p v-if="!versionsLoading && !versionsError && !versions.length" role="status">
          此文稿还没有保存版本。
        </p>
        <ElButton
          native-type="button"
          :disabled="busy || versionsLoading || !!pending"
          @click="loadVersions(false)"
        >
          刷新历史版本
        </ElButton>
        <LoadMoreButton
          v-if="versionsCursor"
          native-type="button"
          :disabled="busy || versionsLoading || !!pending"
          @click="loadVersions(true)"
        >
          加载更多版本
        </LoadMoreButton>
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
      <p
        v-if="action === 'copy' && current && !current.currentVersionId && !pending"
        class="design-notice"
        role="status"
      >
        此文稿还没有保存版本，请先在编辑器中保存。
      </p>
      <p v-if="current?.currentVersionId && action === 'copy'" class="version-note">
        保存版本：{{ current.currentVersionId }}
      </p>
      <p v-if="busy" role="status">正在核对文稿…</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="pending" class="design-notice" role="status">
        {{ taskMessage || '请求结果尚未确认。核对时将复用原请求，不重复执行。' }}
      </p>
      <footer>
        <ElButton
          v-if="!current && !pending"
          native-type="button"
          :disabled="busy || !allowed || invalidRecovery"
          @click="reload"
        >
          重新读取文稿
        </ElButton>
        <ElButton
          v-if="pending"
          native-type="button"
          class="primary"
          :disabled="busy || !allowed || invalidRecovery"
          @click="reconcile"
          type="primary"
        >
          {{ pending.accepted ? '核对处理状态' : '核对原请求' }}
        </ElButton>
        <ElButton
          v-else
          class="primary"
          :disabled="
            busy ||
            !allowed ||
            !current ||
            invalidRecovery ||
            (action === 'copy' && !current.currentVersionId) ||
            (action === 'purge' && confirmTitle !== current.title) ||
            (action === 'version' && (!canRestoreVersion || !selectedVersion || !confirmRestore))
          "
          native-type="submit"
          type="primary"
        >
          {{ action === 'version' ? '确认恢复所选版本' : '确认' + label }}
        </ElButton>
      </footer>
    </form>
  </dialog>
</template>
<script setup lang="ts">
import { isUuid } from '../shared/identity'
import { recoverySession } from '../shared/recovery-storage'

import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { ElButton } from 'element-plus'

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type {
  Accepted,
  CopyDeck,
  DeleteDeck,
  Deck,
  RestoreDeck,
  Task,
  TrashDeck,
  RestoreVersion,
  DeckVersion,
  VersionList,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import { deckLifecycleRecoveryKey } from './deck-lifecycle-recovery'
const props = defineProps<{
  deck: Deck
  action: 'copy' | 'trash' | 'restore' | 'version' | 'purge'
  trigger: HTMLElement | null
}>()
const emit = defineEmits<{ close: []; changed: [notice: string] }>()
const session = useSession(),
  ownerId = session.me!.user.id
const label = computed(
  () =>
    ({
      copy: '复制',
      trash: '移入回收站',
      restore: '恢复',
      version: '历史版本',
      purge: '永久删除',
    })[props.action]
)
const canRestoreVersion = computed(
  () =>
    session.me?.personalActions.includes('deck.edit') &&
    session.me?.personalActions.includes('deck.save') &&
    session.me?.personalActions.includes('task.read')
)
const allowed = computed(
  () =>
    session.me?.user.id === ownerId &&
    props.deck.ownerId === ownerId &&
    session.me.personalActions.includes('deck.read') &&
    session.me.personalActions.includes(
      {
        copy: 'deck.copy',
        trash: 'deck.delete',
        restore: 'deck.manage',
        version: 'deck.read',
        purge: 'deck.delete',
      }[props.action]
    ) &&
    (props.action === 'restore' ||
      props.action === 'version' ||
      session.me.personalActions.includes('task.read'))
)
const dialog = ref<HTMLDialogElement>(),
  heading = ref<HTMLElement>(),
  current = ref<Deck | null>(null)
const confirmTitle = ref('')
const title = ref(`${props.deck.title} 副本`),
  policy = ref<TrashDeck['runningTaskPolicy']>('reject_if_running')
const busy = ref(false),
  error = ref(''),
  invalidRecovery = ref(false),
  taskMessage = ref('')
interface Pending {
  ownerId: string
  deckId: string
  action: string
  key: string
  etag: string
  body: CopyDeck | TrashDeck | RestoreDeck | RestoreVersion | DeleteDeck
  deckSnapshot?: Deck
  accepted?: Accepted
}
const pending = ref<Pending | null>(null)
const storageKey = deckLifecycleRecoveryKey(ownerId, props.deck.id, props.action)
let active = true
const eligible = () => active && allowed.value
watch(allowed, (value) => {
  if (value) return
  current.value = null
  versions.value = []
  pending.value = null
  error.value = '当前账号或权限已变化，请关闭后重新打开。'
})
const versions = ref<DeckVersion[]>([]),
  selectedVersion = ref(''),
  versionsCursor = ref<string | null>(null),
  versionsLoading = ref(false),
  versionsError = ref(''),
  confirmRestore = ref(false)
const selected = computed(() => versions.value.find((v) => v.id === selectedVersion.value))
const reasons = {
  auto: '自动保存',
  manual: '手动保存',
  ai_applied: 'AI采用',
  generation_stage: '生成阶段',
  restore: '历史恢复',
  export_before: '导出前保存',
}
async function loadVersions(append: boolean) {
  if (!eligible() || versionsLoading.value) return
  versionsLoading.value = true
  versionsError.value = ''
  try {
    const query = new URLSearchParams({ limit: '20' })
    if (append && versionsCursor.value) query.set('cursor', versionsCursor.value)
    const { data } = await api.request<VersionList>(`/decks/${props.deck.id}/versions?${query}`, {
      schema: 'VersionList',
    })
    if (!eligible()) return
    if (data.items.some((v) => v.deckId !== props.deck.id))
      throw new Error('历史版本与当前文稿不一致。')
    versions.value = append
      ? [
          ...versions.value,
          ...data.items.filter((v) => !versions.value.some((old) => old.id === v.id)),
        ]
      : data.items
    versionsCursor.value = data.nextCursor
  } catch (failure) {
    if (eligible())
      versionsError.value = failure instanceof Error ? failure.message : '历史版本读取失败。'
  } finally {
    if (active) versionsLoading.value = false
  }
}
function close() {
  if (busy.value) return
  dialog.value?.close()
  props.trigger?.focus()
  emit('close')
}
function complete(message: string) {
  if (!eligible()) return
  recoverySession.removeItem(storageKey)
  pending.value = null
  dialog.value?.close()
  emit('changed', message)
  emit('close')
}
async function readCurrent() {
  const { data } = await api.request<Deck>(`/decks/${props.deck.id}`, { schema: 'Deck' })
  if (data.id !== props.deck.id || data.ownerId !== ownerId)
    throw new Error('返回文稿与当前账号不一致。')
  if (eligible()) current.value = data
  return data
}
async function reload() {
  if (busy.value || !eligible()) return
  busy.value = true
  error.value = ''
  try {
    await readCurrent()
  } catch (failure) {
    if (eligible()) error.value = failure instanceof Error ? failure.message : '文稿读取失败。'
  } finally {
    if (active) busy.value = false
  }
}
async function inspectTask(receipt: Accepted) {
  const { data } = await api.request<Task>(`/tasks/${receipt.taskId}`, { schema: 'Task' })
  if (!eligible()) return
  if (
    data.id !== receipt.taskId ||
    data.ownerId !== ownerId ||
    data.capability !== `deck.${props.action === 'version' ? 'restore_version' : props.action}` ||
    data.deckId !== (props.action === 'copy' ? props.deck.id : null)
  )
    throw new Error('任务身份与当前文稿请求不一致。')
  if (data.state === 'succeeded') {
    if (props.action === 'trash') {
      // 成功任务证明原回收已完成；另一窗口随后恢复时，旧回执不能冒充当前状态。
      const latest = await readCurrent()
      complete(
        latest.status === 'trashed'
          ? '文稿已移入回收站。'
          : latest.status === 'needs_attention'
            ? '原回收任务已完成；文稿当前正在回收或恢复，请刷新列表核对。'
            : '原回收任务已完成；文稿随后已恢复。'
      )
      return
    }
    complete(
      props.action === 'copy'
        ? '副本已创建，可在文稿列表中打开。'
        : props.action === 'version'
          ? '历史已恢复为新版本，恢复前内容已保留。'
          : props.action === 'purge'
            ? '文稿已永久删除。'
            : '文稿已移入回收站。'
    )
  } else if (['failed', 'cancelled', 'skipped'].includes(data.state)) {
    // 仅明确终态才解除本地原请求；重新尝试由用户重新确认，不能把轮询失败当未受理。
    recoverySession.removeItem(storageKey)
    pending.value = null
    taskMessage.value = ''
    error.value =
      data.state === 'cancelled'
        ? '处理已取消，请核对文稿后重新操作。'
        : '处理未完成，请核对文稿和任务错误后重试。'
    await readCurrent()
  } else
    taskMessage.value =
      (
        {
          queued: '请求已受理，等待后台处理。',
          running: '后台正在处理。',
          waiting: '正在等待旧任务安全终结。',
          paused: '任务已暂停，可在任务中心继续。',
          pausing: '任务正在暂停。',
          cancelling: '任务正在取消。',
        } as Record<string, string>
      )[data.state] ?? '请求已受理，请核对任务状态。'
}
async function send(wasUnknown: boolean) {
  const request = pending.value
  if (!request || !eligible()) return
  if (props.action === 'version' && !canRestoreVersion.value) return
  const suffix = {
    copy: 'copies',
    trash: 'trash',
    restore: 'restore',
    version: 'version-restorations',
    purge: '',
  }[props.action]
  let resultConfirmed = false
  try {
    const { data } = await api.request<Deck | Accepted>(
      `/decks/${props.deck.id}${suffix ? '/' + suffix : ''}`,
      {
        method: props.action === 'purge' ? 'DELETE' : 'POST',
        schema: props.action === 'restore' ? 'Deck' : 'Accepted',
        body: request.body,
        ...(props.action !== 'purge' ? { idempotencyKey: request.key } : {}),
        ...(props.action !== 'copy' ? { etag: request.etag } : {}),
      }
    )
    if (!eligible()) return
    if (props.action === 'restore') {
      const restored = data as Deck
      if (
        restored.id !== props.deck.id ||
        restored.ownerId !== ownerId ||
        restored.status === 'trashed'
      )
        throw new Error('恢复响应与原请求不一致。')
      // 后续读取失败不改变已成功的原恢复事实，保留原身份继续核对。
      resultConfirmed = true
      const latest = await readCurrent()
      complete(
        latest.status === 'trashed'
          ? '原恢复请求已完成；文稿随后已重新移入回收站。'
          : latest.status === 'needs_attention'
            ? '原恢复请求已完成；文稿当前正在回收或恢复，请刷新列表核对。'
            : latest.revision !== restored.revision
              ? '原恢复请求已完成；文稿随后已更新，当前状态以列表为准。'
              : '文稿已恢复，旧任务保持终结。'
      )
      return
    }
    const receipt = data as Accepted
    if (
      !receipt.resourceId ||
      (['trash', 'version', 'purge'].includes(props.action) && receipt.resourceId !== props.deck.id)
    )
      throw new Error('受理回执与文稿不一致。')
    request.accepted = receipt
    recoverySession.setItem(storageKey, JSON.stringify(request))
    pending.value = { ...request }
    await inspectTask(receipt)
  } catch (failure) {
    if (!eligible()) return
    // 超时和限流不能证明原命令未执行，保留原身份供刷新后核对，避免重复副本或回收。
    if (
      !wasUnknown &&
      !resultConfirmed &&
      !request.accepted &&
      failure instanceof ApiError &&
      failure.status < 500 &&
      failure.status !== 408 &&
      failure.status !== 429
    ) {
      recoverySession.removeItem(storageKey)
      pending.value = null
      if (props.action === 'version') confirmRestore.value = false
      await readCurrent().catch(() => {
        current.value = null
      })
    }
    error.value = failure instanceof Error ? failure.message : '请求结果未确认。'
  }
}
async function reconcile() {
  if (busy.value || !eligible() || !pending.value || invalidRecovery.value) return
  busy.value = true
  error.value = ''
  try {
    if (pending.value.accepted) await inspectTask(pending.value.accepted)
    else await send(true)
  } catch (failure) {
    if (eligible()) error.value = failure instanceof Error ? failure.message : '核对失败，请重试。'
  } finally {
    if (active) busy.value = false
  }
}
async function submit() {
  if (busy.value || pending.value || !current.value || !eligible() || invalidRecovery.value) return
  if (
    props.action === 'version' &&
    (!canRestoreVersion.value || !confirmRestore.value || !selectedVersion.value)
  )
    return
  if (props.action === 'purge' && confirmTitle.value !== current.value.title) return
  const body =
    props.action === 'purge'
      ? { confirmTitle: confirmTitle.value }
      : props.action === 'copy'
        ? { title: title.value.trim(), sourceVersionId: current.value.currentVersionId! }
        : props.action === 'version'
          ? { sourceVersionId: selectedVersion.value, saveCurrentFirst: true as const }
          : props.action === 'trash'
            ? { runningTaskPolicy: policy.value }
            : {}
  const schema = {
    copy: 'CopyDeck',
    trash: 'TrashDeck',
    restore: 'RestoreDeck',
    version: 'RestoreVersion',
    purge: 'DeleteDeck',
  }[props.action]
  if (
    publicValidator.check(schema, body).length ||
    (props.action === 'copy' && !title.value.trim())
  ) {
    error.value = '请填写有效的文稿名称和保存版本。'
    return
  }
  const request: Pending = {
    ownerId,
    deckId: props.deck.id,
    action: props.action,
    key: crypto.randomUUID(),
    etag: `"${current.value.revision}"`,
    body,
    ...(props.action === 'purge' ? { deckSnapshot: current.value } : {}),
  }
  try {
    // 发包前持久化原键、正文与修订；刷新后的核对不能换新身份造成重复复制或回收。
    recoverySession.setItem(storageKey, JSON.stringify(request))
    pending.value = request
  } catch {
    error.value = '无法保存原请求，请检查浏览器存储后重试。'
    return
  }
  busy.value = true
  error.value = ''
  try {
    await send(false)
  } finally {
    if (active) busy.value = false
  }
}
onMounted(async () => {
  await nextTick()
  dialog.value?.showModal()
  heading.value?.focus()
  try {
    const raw = recoverySession.getItem(storageKey)
    if (raw) {
      const value = JSON.parse(raw) as Pending
      if (
        value.ownerId !== ownerId ||
        value.deckId !== props.deck.id ||
        value.action !== props.action ||
        typeof value.key !== 'string' ||
        !isUuid(value.key) ||
        typeof value.etag !== 'string' ||
        !/^"\d+"$/.test(value.etag) ||
        publicValidator.check(
          {
            copy: 'CopyDeck',
            trash: 'TrashDeck',
            restore: 'RestoreDeck',
            version: 'RestoreVersion',
            purge: 'DeleteDeck',
          }[props.action],
          value.body
        ).length ||
        (value.accepted && publicValidator.check('Accepted', value.accepted).length)
      )
        throw new Error('无法读取原请求，请先核对文稿列表和任务记录。')
      pending.value = value
      if ('confirmTitle' in value.body) confirmTitle.value = value.body.confirmTitle
      if ('sourceVersionId' in value.body) selectedVersion.value = value.body.sourceVersionId
      if ('title' in value.body && value.body.title) title.value = value.body.title
      if ('runningTaskPolicy' in value.body) policy.value = value.body.runningTaskPolicy
    }
  } catch (failure) {
    invalidRecovery.value = true
    error.value = failure instanceof Error ? failure.message : '无法读取原请求。'
    return
  }
  if (!eligible()) return
  if (props.action === 'version') await loadVersions(false)
  if (pending.value) return
  busy.value = true
  try {
    await readCurrent()
  } catch (failure) {
    if (eligible()) error.value = failure instanceof Error ? failure.message : '文稿读取失败。'
  } finally {
    if (active) busy.value = false
  }
})
onBeforeUnmount(() => {
  active = false
  dialog.value?.close()
  props.trigger?.focus()
})
</script>
<style scoped>
.deck-dialog {
  width: min(620px, calc(100vw - 80px));
}
header,
footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
}
h2 {
  margin: 0;
  overflow-wrap: anywhere;
}
header > button {
  flex-shrink: 0;
}
.deck-dialog > p {
  overflow-wrap: anywhere;
}
form label {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 20px 0;
}
footer {
  justify-content: flex-end;
  margin-top: 20px;
}
.version-note {
  overflow-wrap: anywhere;
  font-size: 13px;
  color: #52647d;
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
