<template>
  <section class="mt-6 space-y-4 border-t border-border pt-6" aria-labelledby="index-title">
    <header class="flex items-start justify-between gap-4">
      <div>
        <h3 id="index-title" class="text-base font-semibold text-foreground">
          {{ translate('knowledge.detail.vectorIndexes') }}
        </h3>
      </div>
      <Button variant="outline" size="sm" :disabled="reading || busy" @click="load">{{
        translate('knowledge.detail.refreshIndexes')
      }}</Button>
    </header>
    <Alert v-if="error || list.error" tone="error">{{ error || list.error }}</Alert>
    <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
    <p v-if="reading" class="text-sm text-muted-foreground" role="status">
      {{ translate('knowledge.detail.loadingIndexes') }}
    </p>
    <p v-else-if="followFailed" class="text-sm text-muted-foreground" role="status">
      {{ translate('knowledge.detail.indexProgressUnavailable') }}
    </p>
    <form v-if="canManage" class="flex flex-wrap items-end gap-4" @submit.prevent="rebuild">
      <FormField
        class="min-w-[300px] flex-1 space-y-1.5"
        :id="modelSelectId"
        :label="translate('knowledge.detail.embeddingBinding')"
      >
        <Select
          :id="modelSelectId"
          :model-value="modelId || undefined"
          :options="modelOptions"
          :placeholder="translate('knowledge.detail.selectEmbedding')"
          :disabled="busy || !!pending"
          class="w-full"
          @update:model-value="modelId = String($event ?? '')"
        />
      </FormField>
      <Button :disabled="busy || !!rebuildBlock" :title="rebuildBlock || undefined" type="submit">
        {{
          busy
            ? translate('knowledge.detail.verifying')
            : pending
              ? translate('knowledge.detail.verifyRebuild')
              : translate('knowledge.detail.rebuild')
        }}
      </Button>
    </form>
    <p
      v-if="canManage && !reading && !error && !list.error && !models.length"
      class="text-sm text-muted-foreground"
    >
      {{ translate('knowledge.detail.noEmbeddingBinding') }}
    </p>
    <Table v-if="list.items.length">
      <TableHeader>
        <TableRow>
          <TableHead class="min-w-[160px]">{{
            translate('knowledge.detail.generation')
          }}</TableHead>
          <TableHead class="min-w-[120px]">{{ translate('knowledge.detail.status') }}</TableHead>
          <TableHead class="min-w-[160px]">{{
            translate('knowledge.detail.spaceDimensions')
          }}</TableHead>
          <TableHead class="min-w-[120px]">{{ translate('knowledge.detail.chunks') }}</TableHead>
          <TableHead class="min-w-[220px]">{{
            translate('knowledge.detail.description')
          }}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="index in list.items" :key="index.id">
          <TableCell class="whitespace-nowrap font-medium">
            {{ index.generation
            }}{{
              index.generation === activeGeneration
                ? translate('knowledge.detail.currentlyActive')
                : ''
            }}
          </TableCell>
          <TableCell class="whitespace-nowrap">
            <Badge :tone="indexStateTones[index.state]">{{ states[index.state] }}</Badge>
          </TableCell>
          <TableCell class="whitespace-nowrap text-muted-foreground">
            {{
              translate('knowledge.detail.embeddingRevision', {
                dimensions: index.dimensions,
                revision: index.modelRevision,
              })
            }}
          </TableCell>
          <TableCell class="whitespace-nowrap tabular-nums">
            {{ index.completedChunkCount }} / {{ index.chunkCount }}
          </TableCell>
          <TableCell class="text-muted-foreground">
            {{
              index.failure?.message ??
              formatDateTime(index.activatedAt, translate('knowledge.detail.awaitingBuild'))
            }}
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
    <p v-else-if="!reading && !error && !list.error" class="text-sm text-muted-foreground">
      {{ translate('knowledge.detail.noIndexes') }}
    </p>
    <LoadMoreButton v-if="list.nextCursor" :disabled="reading" @click="more">
      {{ translate('knowledge.detail.moreIndexes') }}
    </LoadMoreButton>
  </section>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue'
