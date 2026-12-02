<template>
  <section
    class="my-4 space-y-3 rounded-xl border border-border bg-secondary/45 p-5"
    aria-labelledby="source-rename-title"
  >
    <div>
      <h3 id="source-rename-title" class="text-sm font-semibold text-foreground">重命名资料</h3>
      <p class="mt-0.5 text-xs text-muted-foreground">只修改显示名称，原件、版本和引用保持不变。</p>
    </div>
    <form class="flex flex-wrap items-end gap-3" @submit.prevent="save">
      <div class="min-w-[260px] flex-1 space-y-1.5">
        <label :for="inputId" class="block text-sm font-medium text-foreground">新的资料名称</label>
        <Input
          :id="inputId"
          ref="input"
          v-model="title"
          maxlength="200"
          required
          :disabled="busy || unknown"
        />
      </div>
      <Button
        :disabled="busy || !!saveBlock"
        :title="saveBlock || undefined"
        type="submit"
        size="sm"
      >
        保存资料名称
      </Button>
      <Button variant="outline" size="sm" :disabled="busy" @click="emit('close')"
        >取消重命名</Button
      >
    </form>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <p v-if="!loaded" class="text-xs text-muted-foreground" role="status">正在读取资料当前名称…</p>
    <Alert v-else-if="unknown || !etag" tone="warning" live-role="status">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>请先核对服务器保存的名称，再决定是否继续修改。</span>
        <Button variant="outline" size="sm" :disabled="busy" @click="load">核对资料名称</Button>
      </div>
    </Alert>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import type { SourceDocument } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import { isAccessDenied } from '../shared/api'
import { useSession } from '../identity/session'
import { patchSource, readSource } from './source-requests'

const props = defineProps<{ source: SourceDocument; workspaceId: string | null }>()
const emit = defineEmits<{ close: []; changed: [source: SourceDocument]; denied: [] }>()
const session = useSession(),
  owner = session.me?.user.id
const inputId = useId()
const title = ref(props.source.title),
  etag = ref<string | null>(null),
  busy = ref(false),
  unknown = ref(false),
  // 第一次读取结束之前还谈不上“需要核对”，只说明正在读取。
  loaded = ref(false),
  error = ref(''),
  input = ref<{ focus: () => void }>()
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
