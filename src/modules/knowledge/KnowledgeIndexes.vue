<template>
  <section class="index-panel" aria-labelledby="index-title">
    <header class="index-heading">
      <div>
        <h3 id="index-title">向量索引</h3>
        <p class="muted">完整重建成功后切换有效代次；失败时保留当前索引。</p>
      </div>
      <ElButton :disabled="loading || busy" @click="load" native-type="button">刷新索引</ElButton>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="loading" class="muted" role="status">正在读取索引与可用模型…</p>
    <form v-if="canManage" class="index-form" @submit.prevent="rebuild">
      <label
        >Embedding 功能绑定模型<select v-model="modelId" :disabled="busy || !!pending">
          <option value="">选择固定向量模型</option>
          <option v-for="model in models" :key="model.id" :value="model.id">
            {{ model.displayName }} · {{ model.parameters.dimensions }} 维 · 修订
            {{ model.revision }}
          </option>
        </select></label
      >
      <ElButton
        class="primary"
        :disabled="busy || loading || (!pending && !modelId)"
        native-type="submit"
        type="primary"
      >
        {{ busy ? '正在核对…' : pending ? '核对原重建请求' : '完整重建索引' }}
      </ElButton>
    </form>
    <p v-if="canManage && !loading && !error && !models.length" class="muted">
      尚无固定维度的可用 Embedding 功能绑定。可在模型与功能设置中配置。
    </p>
    <ResourceTable v-if="indexes.length" class="design-table" :data="indexes"
      ><UiTableColumn0 min-width="200"
        ><template #header>代次</template
        ><template #default="{ row: index }">
          {{ index.generation }}{{ index.generation === activeGeneration ? '（当前有效）' : '' }}
        </template></UiTableColumn0
      ><UiTableColumn0 min-width="160"
        ><template #header>状态</template
        ><template #default="{ row: index }">{{ states[index.state] }}</template></UiTableColumn0
      ><UiTableColumn0 min-width="160"
        ><template #header>空间与维度</template
        ><template #default="{ row: index }"
          >{{ index.dimensions }} 维 · 模型修订 {{ index.modelRevision }}</template
        ></UiTableColumn0
      ><UiTableColumn0 min-width="160"
        ><template #header>片段</template
        ><template #default="{ row: index }"
          >{{ index.completedChunkCount }} / {{ index.chunkCount }}</template
        ></UiTableColumn0
      ><UiTableColumn0 min-width="240"
        ><template #header>说明</template
        ><template #default="{ row: index }">
          {{
            index.failure?.message ??
            (index.activatedAt
              ? new Date(index.activatedAt).toLocaleString('zh-CN')
              : '等待完整构建')
          }}
        </template></UiTableColumn0
      ><template #empty><span class="table-empty-placeholder" /></template
    ></ResourceTable>
    <p v-else-if="!loading && !error" class="muted">暂无索引，检索会明确降级为中文词法召回。</p>
    <LoadMoreButton v-if="nextCursor" :disabled="loading" @click="more" native-type="button"
      >加载更多索引</LoadMoreButton
    >
  </section>
</template>
<script setup lang="ts">
import { recoverySession } from '../shared/recovery-storage'

import LoadMoreButton from '../ui/LoadMoreButton.vue'
import ResourceTable from '../ui/ResourceTable.vue'
import { ElTableColumn, ElButton } from 'element-plus'

