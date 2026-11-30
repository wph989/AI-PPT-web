<template>
  <div class="feature-model-row">
    <label
      >查询候选模型<input
        v-model="query"
        maxlength="200"
        :disabled="busy"
        placeholder="模型名称或标识"
        @keydown.enter="searchOnEnter"
    /></label>
    <div class="editor-actions">
      <ElButton native-type="button" :disabled="busy" @click="search">查询模型</ElButton
      ><LoadMoreButton v-if="nextCursor" :disabled="busy" @click="more">
        读取更多模型
      </LoadMoreButton>
    </div>
  </div>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <div class="feature-model-row">
    <label
      >添加候选模型<select v-model="selected" :disabled="busy || full" :title="fullTitle">
        <option value="" disabled>选择当前范围可用模型</option>
        <option v-for="model in eligible" :key="model.id" :value="model.id">
          {{ model.displayName }} · {{ model.providerName }}
        </option>
      </select></label
    ><ElButton
      native-type="button"
      :disabled="!selected || full || busy"
      :title="fullTitle"
      @click="add"
    >
      添加到候选末尾
    </ElButton>
  </div>
  <p v-if="!eligible.length && !busy && !error" class="muted">{{ emptyText }}</p>
</template>
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ElButton } from 'element-plus'
import type { AiModel, AiModelList } from '@aippt/protocol/types'
import { api } from '../shared/api'
import { useAppendList } from '../shared/cursor-list'
import LoadMoreButton from '../ui/LoadMoreButton.vue'

/** 给功能挑候选模型：按名称查询当前范围里配置可用的模型，选一个加到候选末尾。 */
const props = defineProps<{
  /** 这项功能能用的模型种类。 */
  kind: AiModel['kind']
  workspaceId: string | null
  /** 已经在候选里的模型，不再列出。 */
  taken: readonly string[]
  /** 候选已经到上限。 */
  full: boolean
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
  failureText: '候选模型读取失败',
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
      model.availability === 'available' &&
      !props.taken.includes(model.id)
  )
)
const fullTitle = computed(() => (props.full ? '候选已到上限，移除一个后才能再添加' : undefined))
// 没有可选项时说清是哪一种：查不到、都已经在候选里，还是这个范围根本没有可用模型。
const emptyText = computed(() =>
  models.value.length
    ? nextCursor.value
      ? '已读取的模型都在候选里，可以读取更多模型或调整查询。'
      : '可用的模型都已经在候选里。'
    : submitted.value
      ? '没有匹配的可用模型，请调整查询。'
      : '当前范围没有这类可用模型，请先配置供应商和模型。'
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
function searchOnEnter(event: KeyboardEvent) {
  // 输入框在保存绑定顺序的表单里：回车一律不提交那张表单。输入法选字时的回车只是确认候选词，不发查询。
  event.preventDefault()
  if (!event.isComposing) search()
}
function add() {
  const model = eligible.value.find((item) => item.id === selected.value)
  if (!model || props.full) return
  emit('add', model)
  selected.value = ''
}
onMounted(reload)
</script>
<style scoped>
.feature-model-row {
  display: flex;
  align-items: end;
  gap: 12px;
  margin-top: 18px;
}
.feature-model-row > label {
  flex: 1;
  min-width: 0;
  margin-bottom: 0;
}
.feature-model-row > .editor-actions {
  margin: 0;
}
</style>
