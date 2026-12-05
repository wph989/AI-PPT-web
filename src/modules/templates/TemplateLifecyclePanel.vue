<template>
  <section
    :aria-label="translate('templates.detail.lifecycleRegion')"
    class="space-y-3 border-b border-border py-4"
  >
    <h3 class="text-sm font-semibold text-foreground">
      {{ translate('templates.detail.management') }}
    </h3>

    <p v-if="!canManage" class="text-sm text-muted-foreground">
      {{ translate('templates.detail.readonlyManagement') }}
    </p>
    <div v-if="canManage" class="flex flex-wrap items-end gap-2.5 pt-1">
      <FormField
        :id="renameId"
        :label="translate('templates.detail.name')"
        class="min-w-[200px] max-w-xs flex-1"
      >
        <Input :id="renameId" v-model="renameDraft" maxlength="120" :disabled="!!lockReason" />
      </FormField>
      <Button
        variant="outline"
        size="sm"
        :disabled="!!renameReason"
        :title="renameReason || undefined"
        @click="start('rename')"
      >
        {{ translate('templates.detail.rename') }}
      </Button>
    </div>
    <div class="flex flex-wrap items-center gap-3 pt-1">
      <FormField
        :id="sharingId"
        :label="translate('templates.detail.sharing')"
        class="inline-flex items-center gap-2.5 whitespace-nowrap"
      >
        <Select
          :id="sharingId"
          v-model="sharing"
          :options="sharingOptions"
          :disabled="!!lockReason || !isOwner"
          :title="lockReason || (isOwner ? undefined : ownerOnly)"
          class="min-w-[160px]"
        />
      </FormField>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          :disabled="!!shareReason"
          :title="shareReason || undefined"
          @click="start('share')"
        >
          {{ translate('templates.detail.saveSharing') }}
        </Button>
        <LoadMoreButton
          v-if="session.workspaceCursor"
          :disabled="session.busy || busy || !!pending"
          @click="session.moreWorkspaces"
        >
          {{ translate('templates.detail.moreTeams') }}
        </LoadMoreButton>
        <Button
          variant="outline"
          size="sm"
          :disabled="!!deactivateReason"
          :title="deactivateReason || undefined"
          @click="start('deactivate')"
        >
          {{ translate('templates.detail.deactivate') }}
        </Button>
        <Button
          v-if="template.status === 'inactive'"
          variant="outline"
          size="sm"
          :disabled="!!activateReason"
          :title="activateReason || undefined"
          @click="start('activate')"
        >
          {{ translate('templates.detail.activate') }}
        </Button>
        <Button
          variant="outline"
          size="sm"
          :disabled="!!draftReason"
          :title="draftReason || undefined"
          @click="start('draft')"
        >
          {{ translate('templates.detail.newDraft') }}
        </Button>
        <template v-if="canManage">
          <template v-if="confirmingDelete">
            <Button
              variant="destructive"
              size="sm"
              :disabled="!!lockReason"
              @click="removeTemplate"
            >
              {{ translate('templates.detail.confirmDelete') }}
            </Button>
            <Button variant="outline" size="sm" :disabled="busy" @click="confirmingDelete = false">
              {{ translate('templates.detail.cancelDelete') }}
            </Button>
          </template>
          <Button
            v-else
            variant="ghost"
            size="sm"
            class="text-destructive hover:bg-destructive/10 hover:text-destructive"
            :disabled="!!lockReason"
            :title="lockReason || translate('templates.detail.deleteEffect')"
            @click="confirmingDelete = true"
          >
            {{ translate('templates.detail.delete') }}
          </Button>
        </template>
        <Button v-if="pending" variant="secondary" size="sm" :disabled="busy" @click="reconcile">
          {{ translate('templates.detail.verifyOperation') }}
        </Button>
      </div>
    </div>
    <Alert v-if="error" tone="error">{{ error }}</Alert>
    <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
  </section>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import type {
  Accepted,
  NewTemplateVersion,
  Template,
  TemplatePatch,
  TemplateSharingInput,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import { useSession } from '../identity/session'
import { api, isAccessDenied, isForbidden, isOutcomeUnknown } from '../shared/api'
import LoadMoreButton from '../ui/LoadMoreButton.vue'

/**
 * 模板本身的管理操作：改名、调整共享范围、停用、重新启用、删除、从发布版建立新草稿。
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
  deleted: [id: string]
  pending: [value: boolean]
  denied: []
}>()
const session = useSession(),
  ownerId = session.me?.user.id,
  sharingId = useId(),
  renameId = useId()
const sharing = ref(props.template.workspaceId ?? 'personal'),
  renameDraft = ref(props.template.name),
  confirmingDelete = ref(false),
  busy = ref(false),
  error = ref(''),
  notice = ref('')
watch(
  () => props.template.name,
  (value) => {
    renameDraft.value = value
  }
)
const sharingOptions = computed(() => [
  {
    get label() {
      return translate('templates.detail.personal')
    },
    value: 'personal',
  },
  ...session.workspaces.map((team) => ({ label: team.name, value: team.id })),
])
type Command = {
  kind: 'deactivate' | 'activate' | 'rename' | 'share' | 'draft'
  etag: string
  key: string
  body?: TemplateSharingInput | TemplatePatch | NewTemplateVersion
  /** 发出后结果不明：此后的拒绝不能证明原写入没有生效，保留原键继续核对。 */
  uncertain?: boolean
}
const pending = ref<Command | null>(null)
watch(
  () => busy.value || !!pending.value,
  (value) => emit('pending', value),
  { flush: 'sync' }
)

