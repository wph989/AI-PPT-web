<template>
  <section class="rename-panel" aria-labelledby="source-rename-title">
    <h3 id="source-rename-title">重命名资料</h3>
    <p>只修改显示名称，原件、版本和引用保持不变。</p>
    <form @submit.prevent="save">
      <label
        >新的资料名称<input
          ref="input"
          v-model="title"
          maxlength="200"
          required
          :disabled="busy || unknown"
      /></label>
      <ElButton
        :disabled="busy || !!saveBlock"
        :title="saveBlock || undefined"
        native-type="submit"
        type="primary"
      >
        保存资料名称
      </ElButton>
      <ElButton native-type="button" :disabled="busy" @click="emit('close')">取消重命名</ElButton>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="!loaded" role="status">正在读取资料当前名称…</p>
    <p v-else-if="unknown || !etag" class="design-notice">
      请先核对服务器保存的名称，再决定是否继续修改。
      <ElButton :disabled="busy" @click="load" native-type="button">核对资料名称</ElButton>
    </p>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElButton } from 'element-plus'
import type { SourceDocument } from '@aippt/protocol/types'
import { isAccessDenied } from '../shared/api'
import { useSession } from '../identity/session'
import { patchSource, readSource } from './source-requests'

const props = defineProps<{ source: SourceDocument; workspaceId: string | null }>()
const emit = defineEmits<{ close: []; changed: [source: SourceDocument]; denied: [] }>()
const session = useSession(),
  owner = session.me?.user.id
const title = ref(props.source.title),
  etag = ref<string | null>(null),
  busy = ref(false),
  unknown = ref(false),
  // 第一次读取结束之前还谈不上“需要核对”，只说明正在读取。
  loaded = ref(false),
  error = ref(''),
  input = ref<HTMLInputElement>()
// 保存按钮置灰时的原因。
const saveBlock = computed(() => {
  if (!loaded.value) return '正在读取资料当前名称'
  if (unknown.value || !etag.value) return '请先核对服务器保存的名称'
  return title.value.trim() ? '' : '请填写资料名称'
})
let active = true,
  sentTitle: string | null = null
const current = () => active && session.me?.user.id === owner
function fail(failure: unknown) {
  if (!current()) return
  error.value = failure instanceof Error ? failure.message : '资料名称读取失败'
  if (isAccessDenied(failure)) emit('denied')
}
async function load() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await readSource(props.source.id, props.workspaceId)
    if (!current()) return
    if (!result.etag) throw new Error('资料修订信息缺失，请重试读取。')
    etag.value = result.etag
    // 未知写入只读核对；草稿不能随新修订自动重发，也不能被服务器名称悄悄覆盖。
    if (unknown.value && result.data.title === sentTitle) emit('changed', result.data)
    else if (result.data.title !== props.source.title)
      error.value = `当前名称为“${result.data.title}”，请核对草稿后再次保存。`
    unknown.value = false
  } catch (failure) {
    fail(failure)
  } finally {
    if (current()) {
      busy.value = false
      loaded.value = true
    }
  }
}
async function save() {
  if (busy.value || unknown.value || !etag.value || !title.value.trim() || !current()) return
  busy.value = true
  error.value = ''
  sentTitle = title.value.trim()
  try {
    const result = await patchSource(props.source.id, props.workspaceId, etag.value, {
      title: sentTitle,
    })
    if (current()) emit('changed', result.data)
  } catch (failure) {
    // 412和服务端/网络异常都需显式重读；只读成功后才允许再次写入。
    if (current()) {
      unknown.value = true
      etag.value = null
      fail(failure)
    }
  } finally {
    if (current()) busy.value = false
  }
}
onMounted(async () => {
  await load()
  await nextTick()
  if (current()) input.value?.focus()
})
onBeforeUnmount(() => {
  active = false
})
</script>
<style scoped>
.rename-panel {
  margin: 20px 0;
  padding: 20px;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  background: var(--ui-surface);
}
.rename-panel form {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 12px;
}
.rename-panel label {
  display: grid;
  gap: 8px;
  min-width: 280px;
}
</style>
