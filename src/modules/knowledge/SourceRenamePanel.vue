<template>
  <section
    class="my-4 space-y-3 rounded-xl border border-border bg-secondary p-5"
    aria-labelledby="source-rename-title"
    @keydown.esc.stop="!busy && emit('close')"
  >
    <div>
      <h3 id="source-rename-title" class="text-sm font-semibold text-foreground">
        {{ translate('knowledge.detail.renameSource') }}
      </h3>
    </div>
    <form class="flex flex-wrap items-end gap-3" @submit.prevent="save">
      <FormField
        :id="inputId"
        :label="translate('knowledge.detail.newSourceName')"
        class="min-w-[260px] flex-1"
      >
        <Input
          :id="inputId"
          ref="input"
          v-model="title"
          maxlength="200"
          required
          :disabled="busy || unknown"
        />
      </FormField>
      <Button
        :disabled="busy || !!saveBlock"
        :title="saveBlock || undefined"
        type="submit"
        size="sm"
      >
        {{ translate('knowledge.detail.saveSourceName') }}
      </Button>
      <Button variant="outline" size="sm" :disabled="busy" @click="emit('close')">{{
        translate('knowledge.detail.cancelRename')
      }}</Button>
    </form>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <p v-if="!loaded" class="text-xs text-muted-foreground" role="status">
      {{ translate('knowledge.detail.loadingSourceNameStatus') }}
    </p>
    <Alert v-else-if="unknown || !etag" tone="warning" live-role="status">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{{ translate('knowledge.detail.verifyNameHint') }}</span>
        <Button variant="outline" size="sm" :disabled="busy" @click="load">{{
          translate('knowledge.detail.verifyName')
        }}</Button>
      </div>
    </Alert>
  </section>
</template>
<script setup lang="ts">
import { translate } from './messages'

import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import type { SourceDocument } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import FormField from '@/components/ui/FormField.vue'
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
  if (!loaded.value) return translate('knowledge.detail.loadingSourceName')
  if (unknown.value || !etag.value) return translate('knowledge.detail.verifySourceNameFirst')
  return title.value.trim() ? '' : translate('knowledge.detail.enterSourceName')
})
let active = true,
  sentTitle: string | null = null
const current = () => active && session.me?.user.id === owner
function fail(failure: unknown) {
  if (!current()) return
  error.value =
    failure instanceof Error ? failure.message : translate('knowledge.detail.sourceNameReadFailed')
  if (isAccessDenied(failure)) emit('denied')
}
async function load() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await readSource(props.source.id, props.workspaceId)
    if (!current()) return
    if (!result.etag) throw new Error(translate('knowledge.detail.sourceRevisionMissing'))
    etag.value = result.etag
    // 未知写入只读核对；草稿不能随新修订自动重发，也不能被服务器名称悄悄覆盖。
    if (unknown.value && result.data.title === sentTitle) emit('changed', result.data)
    else if (result.data.title !== props.source.title)
      error.value = translate('knowledge.detail.sourceNameConflict', { name: result.data.title })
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
