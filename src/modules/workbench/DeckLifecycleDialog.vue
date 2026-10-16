<template>
  <dialog
    ref="dialog"
    class="deck-dialog"
    aria-labelledby="deck-lifecycle-title"
    @cancel.prevent="close"
  >
    <header>
      <h2 id="deck-lifecycle-title" ref="heading" tabindex="-1">{{ label }}</h2>
      <button :disabled="busy" @click="close">关闭</button>
    </header>
    <p class="muted">{{ deck.title }}</p>
    <p v-if="action === 'copy'">复制已保存的完整版本，当前未保存的编辑不会进入副本。</p>
    <p v-else-if="action === 'trash'">
      正文、历史版本和正式导出将保留在回收站；恢复不会重启旧任务。
    </p>
    <p v-else>恢复文稿和历史版本的可见性，不恢复旧任务。</p>
    <form @submit.prevent="submit">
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
        <button
          v-if="!current && !pending"
          type="button"
          :disabled="busy || !allowed || invalidRecovery"
          @click="reload"
        >
          重新读取文稿
        </button>
        <button
          v-if="pending"
          type="button"
          class="primary"
          :disabled="busy || !allowed || invalidRecovery"
          @click="reconcile"
        >
          {{ pending.accepted ? '核对处理状态' : '核对原请求' }}
        </button>
        <button
          v-else
          class="primary"
          :disabled="
            busy ||
            !allowed ||
            !current ||
            invalidRecovery ||
            (action === 'copy' && !current.currentVersionId)
          "
        >
          {{ '确认' + label }}
        </button>
      </footer>
    </form>
  </dialog>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Accepted, CopyDeck, Deck, RestoreDeck, Task, TrashDeck } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import { deckLifecycleRecoveryKey } from './deck-lifecycle-recovery'
const props = defineProps<{
  deck: Deck
  action: 'copy' | 'trash' | 'restore'
  trigger: HTMLElement | null
}>()
const emit = defineEmits<{ close: []; changed: [notice: string] }>()
const session = useSession(),
  ownerId = session.me!.user.id
const label = computed(() => ({ copy: '复制', trash: '移入回收站', restore: '恢复' })[props.action])
const allowed = computed(
  () =>
    session.me?.user.id === ownerId &&
    props.deck.ownerId === ownerId &&
    session.me.personalActions.includes('deck.read') &&
    session.me.personalActions.includes(
      { copy: 'deck.copy', trash: 'deck.delete', restore: 'deck.manage' }[props.action]
    ) &&
    (props.action === 'restore' || session.me.personalActions.includes('task.read'))
)
const dialog = ref<HTMLDialogElement>(),
  heading = ref<HTMLElement>(),
  current = ref<Deck | null>(null)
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
  body: CopyDeck | TrashDeck | RestoreDeck
  accepted?: Accepted
}
const pending = ref<Pending | null>(null)
const storageKey = deckLifecycleRecoveryKey(ownerId, props.deck.id, props.action)
let active = true
const eligible = () => active && allowed.value
function close() {
  if (busy.value) return
  dialog.value?.close()
  props.trigger?.focus()
  emit('close')
}
function complete(message: string) {
  if (!eligible()) return
  sessionStorage.removeItem(storageKey)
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
    data.capability !== `deck.${props.action}` ||
    data.deckId !== (props.action === 'copy' ? props.deck.id : null)
  )
    throw new Error('任务身份与当前文稿请求不一致。')
  if (data.state === 'succeeded') {
    complete(props.action === 'copy' ? '副本已创建，可在文稿列表中打开。' : '文稿已移入回收站。')
  } else if (['failed', 'cancelled', 'skipped'].includes(data.state)) {
    // 仅明确终态才解除本地原请求；重新尝试由用户重新确认，不能把轮询失败当未受理。
    sessionStorage.removeItem(storageKey)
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
  const suffix = { copy: 'copies', trash: 'trash', restore: 'restore' }[props.action]
  try {
    const { data } = await api.request<Deck | Accepted>(`/decks/${props.deck.id}/${suffix}`, {
      method: 'POST',
      schema: props.action === 'restore' ? 'Deck' : 'Accepted',
      body: request.body,
      idempotencyKey: request.key,
      ...(props.action !== 'copy' ? { etag: request.etag } : {}),
    })
    if (!eligible()) return
    if (props.action === 'restore') {
      const restored = data as Deck
      if (
        restored.id !== props.deck.id ||
        restored.ownerId !== ownerId ||
        restored.status === 'trashed'
      )
        throw new Error('恢复响应与原请求不一致。')
      complete('文稿已恢复，旧任务保持终结。')
      return
    }
    const receipt = data as Accepted
    if (!receipt.resourceId || (props.action === 'trash' && receipt.resourceId !== props.deck.id))
      throw new Error('受理回执与文稿不一致。')
    request.accepted = receipt
    sessionStorage.setItem(storageKey, JSON.stringify(request))
    pending.value = { ...request }
    await inspectTask(receipt)
  } catch (failure) {
    if (!eligible()) return
    if (!wasUnknown && !request.accepted && failure instanceof ApiError && failure.status < 500) {
      sessionStorage.removeItem(storageKey)
      pending.value = null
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
  const body =
    props.action === 'copy'
      ? { title: title.value.trim(), sourceVersionId: current.value.currentVersionId! }
      : props.action === 'trash'
        ? { runningTaskPolicy: policy.value }
        : {}
  const schema = { copy: 'CopyDeck', trash: 'TrashDeck', restore: 'RestoreDeck' }[props.action]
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
  }
  try {
    // 发包前持久化原键、正文与修订；刷新后的核对不能换新身份造成重复复制或回收。
    sessionStorage.setItem(storageKey, JSON.stringify(request))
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
    const raw = sessionStorage.getItem(storageKey)
    if (raw) {
      const value = JSON.parse(raw) as Pending
      if (
        value.ownerId !== ownerId ||
        value.deckId !== props.deck.id ||
        value.action !== props.action ||
        typeof value.key !== 'string' ||
        !/^[a-f0-9-]{36}$/i.test(value.key) ||
        typeof value.etag !== 'string' ||
        !/^"\d+"$/.test(value.etag) ||
        publicValidator.check(
          { copy: 'CopyDeck', trash: 'TrashDeck', restore: 'RestoreDeck' }[props.action],
          value.body
        ).length ||
        (value.accepted && publicValidator.check('Accepted', value.accepted).length)
      )
        throw new Error('无法读取原请求，请先核对文稿列表和任务记录。')
      pending.value = value
      if ('title' in value.body && value.body.title) title.value = value.body.title
      if ('runningTaskPolicy' in value.body) policy.value = value.body.runningTaskPolicy
    }
  } catch (failure) {
    invalidRecovery.value = true
    error.value = failure instanceof Error ? failure.message : '无法读取原请求。'
    return
  }
  if (!eligible() || pending.value) return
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
  border: 1px solid #dbe3f1;
  border-radius: 12px;
  padding: 24px;
  color: #172949;
}
.deck-dialog::backdrop {
  background: #17294966;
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
</style>
