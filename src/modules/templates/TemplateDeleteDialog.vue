<template>
  <Dialog
    class="w-[min(520px,calc(100vw-48px))]"
    labelledby="template-delete-title"
    :trigger="trigger"
    :aria-busy="busy"
    @dismiss="close"
  >
    <div class="space-y-4">
      <header class="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div class="min-w-0 space-y-1">
          <h2
            id="template-delete-title"
            tabindex="-1"
            class="text-lg font-semibold text-foreground focus:outline-none"
          >
            删除模板
          </h2>
          <p class="break-words text-sm font-medium text-foreground">{{ display.name }}</p>
        </div>
        <Button variant="outline" size="sm" :disabled="busy" @click="close">关闭</Button>
      </header>

      <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge :tone="templateStatusTones[display.status]">
          {{ templateStatusLabels[display.status] }}
        </Badge>
        <span>{{ display.visibility === 'private' ? '个人模板' : '团队共享模板' }}</span>
        <span v-if="current" class="tabular-nums">修订 {{ current.revision }}</span>
      </div>

      <p class="text-sm leading-relaxed text-muted-foreground">
        删除后该模板及其版本将从模板库移出，无法再用于新建或更换文稿模板；既有文稿已生成的页面不受影响。如有版本正在解析或验证，请等待结束后再删除。
      </p>

      <Alert v-if="!canManage" tone="warning" role="status">
        当前账号没有删除这个模板的权限，不能读取最新修订或执行删除。
      </Alert>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <p v-if="loadingStatus" class="text-sm text-muted-foreground" role="status">
        正在核对模板当前状态…
      </p>

      <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <Button variant="outline" size="sm" :disabled="busy || !canManage" @click="read">
          刷新状态
        </Button>
        <div class="flex flex-wrap items-center gap-2">
          <Button variant="outline" :disabled="busy" @click="close">取消</Button>
          <Button
            variant="destructive"
            :loading="deleting"
            :disabled="!!confirmBlock"
            :title="confirmBlock || undefined"
            @click="confirmDelete"
          >
            确认删除模板
          </Button>
        </div>
      </footer>
    </div>
  </Dialog>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Template } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { useSession } from '../identity/session'
import { ApiError, api, isAccessDenied } from '../shared/api'
import { templateStatusLabels, templateStatusTones } from './template-labels'

/**
 * 模板库目录的直接删除确认弹窗：
 * 先读当前模板状态与修订号，再用 If-Match 发起删除；
 * 出现 412 冲突时清空旧修订并提示用户刷新状态后再试，避免盲目覆盖。
 */
const props = defineProps<{
  template: Template
  workspaceId?: string
  canManage: boolean
  trigger?: HTMLElement | null
}>()

const emit = defineEmits<{
  close: []
  deleted: [id: string]
  denied: []
}>()

const session = useSession()
const ownerId = computed(() => session.me?.user.id ?? '')

const current = ref<Template | null>(null)
const etag = ref<string | null>(null)
const loadingStatus = ref(false)
const deleting = ref(false)
const error = ref('')

let alive = true
let epoch = 0

const busy = computed(() => loadingStatus.value || deleting.value)
const display = computed(() => current.value ?? props.template)

const confirmBlock = computed(() => {
  if (!props.canManage) return '需要模板管理权限才能删除'
  if (busy.value) return '正在处理，请稍候'
  if (!current.value || !etag.value) return '请先读取到模板最新状态'
  return ''
})

function valid(actor: string, generation: number) {
  return alive && actor === ownerId.value && generation === epoch && props.canManage
}

function requestScope() {
  return props.workspaceId ? { workspaceId: props.workspaceId } : {}
}

async function read() {
  if (busy.value || !props.canManage || !ownerId.value) return
  loadingStatus.value = true
  error.value = ''
  const actor = ownerId.value
  const generation = epoch
  try {
    const response = await api.request<Template>(`/templates/${props.template.id}`, {
      schema: 'Template',
      ...requestScope(),
    })
    if (!valid(actor, generation)) return
    if (response.data.id !== props.template.id)
      throw new Error('模板回执与当前目标不一致，请刷新后重试。')
    if (!response.etag) throw new Error('模板缺少修订回执，请刷新状态后重试。')
    current.value = response.data
    etag.value = response.etag
  } catch (failure) {
    if (!valid(actor, generation)) return
    current.value = null
    etag.value = null
    if (failure instanceof ApiError && failure.status === 404) {
      error.value = '模板已不存在或已被删除，请关闭窗口后刷新模板列表。'
      return
    }
    if (isAccessDenied(failure)) emit('denied')
    error.value = failure instanceof Error ? failure.message : '读取模板当前状态失败，请重试。'
  } finally {
    if (alive) loadingStatus.value = false
  }
}

async function confirmDelete() {
  if (busy.value || !props.canManage || !current.value || !etag.value || !ownerId.value) return
  deleting.value = true
  error.value = ''
  const actor = ownerId.value
  const generation = epoch
  try {
    await api.request(`/templates/${props.template.id}`, {
      method: 'DELETE',
      etag: etag.value,
      ...requestScope(),
    })
    if (!valid(actor, generation)) return
    emit('deleted', props.template.id)
  } catch (failure) {
    if (!valid(actor, generation)) return
    if (failure instanceof ApiError && failure.status === 412) {
      current.value = null
      etag.value = null
      error.value = '模板状态已被其他操作更新，请点击“刷新状态”核对后再删除。'
      return
    }
    if (failure instanceof ApiError && failure.status === 404) {
      current.value = null
      etag.value = null
      error.value = '模板已不存在或已被删除，请关闭窗口后刷新模板列表。'
      return
    }
    if (isAccessDenied(failure)) emit('denied')
    error.value = failure instanceof Error ? failure.message : '删除模板失败，请核对状态后重试。'
  } finally {
    if (alive) deleting.value = false
  }
}

function close() {
  if (!busy.value) emit('close')
}

watch(
  () => props.canManage,
  (allowed) => {
    epoch++
    current.value = null
    etag.value = null
    error.value = ''
    if (allowed) void read()
  }
)

watch(
  () => props.template.id,
  () => {
    epoch++
    current.value = null
    etag.value = null
    error.value = ''
    if (props.canManage) void read()
  }
)

watch(ownerId, () => {
  epoch++
  current.value = null
  etag.value = null
})

onMounted(() => {
  if (props.canManage) void read()
})

onBeforeUnmount(() => {
  alive = false
})
</script>
