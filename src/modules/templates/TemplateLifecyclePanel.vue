<template>
  <section aria-label="模板生命周期管理" class="lifecycle-panel">
    <h3>模板管理</h3>
    <p>停用会阻止新选择，已有文稿继续引用固定版本。</p>
    <p v-if="!canManage" class="muted">
      当前仅可查看模板，需要模板管理权限才能调整共享、停用或建立草稿。
    </p>
    <label
      >共享范围<select
        v-model="sharing"
        aria-label="共享范围"
        :disabled="busy || !!pending || blocked || !canManage || template.ownerId !== ownerId"
      >
        <option value="personal">个人</option>
        <option v-for="team in session.workspaces" :key="team.id" :value="team.id">
          {{ team.name }}
        </option>
      </select></label
    >
    <ElButton
      :disabled="busy || !!pending || blocked || !canManage || template.ownerId !== ownerId"
      @click="start('share')"
      native-type="button"
    >
      保存共享范围
    </ElButton>
    <LoadMoreButton
      v-if="session.workspaceCursor"
      :disabled="session.busy || busy || !!pending"
      @click="session.moreWorkspaces"
      native-type="button"
    >
      加载更多共享团队
    </LoadMoreButton>
    <ElButton
      :disabled="busy || !!pending || blocked || !canManage || template.status === 'inactive'"
      @click="start('deactivate')"
      native-type="button"
    >
      停用模板
    </ElButton>
    <ElButton
      :disabled="busy || !!pending || blocked || !canManage || !template.publishedVersionId"
      @click="start('draft')"
      native-type="button"
    >
      从发布版建立新草稿
    </ElButton>
    <ElButton v-if="pending" :disabled="busy" @click="reconcile" native-type="button"
      >核对原模板操作</ElButton
    >
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
  </section>
</template>
<script setup lang="ts">
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { ElButton } from 'element-plus'

import { onBeforeUnmount, ref, watch } from 'vue'
import type {
  Template,
  TemplateSharingInput,
  NewTemplateVersion,
  Accepted,
} from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
const props = defineProps<{
  template: Template
  canManage: boolean
  workspaceId?: string
  blocked?: boolean
}>()
const emit = defineEmits<{
  updated: [value: Template]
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
  uncertain?: boolean
}
const pending = ref<Command | null>(null)
watch(
  () => busy.value || !!pending.value,
  (value) => emit('pending', value),
  { flush: 'sync' }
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
    if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) emit('denied')
    if (
      failure instanceof ApiError &&
      failure.status < 500 &&
      ![408, 429].includes(failure.status) &&
      !pending.value?.uncertain
    ) {
      pending.value = null
    } else if (pending.value) pending.value.uncertain = true
    error.value = failure instanceof Error ? failure.message : '结果待确认，请核对原模板操作。'
  } finally {
    if (active) {
      busy.value = false
      // 先释放父级操作锁，再请求版本列表，否则父级会将草稿受理后的刷新当成并发操作拦下。
      if (versionsChanged) {
        versionsChanged = false
        emit('changed')
      }
    }
  }
}
async function start(kind: Command['kind']) {
  if (!eligible() || pending.value || (kind === 'share' && props.template.ownerId !== ownerId))
    return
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
    // 建草稿重放原键；CAS操作先读当前状态，避免结果未知时重复改共享或停用。
    if (sent.kind === 'draft') {
      await perform()
      return
    }
    const target = sent.body as TemplateSharingInput | undefined
    let current
    try {
      current = await read()
    } catch (failure) {
      // 共享成功后原范围会拒绝读取；核对目标范围仍由服务器授权，不能把旧范围403误判为操作失败。
      if (
        sent.kind !== 'share' ||
        !(failure instanceof ApiError) ||
        ![403, 404].includes(failure.status)
      )
        throw failure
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
  // 共享成功会移除当前工作区，父级锁不能依赖已卸载实例的finally释放。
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