import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type {
  Accepted,
  AiFeature,
  AiModel,
  KnowledgeBase,
  KnowledgeIndex,
  KnowledgeIndexList,
  KnowledgeRebuildInput,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
const props = defineProps<{ knowledge: KnowledgeBase; canManage: boolean }>()
const emit = defineEmits<{ locked: [boolean] }>()
const session = useSession(),
  indexes = ref<KnowledgeIndex[]>([]),
  models = ref<AiModel[]>([]),
  activeGeneration = ref<number | null>(null),
  nextCursor = ref<string | null>(null),
  modelId = ref(''),
  error = ref(''),
  notice = ref(''),
  loading = ref(false),
  busy = ref(false)
const states: Record<KnowledgeIndex['state'], string> = {
  building: '构建中',
  ready: '就绪',
  active: '有效',
  failed: '失败',
  retired: '已退役',
}
const pending = ref<{ body: KnowledgeRebuildInput; key: string; etag: string } | null>(null)
watch(
  () => busy.value || !!pending.value,
  (locked) => emit('locked', locked),
  { immediate: true }
)
const storageKey = `aippt:index-rebuild:${session.me?.user.id}:${props.knowledge.id}`
const options = () =>
  props.knowledge.workspaceId ? { workspaceId: props.knowledge.workspaceId } : {}
let active = true,
  timer: ReturnType<typeof setTimeout> | undefined
function persist() {
  if (pending.value) recoverySession.setItem(storageKey, JSON.stringify(pending.value))
  else recoverySession.removeItem(storageKey)
}
async function readIndexes(cursor?: string) {
  try {
    const response = (
      await api.request<KnowledgeIndexList>(
        `/knowledge-bases/${props.knowledge.id}/indexes?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
        { ...options(), schema: 'KnowledgeIndexList' }
      )
    ).data
    if (!active) return
    indexes.value = cursor ? [...indexes.value, ...response.items] : response.items
    activeGeneration.value = response.activeGeneration
    nextCursor.value = response.nextCursor
  } catch (failure) {
    // 网络故障可保留上次快照，但权限拒绝后不能继续展示旧索引或模型操作。
    if (active && failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
      indexes.value = []
      activeGeneration.value = null
      nextCursor.value = null
      models.value = []
      modelId.value = ''
    }
    throw failure
  }
}
async function load() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    await readIndexes()
    if (props.canManage) {
      // 每次重核可用模型，读取失败不能继续提交旧权限或旧修订的模型。
      models.value = []
      modelId.value = ''
      const feature = (
        await api.request<AiFeature>('/ai/features/embedding', {
          ...options(),
          schema: 'AiFeature',
        })
      ).data
      const available: AiModel[] = []
      for (const binding of feature.bindings.filter(
        (value) => value.availability === 'available'
      )) {
        const model = (
          await api.request<AiModel>(`/ai/models/${binding.modelId}`, {
            ...options(),
            schema: 'AiModel',
          })
        ).data
        if (
          model.kind === 'embedding' &&
          model.parameters.dimensions &&
          model.embeddingSpaceId &&
          model.availability === 'available'
        )
          available.push(model)
      }
      if (active) models.value = available
    }
  } catch (value) {
    if (active) error.value = value instanceof Error ? value.message : '索引读取失败'
  } finally {
    loading.value = false
    if (active && indexes.value.some((index) => index.state === 'building')) {
      clearTimeout(timer)
      timer = setTimeout(() => void load(), 5000)
    }
  }
}
async function more() {
  if (nextCursor.value && !loading.value) {
    loading.value = true
    try {
      await readIndexes(nextCursor.value)
    } catch (value) {
      error.value = value instanceof Error ? value.message : '索引读取失败'
    } finally {
      loading.value = false
    }
  }
}
async function rebuild() {
  if (busy.value || !props.canManage) return
  busy.value = true
  error.value = ''
  try {
    if (!pending.value) {
      const selected = models.value.find((model) => model.id === modelId.value)
      if (!selected) return
      const current = await api.request<KnowledgeBase>(`/knowledge-bases/${props.knowledge.id}`, {
        ...options(),
        schema: 'KnowledgeBase',
      })
      if (!current.etag) throw new Error('知识库缺少修订回执')
      pending.value = {
        body: {
          modelId: selected.id,
          modelRevision: selected.revision,
          expectedActiveGeneration: activeGeneration.value,
        },
        key: crypto.randomUUID(),
        etag: current.etag,
      }
      persist()
    }
    const command = pending.value
    await api.request<Accepted>(`/knowledge-bases/${props.knowledge.id}/index-rebuilds`, {
      ...options(),
      method: 'POST',
      body: command.body,
      etag: command.etag,
      idempotencyKey: command.key,
      schema: 'Accepted',
    })
    pending.value = null
    persist()
    notice.value = '索引重建已受理，可在任务与队列查看进度。'
    await load()
    clearTimeout(timer)
    timer = setTimeout(() => void load(), 5000)
  } catch (value) {
    if (value instanceof ApiError && value.status < 500 && ![408, 429].includes(value.status)) {
      pending.value = null
      persist()
    }
    error.value = value instanceof Error ? value.message : '索引重建未确认'
  } finally {
    busy.value = false
  }
}
onMounted(() => {
  try {
    const saved = JSON.parse(recoverySession.getItem(storageKey) ?? 'null') as typeof pending.value
    if (saved && !publicValidator.check('KnowledgeRebuildInput', saved.body).length)
      pending.value = saved
  } catch {
    error.value = '原重建记录恢复失败'
  }
  void load()
})
onBeforeUnmount(() => {
  active = false
  clearTimeout(timer)
})
const uiTableRows0 = () => indexes.value
type UiTableRow0 = ReturnType<typeof uiTableRows0>[number]
// 列组件独立于表格推导类型，显式绑定协议行类型才能保留单元格的严格检查。
const UiTableColumn0 = ElTableColumn<UiTableRow0>
</script>
<style scoped>
.index-panel {
  margin-top: 28px;
  border-top: 1px solid #e1e8f0;
  padding-top: 24px;
}
.index-heading {
  display: flex;
  justify-content: space-between;
  gap: 20px;
  align-items: flex-start;
}
.index-heading h3 {
  margin: 0;
  font-size: 21px;
}
.index-form {
  display: flex;
  gap: 16px;
  align-items: flex-end;
  margin: 20px 0;
}
.index-form label {
  display: grid;
  gap: 8px;
  flex: 1;
}
.index-form select {
  min-height: 44px;
  width: 100%;
}
</style>
