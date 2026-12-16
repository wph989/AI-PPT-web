<template>
  <div class="space-y-3 pt-4">
    <div class="flex flex-wrap items-end gap-3">
      <FormField
        class="grid min-w-[200px] flex-1 gap-1.5"
        :id="queryId"
        :label="translate('查询候选模型')"
      >
        <Input
          :id="queryId"
          v-model="query"
          size="sm"
          maxlength="200"
          :disabled="disabled || busy"
          :placeholder="translate('模型名称或标识')"
          @keydown.enter="searchOnEnter"
        />
      </FormField>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          type="button"
          :disabled="disabled || busy"
          @click="search"
        >
          {{ translate('查询模型') }}
        </Button>
        <LoadMoreButton v-if="nextCursor" :disabled="disabled || busy" @click="more">
          {{ translate('读取更多模型') }}
        </LoadMoreButton>
      </div>
    </div>

    <Alert v-if="error" tone="error" class="my-0">{{ error }}</Alert>

    <div class="flex flex-wrap items-end gap-3">
      <FormField
        class="grid min-w-[220px] flex-1 gap-1.5"
        :id="selectId"
        :label="translate('添加候选模型')"
      >
        <Select
          :id="selectId"
          v-model="selected"
          size="sm"
          class="w-full"
          :options="eligibleOptions"
          :placeholder="translate('选择当前范围可用模型')"
          :disabled="disabled || busy || full"
          :title="fullTitle"
        />
      </FormField>
      <Button
        variant="secondary"
        size="sm"
        type="button"
        :disabled="disabled || !selected || full || busy"
        :title="fullTitle"
        @click="add"
      >
        {{ translate('添加到候选末尾') }}
      </Button>
    </div>

    <p v-if="!eligible.length && !busy && !error" class="text-xs text-muted-foreground">
      {{ emptyText }}
    </p>
  </div>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, onMounted, ref, useId, watch } from 'vue'
import type { AiModel, AiModelList } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import { api } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import LoadMoreButton from '../ui/LoadMoreButton.vue'

/** 给功能挑候选模型：按名称查询当前范围里配置可用的模型，选一个加到候选末尾。 */
const props = defineProps<{
  /** 这项功能能用的模型种类。 */
  kind: AiModel['kind']
  requireTools?: boolean
  workspaceId: string | null
  /** 已经在候选里的模型，不再列出。 */
  taken: readonly string[]
  /** 候选已经到上限。 */
  full: boolean
  /** 外部表单锁定或无管理权限。 */
  disabled?: boolean
}>()
const emit = defineEmits<{ add: [AiModel] }>()

const query = ref(''),
  // 已经提交的查询词；输入框里改了还没查询的不算。
  submitted = ref(''),
  selected = ref('')
const {
  items: models,
  busy,
  error,
  nextCursor,
  reload,
  more,
  clear,
} = useAppendList<AiModel>({
  canRead: () => true,
  key: (model) => model.id,
  get failureText() {
    return translate('候选模型读取失败')
  },
  async read(cursor) {
    const params = new URLSearchParams({
      kind: props.kind,
      availability: 'available',
      limit: '20',
      ...(submitted.value ? { query: submitted.value } : {}),
    })
    if (cursor) params.set('cursor', cursor)
    return (
      await api.request<AiModelList>(`/ai/models?${params}`, {
        schema: 'AiModelList',
        ...(props.workspaceId ? { workspaceId: props.workspaceId } : {}),
      })
    ).data
  },
})
const eligible = computed(() =>
  models.value.filter(
    (model) =>
      model.kind === props.kind &&
      (!props.requireTools ||
        ['text_input', 'text_output', 'tool_calling'].every((capability) =>
          model.capabilities.some((value) => value === capability)
        )) &&
      model.availability === 'available' &&
      !props.taken.includes(model.id)
  )
)
const queryId = useId(),
  selectId = useId()
const eligibleOptions = computed(() =>
  eligible.value.map((model) => ({
    label: `${model.displayName} · ${model.providerName}`,
    value: model.id,
  }))
)
const fullTitle = computed(() =>
  props.full ? translate('候选已到上限，移除一个后才能再添加') : undefined
)
// 没有可选项时说清是哪一种：查不到、都已经在候选里，还是这个范围根本没有可用模型。
const emptyText = computed(() =>
  props.requireTools && models.value.some((model) => !props.taken.includes(model.id))
    ? translate('authoring.tools')
    : models.value.length
      ? nextCursor.value
        ? translate('已读取的模型都在候选里，可以读取更多模型或调整查询。')
        : translate('可用的模型都已经在候选里。')
      : submitted.value
        ? translate('没有匹配的可用模型，请调整查询。')
        : translate('当前范围没有这类可用模型，请先配置供应商和模型。')
)
// 选中的模型不再可选（已经加进候选，或换了一批查询结果）：这次选择作废。
watch(eligible, (list) => {
  if (selected.value && !list.some((model) => model.id === selected.value)) selected.value = ''
})

function search() {
  if (busy.value) return
  submitted.value = query.value.trim()
  // 上一个查询的结果不留到新查询里：新查询读取失败时也不该还能选到它们。
  clear()
  void reload()
}
function searchOnEnter(event: KeyboardEvent | Event) {
  // 输入框在保存绑定顺序的表单里：回车一律不提交那张表单。输入法选字时的回车只是确认候选词，不发查询。
  event.preventDefault()
  if (!('isComposing' in event) || !event.isComposing) search()
}
function add() {
  const model = eligible.value.find((item) => item.id === selected.value)
  if (!model || props.full) return
  emit('add', model)
  selected.value = ''
}
onMounted(reload)
</script>