import type {
  Accepted,
  AiFeature,
  AiModel,
  KnowledgeBase,
  KnowledgeIndex,
  KnowledgeIndexList,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge, { type BadgeTone } from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Select from '@/components/ui/Select.vue'
import Table from '@/components/ui/Table.vue'
import TableBody from '@/components/ui/TableBody.vue'
import TableCell from '@/components/ui/TableCell.vue'
import TableHead from '@/components/ui/TableHead.vue'
import TableHeader from '@/components/ui/TableHeader.vue'
import TableRow from '@/components/ui/TableRow.vue'
import { useSession } from '../identity/session'
import { api, isOutcomeUnknown, isAccessDenied } from '../shared/api'
import { useBackgroundPolling } from '../shared/background-polling'
import { useAppendList } from '../shared/cursor-list'
import { formatDateTime } from '../shared/format'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import type { KnowledgeCommand } from './knowledge-command-recovery'
import { usePendingCommand } from './use-pending-command'
type RebuildCommand = Extract<KnowledgeCommand, { kind: 'rebuild' }>
// shown：所在页签是否正在显示。没有打开过时不读取，离开后不再跟进构建进度。
const props = defineProps<{ knowledge: KnowledgeBase; canManage: boolean; shown: boolean }>()
const emit = defineEmits<{ locked: [boolean] }>()
const session = useSession(),
  models = ref<AiModel[]>([]),
  activeGeneration = ref<number | null>(null),
  modelId = ref(''),
  error = ref(''),
  notice = ref(''),
  // 正在读取索引第一页和可用模型。
  loading = ref(false),
  busy = ref(false),
  followFailed = ref(false)
const states: Record<KnowledgeIndex['state'], string> = {
  get building() {
    return translate('knowledge.detail.indexBuilding')
  },
  get ready() {
    return translate('knowledge.detail.ready')
  },
  get active() {
    return translate('knowledge.detail.active')
  },
  get failed() {
    return translate('knowledge.detail.failed')
  },
  get retired() {
    return translate('knowledge.detail.retired')
  },
}
const indexStateTones: Record<KnowledgeIndex['state'], BadgeTone> = {
  building: 'brand',
  ready: 'success',
  active: 'success',
  failed: 'danger',
  retired: 'neutral',
}
const modelSelectId = useId()
const modelOptions = computed(() =>
  models.value.map((model) => ({
    label: translate('knowledge.detail.indexDimensions', {
      dimensions: model.parameters.dimensions ?? '—',
      revision: model.revision,
    }),
    value: model.id,
  }))
)
const original = usePendingCommand<RebuildCommand>('rebuild', () => props.knowledge),
  pending = original.pending
watch(
  () => busy.value || !!pending.value,
  (locked) => emit('locked', locked),
  { immediate: true }
)
const ownerId = session.me?.user.id ?? ''
const options = () =>
  props.knowledge.workspaceId ? { workspaceId: props.knowledge.workspaceId } : {}
const denied = (failure: unknown) => isAccessDenied(failure)
let active = true,
  loaded = false,
  // 已经加载更多时，跟进只更新和补充条目，不能把列表截回第一页。
  appended = false,
  // 每次主动读取都会让在途的跟进作废，较早的快照不再写回。
  follows = 0,
  // 重建受理后，新代次要过一会儿才进入构建中，这段时间同样需要跟进。
  followUntil = 0
async function readPage(cursor: string | null) {
  return (
    await api.request<KnowledgeIndexList>(
      `/knowledge-bases/${props.knowledge.id}/indexes?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      { ...options(), schema: 'KnowledgeIndexList' }
    )
  ).data
}
const list = reactive(
  useAppendList<KnowledgeIndex>({
    canRead: () => active,
    key: (index) => index.id,
    get failureText() {
      return translate('knowledge.detail.indexReadFailed')
    },
    async read(cursor) {
      const page = await readPage(cursor)
      if (active) {
        activeGeneration.value = page.activeGeneration
        appended = !!cursor
      }
      return page
    },
    onFailure(failure) {
      if (denied(failure)) revoke()
    },
  })
)
const reading = computed(() => loading.value || list.busy)
// 重建按钮置灰时的原因；核对进行中由按钮文字说明。
const rebuildBlock = computed(() => {
  if (reading.value) return translate('knowledge.detail.loadingIndexesModels')
  if (pending.value) return ''
  if (!models.value.length) return translate('knowledge.detail.noEmbeddingModels')
  return modelId.value ? '' : translate('knowledge.detail.chooseEmbeddingFirst')
})
// 网络故障可保留上次快照，但权限拒绝后不能继续展示旧索引或模型操作。
function revoke() {
  list.items = []
  list.nextCursor = null
  activeGeneration.value = null
  appended = false
  models.value = []
  modelId.value = ''
}
const polling = useBackgroundPolling({
  nextDelay: () =>
    props.shown &&
    (Date.now() < followUntil || list.items.some((index) => index.state === 'building'))
      ? 5000
      : null,
  read: follow,
})
async function load() {
  if (reading.value) return
  loaded = true
  loading.value = true
  error.value = ''
  followFailed.value = false
  follows++
  // 重读后所选模型仍然可用时保留选择，不必每次刷新都重新选一遍。
  const selected = modelId.value
  try {
    await list.reload()
    if (list.error || !props.canManage || !active) return
    // 每次重核可用模型，读取失败不能继续提交旧权限或旧修订的模型。
    models.value = []
    modelId.value = ''
    const feature = (
      await api.request<AiFeature>('/ai/features/embedding', {
        ...options(),
        schema: 'AiFeature',
      })
    ).data
    const bound = await Promise.all(
      feature.bindings
        .filter((binding) => binding.availability === 'available')
        .map((binding) =>
          api.request<AiModel>(`/ai/models/${binding.modelId}`, {
            ...options(),
            schema: 'AiModel',
          })
        )
    )
    if (!active) return
    models.value = bound
      .map((response) => response.data)
      .filter(
        (model) =>
          model.kind === 'embedding' &&
          !!model.parameters.dimensions &&
          !!model.embeddingSpaceId &&
          model.availability === 'available'
      )
    if (models.value.some((model) => model.id === selected)) modelId.value = selected
  } catch (value) {
    if (active)
      error.value =
        value instanceof Error ? value.message : translate('knowledge.detail.indexReadFailed')
  } finally {
    loading.value = false
    polling.schedule()
  }
}
// 跟进构建进度：只重读索引第一页，不显示“正在读取”，也不动模型选择。
async function follow() {
  if (reading.value) return
  const current = ++follows
  try {
    const page = await readPage(null)
    if (!active || current !== follows) return
    if (appended) {
      const listed = new Set(list.items.map((index) => index.id)),
        fresh = new Map(page.items.map((index) => [index.id, index]))
      list.items = [
        ...page.items.filter((index) => !listed.has(index.id)),
        ...list.items.map((index) => fresh.get(index.id) ?? index),
      ]
    } else {
      list.items = page.items
      list.nextCursor = page.nextCursor
    }
    activeGeneration.value = page.activeGeneration
    followFailed.value = false
  } catch (failure) {
    if (!active || current !== follows) return
    if (denied(failure)) {
      revoke()
      error.value =
        failure instanceof Error ? failure.message : translate('knowledge.detail.indexDenied')
    } else followFailed.value = true
  }
}
function more() {
  if (reading.value) return
  follows++
  void list.more()
}
async function rebuild() {
  if (busy.value || !props.canManage || !ownerId) return
  busy.value = true
  error.value = ''
  try {
    let command = pending.value
    if (!command) {
      const selected = models.value.find((model) => model.id === modelId.value)
      if (!selected) return
      const current = await api.request<KnowledgeBase>(`/knowledge-bases/${props.knowledge.id}`, {
        ...options(),
        schema: 'KnowledgeBase',
      })
      if (!current.etag) throw new Error(translate('knowledge.detail.knowledgeRevisionMissing'))
      command = {
        version: 1,
        kind: 'rebuild',
        ownerId,
        knowledgeId: props.knowledge.id,
        workspaceId: props.knowledge.workspaceId,
        key: crypto.randomUUID(),
        etag: current.etag,
        body: {
          modelId: selected.id,
          modelRevision: selected.revision,
          expectedActiveGeneration: activeGeneration.value,
        },
      }
      // 发包前先存下请求身份；存不下就不发写请求，否则结果未知时无从核对。
      original.freeze(command)
    }
    await api.request<Accepted>(`/knowledge-bases/${props.knowledge.id}/index-rebuilds`, {
      ...options(),
      method: 'POST',
      body: command.body,
      etag: command.etag,
      idempotencyKey: command.key,
      schema: 'Accepted',
    })
    original.release()
    notice.value = translate('knowledge.detail.rebuildAccepted')
    // 受理后清掉所选模型，避免连点再发起一次。
    modelId.value = ''
    followUntil = Date.now() + 30_000
    await load()
  } catch (value) {
    // 服务器没有执行时放开原请求；结果未知时保留，等用户核对。
    if (!isOutcomeUnknown(value)) original.release()
    error.value =
      value instanceof Error ? value.message : translate('knowledge.detail.rebuildUnknown')
  } finally {
    busy.value = false
  }
}
onMounted(() => {
  // 待核对的重建请求会锁住资料工作区，所以不论页签是否显示都在挂载时恢复。
  try {
    original.restore(ownerId)
  } catch {
    // 损坏的记录无法再用来核对原请求，留着只会每次打开都失败。
    original.discard(ownerId)
    notice.value = translate('knowledge.detail.rebuildRecordDamaged')
  }
  if (props.shown) void load()
})
watch(
  () => props.shown,
  (shown) => {
    if (!shown) polling.stop()
    // 第一次打开页签时才读取；之后回来只接着跟进构建进度。
    else if (loaded) polling.resume()
    else void load()
  }
)
onBeforeUnmount(() => {
  active = false
})
</script>
