<template>
  <dialog
    ref="dialog"
    class="deck-dialog resource-dialog"
    aria-labelledby="deck-create-title"
    @cancel.prevent="close"
  >
    <header>
      <h2 id="deck-create-title" ref="heading" tabindex="-1">新建演示文稿</h2>
      <ElButton :disabled="busy" @click="close" native-type="button">关闭</ElButton>
    </header>
    <p class="muted">
      {{
        selectedTemplate
          ? '按此版本创建个人文稿，保留模板环境，正文从空白开始。'
          : '创建个人空白文稿，随后可在文稿会话中继续创作。'
      }}
    </p>
    <p v-if="selectedTemplate" class="muted">模板版本：{{ selectedTemplate }}</p>
    <form @submit.prevent="create">
      <label
        >文稿名称<input v-model="title" required maxlength="160" :disabled="busy || !!pending"
      /></label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="pending" class="design-notice" role="status">
        上次创建结果尚未确认。核对时复用原请求，不会再创建一份文稿。
      </p>
      <footer>
        <ElButton
          v-if="pending"
          native-type="button"
          class="primary"
          :disabled="busy || !canCreate || invalidRecovery"
          @click="send()"
          type="primary"
        >
          {{ busy ? '正在核对…' : '核对上次创建' }}
        </ElButton>
        <ElButton
          v-else
          class="primary"
          :disabled="busy || !canCreate || invalidRecovery"
          native-type="submit"
          type="primary"
        >
          {{ busy ? '正在创建…' : selectedTemplate ? '从模板创建文稿' : '创建空白文稿' }}
        </ElButton>
      </footer>
    </form>
  </dialog>
</template>
<script setup lang="ts">
import { isUuid } from '../shared/identity'
import { recoverySession } from '../shared/recovery-storage'

import { ElButton } from 'element-plus'

import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { CreateDeck, Deck, DeckCreated } from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import { deckCreateRecoveryKey } from './deck-create-recovery'
const props = defineProps<{
  trigger: HTMLElement | null
  templateVersionId?: string
  templateWorkspaceId?: string
}>()
const emit = defineEmits<{ close: []; created: [deck: Deck] }>()
const session = useSession()
const ownerId = session.me!.user.id
const canCreate = computed(
  () => session.me?.user.id === ownerId && session.me.personalActions.includes('deck.create')
)
const dialog = ref<HTMLDialogElement>(),
  heading = ref<HTMLElement>()
const title = ref(''),
  busy = ref(false),
  error = ref(''),
  invalidRecovery = ref(false)
const pending = ref<{
  ownerId: string
  key: string
  body: CreateDeck
  workspaceId?: string
} | null>(null)
// 有未决请求时只展示和核对原模板；另选版本不能悄悄替换已发送的正文。
const selectedTemplate = computed(() =>
  pending.value ? pending.value.body.templateVersionId : props.templateVersionId
)
let active = true
const storageKey = deckCreateRecoveryKey(ownerId)
function eligible() {
  return active && canCreate.value
}
function close() {
  if (busy.value) return
  dialog.value?.close()
  props.trigger?.focus()
  emit('close')
}
async function create() {
  if (busy.value || pending.value || invalidRecovery.value || !eligible()) return
  const body: CreateDeck = props.templateVersionId
    ? { title: title.value.trim(), origin: 'template', templateVersionId: props.templateVersionId }
    : { title: title.value.trim(), origin: 'blank' }
  if (publicValidator.check('CreateDeck', body).length) {
    error.value = '请输入有效的文稿名称（最多160字）。'
    return
  }
  // 团队只限定模板资源授权；创建出的文稿仍属于个人。未知结果恢复必须保留原范围头。
  const request = {
    ownerId,
    key: crypto.randomUUID(),
    body,
    workspaceId: props.templateVersionId ? props.templateWorkspaceId : undefined,
  }
  try {
    // 请求发出前保存身份，刷新或切换页面后的核对必须复用原键和正文。
    recoverySession.setItem(storageKey, JSON.stringify(request))
    pending.value = request
  } catch {
    error.value = '无法保存创建请求，请检查浏览器存储后重试。'
    return
  }
  await send(false)
}
async function send(wasUnknown = true) {
  if (busy.value || !pending.value || invalidRecovery.value || !eligible()) return
  busy.value = true
  error.value = ''
  const request = pending.value
  try {
    const { data } = await api.request<DeckCreated>('/decks', {
      method: 'POST',
      schema: 'DeckCreated',
      body: request.body,
      idempotencyKey: request.key,
      workspaceId: request.workspaceId,
    })
    if (!eligible()) return
    if (
      data.deck.ownerId !== ownerId ||
      data.deck.workspaceId !== null ||
      data.deck.templateVersionId !== (request.body.templateVersionId ?? null) ||
      data.initializationTaskId !== null
    )
      throw new Error('返回文稿与当前账号不一致，请核对原请求。')
    recoverySession.removeItem(storageKey)
    pending.value = null
    emit('created', data.deck)
    dialog.value?.close()
    emit('close')
  } catch (failure) {
    if (!active || session.me?.user.id !== ownerId) return
    const uncertain = wasUnknown || !(failure instanceof ApiError) || failure.status >= 500
    if (!uncertain) {
      recoverySession.removeItem(storageKey)
      pending.value = null
    }
    error.value = failure instanceof Error ? failure.message : '创建失败，请重试。'
  } finally {
    if (active) busy.value = false
  }
}
onMounted(async () => {
  try {
    const raw = recoverySession.getItem(storageKey)
    if (raw) {
      const value = JSON.parse(raw)
      if (
        value.ownerId !== ownerId ||
        typeof value.key !== 'string' ||
        !isUuid(value.key) ||
        (value.workspaceId !== undefined &&
          (typeof value.workspaceId !== 'string' ||
            !isUuid(value.workspaceId) ||
            value.body?.origin !== 'template')) ||
        publicValidator.check('CreateDeck', value.body).length ||
        !['blank', 'template'].includes(value.body.origin)
      )
        throw new Error('invalid')
      pending.value = value
      title.value = value.body.title
    }
  } catch {
    // 无法辨认旧请求时不另发新键，避免把存储损坏变成重复创建。
    invalidRecovery.value = true
    error.value = '无法读取上次创建请求，请先在文稿列表核对结果并检查浏览器存储。'
  }
  await nextTick()
  dialog.value?.showModal()
  heading.value?.focus()
})
onBeforeUnmount(() => {
  active = false
  dialog.value?.close()
})
</script>
<style scoped>
.deck-dialog {
  width: min(560px, calc(100vw - 80px));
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
</style>
