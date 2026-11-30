<template>
  <section aria-label="模板生命周期管理" class="lifecycle-panel">
    <h3>模板管理</h3>
    <p>停用会阻止新选择，已有文稿继续引用固定版本。本页不提供重新启用的入口，请确认后再停用。</p>
    <p v-if="!canManage" class="muted">
      当前仅可查看模板，需要模板管理权限才能调整共享、停用或建立草稿。
    </p>
    <label
      >共享范围<select
        v-model="sharing"
        aria-label="共享范围"
        :disabled="!!lockReason || !isOwner"
        :title="lockReason || (isOwner ? undefined : ownerOnly)"
      >
        <option value="personal">个人</option>
        <option v-for="team in session.workspaces" :key="team.id" :value="team.id">
          {{ team.name }}
        </option>
      </select></label
    >
    <ElButton
      native-type="button"
      :disabled="!!shareReason"
      :title="shareReason || undefined"
      @click="start('share')"
    >
      保存共享范围
    </ElButton>
    <LoadMoreButton
      v-if="session.workspaceCursor"
      :disabled="session.busy || busy || !!pending"
      @click="session.moreWorkspaces"
    >
      加载更多共享团队
    </LoadMoreButton>
    <ElButton
      native-type="button"
      :disabled="!!deactivateReason"
      :title="deactivateReason || undefined"
      @click="start('deactivate')"
    >
      停用模板
    </ElButton>
    <ElButton
      native-type="button"
      :disabled="!!draftReason"
      :title="draftReason || undefined"
      @click="start('draft')"
    >
      从发布版建立新草稿
    </ElButton>
    <ElButton v-if="pending" native-type="button" :disabled="busy" @click="reconcile"
      >核对原模板操作</ElButton
    >
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
  </section>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElButton } from 'element-plus'
import type {
  Accepted,
  NewTemplateVersion,
  Template,
  TemplateSharingInput,
} from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api, isAccessDenied, isForbidden, isOutcomeUnknown } from '../shared/api'
import LoadMoreButton from '../ui/LoadMoreButton.vue'

/**
 * 模板本身的管理操作：调整共享范围、停用、从发布版建立新草稿。
 * 写入带修订号和幂等键；结果不明时保留原请求，先读当前状态核对，不重复改共享或停用。
 */
const props = defineProps<{
  template: Template
  canManage: boolean
  workspaceId?: string
  /** 版本或目录信息里还有未完成的操作。 */
  blocked?: boolean
}>()
const emit = defineEmits<{
  updated: [value: Template]
  /** 模板的版本有变化（新草稿已受理），版本列表需要重读。 */
  changed: []
  pending: [value: boolean]
  denied: []
}>()
const session = useSession(),
  ownerId = session.me?.user.id
const sharing = ref(props.template.workspaceId ?? 'personal'),
  busy = ref(false),
  error = ref(''),
  notice = ref('')
type Command = {
  kind: 'deactivate' | 'share' | 'draft'
  etag: string
  key: string
  body?: TemplateSharingInput | NewTemplateVersion
  /** 发出后结果不明：此后的拒绝不能证明原写入没有生效，保留原键继续核对。 */
  uncertain?: boolean
}
const pending = ref<Command | null>(null)
watch(
  () => busy.value || !!pending.value,
  (value) => emit('pending', value),
  { flush: 'sync' }
)

const ownerOnly = '只有模板创建者可以调整共享范围'
const isOwner = computed(() => props.template.ownerId === ownerId)
/** 三项操作共同的置灰原因；空串表示可以操作。 */
const lockReason = computed(() => {
  if (!props.canManage) return '需要模板管理权限'
  if (pending.value) return '上次模板操作的结果待核对，请先核对'
  if (props.blocked) return '版本或目录信息里还有未完成的操作，处理完后才能调整'
  return busy.value ? '正在处理，请稍候' : ''
})
const shareReason = computed(() => {
  if (lockReason.value) return lockReason.value
  if (!isOwner.value) return ownerOnly
  return sharing.value === (props.template.workspaceId ?? 'personal') ? '共享范围没有变化' : ''
})
const deactivateReason = computed(
  () => lockReason.value || (props.template.status === 'inactive' ? '模板已停用' : '')
)
const draftReason = computed(
  () => lockReason.value || (props.template.publishedVersionId ? '' : '模板还没有发布版')
)

let active = true,
  versionsChanged = false
const eligible = () =>
  active && props.canManage && !props.blocked && session.me?.user.id === ownerId