const ownerOnly = computed(() => translate('templates.detail.ownerOnly'))
const isOwner = computed(() => props.template.ownerId === ownerId)
/** 操作共同的置灰原因；空串表示可以操作。 */
const lockReason = computed(() => {
  if (!props.canManage) return translate('templates.detail.managePermission')
  if (pending.value) return translate('templates.detail.verifyOperationFirst')
  if (props.blocked) return translate('templates.detail.otherOperationPending')
  return busy.value ? translate('templates.detail.busy') : ''
})
const renameReason = computed(() => {
  if (lockReason.value) return lockReason.value
  const trimmed = renameDraft.value.trim()
  if (!trimmed) return translate('templates.detail.nameRequired')
  return trimmed === props.template.name ? translate('templates.detail.nameUnchanged') : ''
})
const shareReason = computed(() => {
  if (lockReason.value) return lockReason.value
  if (!isOwner.value) return ownerOnly.value
  return sharing.value === (props.template.workspaceId ?? 'personal')
    ? translate('templates.detail.sharingUnchanged')
    : ''
})
const deactivateReason = computed(
  () =>
    lockReason.value ||
    (props.template.status === 'inactive' ? translate('templates.detail.alreadyInactive') : '')
)
const activateReason = computed(
  () =>
    lockReason.value ||
    (props.template.status !== 'inactive' ? translate('templates.detail.alreadyActive') : '')
)
const draftReason = computed(
  () =>
    lockReason.value ||
    (props.template.publishedVersionId ? '' : translate('templates.detail.noPublishedVersion'))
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
  if (!response.etag) throw new Error(translate('templates.detail.missingRevision'))
  if (response.data.id !== props.template.id)
    throw new Error(translate('templates.detail.identityMismatch'))
  return response
}
async function perform() {
  const sent = pending.value
  if (!sent || !eligible()) return
  const suffix =
    sent.kind === 'draft'
      ? '/versions'
      : sent.kind === 'share'
        ? '/sharing'
        : sent.kind === 'deactivate'
          ? '/deactivation'
          : sent.kind === 'activate'
            ? '/activation'
            : ''
  const response = await api.request<Template | Accepted>(
    `/templates/${props.template.id}${suffix}`,
    {
      method: sent.kind === 'share' || sent.kind === 'rename' ? 'PATCH' : 'POST',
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
  notice.value =
    sent.kind === 'draft'
      ? translate('templates.detail.draftAccepted')
      : translate('templates.detail.operationSaved')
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
    error.value =
      failure instanceof Error ? failure.message : translate('templates.detail.operationUnknown')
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
  if (kind === 'rename' && renameReason.value) return
  await run(async () => {
    const current = await read()
    if (!eligible()) return
    if (kind === 'draft' && !current.data.publishedVersionId)
      throw new Error(translate('templates.detail.refreshPublished'))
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
        : kind === 'rename'
          ? { body: { name: renameDraft.value.trim() } as TemplatePatch }
          : kind === 'draft'
            ? { body: { sourceVersionId: current.data.publishedVersionId! } }
            : {}),
    }
    await perform()
  })
}
async function removeTemplate() {
  if (!eligible() || pending.value) return
  await run(async () => {
    const current = await read()
    if (!eligible()) return
    await api.request(`/templates/${props.template.id}`, {
      method: 'DELETE',
      etag: current.etag!,
      ...scope(),
    })
    if (!active) return
    confirmingDelete.value = false
    emit('deleted', props.template.id)
  })
}
async function reconcile() {
  await run(async () => {
    const sent = pending.value
    if (!sent) return
    // 建草稿重放原键；改名、改共享、停用和启用先读当前状态，避免结果未知时重复执行。
    if (sent.kind === 'draft') {
      await perform()
      return
    }
    let current
    try {
      current = await read()
    } catch (failure) {
      // 共享成功后原范围会拒绝读取；核对目标范围仍由服务器授权，不能把旧范围的拒绝误判为操作失败。
      if (sent.kind !== 'share' || !isForbidden(failure)) throw failure
      const target = sent.body as TemplateSharingInput | undefined
      current = await read(target?.workspaceId ?? null)
    }
    if (!eligible()) return
    const applied =
      sent.kind === 'deactivate'
        ? current.data.status === 'inactive'
        : sent.kind === 'activate'
          ? current.data.status !== 'inactive'
          : sent.kind === 'rename'
            ? current.data.name === (sent.body as TemplatePatch | undefined)?.name
            : current.data.visibility ===
                (sent.body as TemplateSharingInput | undefined)?.visibility &&
              current.data.workspaceId ===
                (sent.body as TemplateSharingInput | undefined)?.workspaceId
    if (applied) {
      pending.value = null
      emit('updated', current.data)
      notice.value = translate('templates.detail.operationVerified')
    } else if (current.etag === sent.etag) await perform()
    else {
      pending.value = null
      emit('updated', current.data)
      throw new Error(translate('templates.detail.operationConflict'))
    }
  })
}
onBeforeUnmount(() => {
  active = false
  // 共享成功会让模板离开当前范围，模板页的锁不能依赖已卸载实例的 finally 释放。
  emit('pending', false)
})
</script>
