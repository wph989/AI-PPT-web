<template>
  <p v-if="busy && !dialog?.open" role="status">正在处理文稿状态…</p>
  <dialog
    ref="dialog"
    class="deck-dialog resource-dialog"
    aria-labelledby="deck-metadata-title"
    @cancel.prevent="close"
  >
    <header>
      <h2 id="deck-metadata-title" ref="heading" tabindex="-1">{{ label }}</h2>
      <ElButton :disabled="busy" @click="close" native-type="button">关闭</ElButton>
    </header>
    <p class="muted">{{ deck.title }}</p>
    <form @submit.prevent="save">
      <label v-if="action === 'rename'"
        >新名称<input v-model="title" required maxlength="200" :disabled="busy || unknown"
      /></label>
      <p v-if="busy" role="status">正在核对文稿…</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div v-if="review && current" class="design-notice" role="status">
        文稿状态已重新读取，请核对后再保存。
        <dl>
          <dt>当前名称</dt>
          <dd>{{ current.title }}</dd>
          <dt>当前收藏</dt>
          <dd>{{ current.favorite ? '已收藏' : '未收藏' }}</dd>
          <dt>当前状态</dt>
          <dd>{{ current.status === 'archived' ? '已归档' : '未归档' }}</dd>
        </dl>
      </div>
      <footer>
        <ElButton
          v-if="unknown"
          native-type="button"
          :disabled="busy || !canManage"
          @click="reconcile"
        >
          核对当前状态
        </ElButton>
        <ElButton
          v-else
          class="primary"
          :disabled="busy || !canManage || !current"
          native-type="submit"
          type="primary"
        >
          {{ review ? '确认基于当前状态保存' : '确认' + label }}
        </ElButton>
      </footer>
    </form>
  </dialog>
</template>
<script setup lang="ts">
import { ElButton } from 'element-plus'

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Deck, DeckPatch } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
const props = defineProps<{
  deck: Deck
  action: 'rename' | 'favorite' | 'archive'
  trigger: HTMLElement | null
}>()
const emit = defineEmits<{ close: []; changed: [deck: Deck, notice: string] }>()
const session = useSession(),
  ownerId = session.me!.user.id
const canManage = computed(
  () =>
    session.me?.user.id === ownerId &&
    props.deck.ownerId === ownerId &&
    session.me.personalActions.includes('deck.manage') &&
    session.me.personalActions.includes('deck.read')
)
const label = computed(() =>
  props.action === 'rename'
    ? '重命名'
    : props.action === 'favorite'
      ? props.deck.favorite
        ? '取消收藏'
        : '收藏'
      : props.deck.status === 'archived'
        ? '取消归档'
        : '归档'
)
const dialog = ref<HTMLDialogElement>(),
  heading = ref<HTMLElement>()
const current = ref<Deck | null>(null),
  title = ref(props.deck.title)
const busy = ref(false),
  error = ref(''),
  unknown = ref(false),
  review = ref(false)
let active = true,
  intent: DeckPatch | null = null
function eligible() {
  return active && canManage.value
}
function close() {
  if (busy.value || !active) return
  active = false
  dialog.value?.close()
  props.trigger?.focus()
  emit('close')
}
function finishRequest() {
  if (!active) return
  busy.value = false
  // 请求结束后释放失效操作；不能把没有可用关闭入口的隐藏组件留在父级菜单锁中。
  if (!canManage.value) close()
}
watch(canManage, (allowed) => {
  // 在途请求先完成原收尾；空闲或错误窗口失去权限后立即退出。
  if (!allowed && !busy.value) close()
})
async function readCurrent() {
  const { data } = await api.request<Deck>(`/decks/${props.deck.id}`, { schema: 'Deck' })
  if (data.id !== props.deck.id || data.ownerId !== ownerId)
    throw new Error('返回文稿与当前账号不一致。')
  return data
}
function matches(data: Deck, patch: DeckPatch) {
  return (
    (patch.title === undefined || data.title === patch.title) &&
    (patch.favorite === undefined || data.favorite === patch.favorite) &&
    (patch.archived === undefined || (data.status === 'archived') === patch.archived)
  )
}
function completed(data: Deck, notice: string) {
  if (!eligible()) return
  emit('changed', data, notice)
  busy.value = false
  close()
}
async function reconcile() {
  if (busy.value || !eligible()) return
  busy.value = true
  error.value = ''
  try {
    const data = await readCurrent()
    if (!eligible()) return
    current.value = data
    if (intent && matches(data, intent)) {
      // GET只能证明当前目标状态，不能声称已经找回原PATCH的执行回执。
      completed(data, '已核对，当前文稿已处于所选状态。')
      return
    }
    unknown.value = false
    review.value = !!intent
  } catch (failure) {
    if (active) error.value = failure instanceof Error ? failure.message : '读取失败，请重试。'
  } finally {
    finishRequest()
  }
}
async function save() {
  if (busy.value || unknown.value || !current.value || !eligible()) return
  intent =
    props.action === 'rename'
      ? { title: title.value.trim() }
      : props.action === 'favorite'
        ? { favorite: !props.deck.favorite }
        : { archived: props.deck.status !== 'archived' }
  if (intent.title !== undefined && !intent.title) {
    error.value = '请输入文稿名称。'
    return
  }
  busy.value = true
  error.value = ''
  try {
    const { data } = await api.request<Deck>(`/decks/${props.deck.id}`, {
      method: 'PATCH',
      schema: 'Deck',
      body: intent,
      etag: `"${current.value.revision}"`,
    })
    if (data.id !== props.deck.id || data.ownerId !== ownerId || !matches(data, intent))
      throw new Error('保存响应与请求不一致，请核对当前状态。')
    completed(data, `已${label.value}。`)
  } catch (failure) {
    if (!eligible()) return
    // PATCH无幂等回执。冲突或未知先GET，绝不自动带新ETag重写并覆盖另一窗口的操作。
    unknown.value =
      !(failure instanceof ApiError) ||
      failure.status >= 500 ||
      failure.status === 408 ||
      failure.status === 429 ||
      failure.status === 412 ||
      failure.status === 409
    error.value = failure instanceof Error ? failure.message : '保存结果未确认。'
  } finally {
    finishRequest()
  }
}
onMounted(async () => {
  await nextTick()
  if (!active) return
  if (!canManage.value) {
    close()
    return
  }
  if (props.action === 'rename') {
    dialog.value?.showModal()
    heading.value?.focus()
  }
  unknown.value = true
  await reconcile()
  if (current.value) title.value = current.value.title
  if (props.action !== 'rename') {
    // 收藏与归档可逆，直接保存；只有读取失败、冲突或未知结果才需要用户核对。
    await save()
    if (eligible() && error.value) {
      dialog.value?.showModal()
      heading.value?.focus()
    }
  }
})
onBeforeUnmount(() => {
  active = false
  dialog.value?.close()
})
</script>
<style scoped>
.deck-dialog {
  width: min(600px, calc(100vw - 80px));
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
dd {
  margin-left: 0;
  overflow-wrap: anywhere;
}
dt {
  margin-top: 8px;
  color: #52647d;
}
</style>