const scope = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})
async function read(workspaceId: string | null | undefined = props.workspaceId) {
  const response = await api.request<Template>(`/templates/${props.template.id}`, {
    schema: 'Template',
    ...(workspaceId ? { workspaceId } : {}),
  })
  if (!response.etag) throw new Error('模板缺少修订回执，请重新读取。')
  if (response.data.id !== props.template.id) throw new Error('模板回执身份不一致，请重新读取。')
  return response
}
async function perform() {
  const sent = pending.value
  if (!sent || !eligible()) return
  const path =
    sent.kind === 'draft' ? 'versions' : sent.kind === 'share' ? 'sharing' : 'deactivation'
  const response = await api.request<Template | Accepted>(
    `/templates/${props.template.id}/${path}`,
    {
      method: sent.kind === 'share' ? 'PATCH' : 'POST',
      etag: sent.etag,
      idempotencyKey: sent.key,
      ...(sent.body ? { body: sent.body } : {}),
      schema: sent.kind === 'draft' ? 'Accepted' : 'Template',
      ...scope(),
    }
  )
  if (!active) return
  pending.value = null
  if (sent.kind !== 'draft') emit('updated', response.data as Template)
  else versionsChanged = true
  notice.value = sent.kind === 'draft' ? '新草稿已受理，请刷新版本查看。' : '模板管理操作已保存。'
}
async function run(action: () => Promise<void>) {
  if (busy.value || !eligible()) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await action()
  } catch (failure) {
    if (!active) return
    if (isAccessDenied(failure)) emit('denied')
    // 超时、限流、服务端错误和断网都不能证明原写入没有生效；此前已经结果不明的请求同样保留。
    if (pending.value?.uncertain || isOutcomeUnknown(failure)) {
      if (pending.value) pending.value.uncertain = true
    } else pending.value = null
    error.value = failure instanceof Error ? failure.message : '结果待确认，请核对原模板操作。'
  } finally {
    if (active) {
      busy.value = false
      // 先释放模板页的操作锁，再通知重读版本列表。
      if (versionsChanged) {
        versionsChanged = false
        emit('changed')
      }
    }
  }
}
async function start(kind: Command['kind']) {
  if (!eligible() || pending.value) return
  if (kind === 'share' && shareReason.value) return
  await run(async () => {
    const current = await read()
    if (!eligible()) return
    if (kind === 'draft' && !current.data.publishedVersionId)
      throw new Error('当前模板没有发布版，请刷新版本后核对。')
    pending.value = {
      kind,
      etag: current.etag!,
      key: crypto.randomUUID(),
      ...(kind === 'share'
        ? {
            body: {
              visibility: sharing.value === 'personal' ? 'private' : 'workspace',
              workspaceId: sharing.value === 'personal' ? null : sharing.value,
            } as TemplateSharingInput,
          }
        : kind === 'draft'
          ? { body: { sourceVersionId: current.data.publishedVersionId! } }
          : {}),
    }
    await perform()
  })
}
async function reconcile() {
  await run(async () => {
    const sent = pending.value
    if (!sent) return
    // 建草稿重放原键；改共享和停用先读当前状态，避免结果未知时重复执行。
    if (sent.kind === 'draft') {
      await perform()
      return
    }
    const target = sent.body as TemplateSharingInput | undefined
    let current
    try {
      current = await read()
    } catch (failure) {
      // 共享成功后原范围会拒绝读取；核对目标范围仍由服务器授权，不能把旧范围的拒绝误判为操作失败。
      if (sent.kind !== 'share' || !isForbidden(failure)) throw failure
      current = await read(target?.workspaceId ?? null)
    }
    if (!eligible()) return
    if (
      sent.kind === 'deactivate'
        ? current.data.status === 'inactive'
        : current.data.visibility === target?.visibility &&
          current.data.workspaceId === target?.workspaceId
    ) {
      pending.value = null
      emit('updated', current.data)
      notice.value = '已核对模板操作结果。'
    } else if (current.etag === sent.etag) await perform()
    else {
      pending.value = null
      emit('updated', current.data)
      throw new Error('模板已由其他操作更新，请核对后重新操作。')
    }
  })
}
onBeforeUnmount(() => {
  active = false
  // 共享成功会让模板离开当前范围，模板页的锁不能依赖已卸载实例的 finally 释放。
  emit('pending', false)
})
</script>
<style scoped>
.lifecycle-panel {
  padding: 16px 0;
  border-bottom: 1px solid #dbe3f1;
}
label {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  margin-right: 12px;
  /* 全局表单下拉默认铺满容器，这里按内容展示，避免共享范围标签被挤成两行。 */
  white-space: nowrap;
}
label select {
  width: auto;
  min-width: 140px;
}
button {
  margin: 8px 8px 8px 0;
}
</style>
