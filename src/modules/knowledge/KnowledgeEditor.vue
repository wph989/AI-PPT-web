<template>
  <component
    :is="knowledgeId ? Sheet : Dialog"
    labelledby="knowledge-editor-title"
    :aria-busy="busy"
    :close-disabled="busy || unknown"
    :close-on-outside="false"
    @dismiss="close"
  >
    <div class="space-y-5">
      <header class="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <DialogTitle
            as="h2"
            id="knowledge-editor-title"
            tabindex="-1"
            class="text-lg font-semibold text-foreground focus:outline-none"
          >
            {{
              knowledgeId
                ? translate('knowledge.detail.knowledgeDetails')
                : translate('knowledge.detail.newKnowledge')
            }}
          </DialogTitle>
          <p class="mt-0.5 text-xs text-muted-foreground">
            {{
              workspaceId
                ? translate('knowledge.detail.teamResources')
                : translate('knowledge.detail.personalResources')
            }}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          :disabled="busy || unknown"
          :title="unknown ? translate('knowledge.detail.verifyBeforeClose') : undefined"
          @click="close"
        >
          {{ translate('knowledge.detail.close') }}
        </Button>
      </header>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
      <Alert v-if="readonlyNote" tone="info">{{ readonlyNote }}</Alert>
      <Alert v-if="discarding" tone="warning" class="space-y-2.5">
        <p>{{ translate('knowledge.detail.discardWarning') }}</p>
        <div class="flex flex-wrap items-center gap-2">
          <Button size="sm" @click="discarding = false">{{
            translate('knowledge.detail.keepEditing')
          }}</Button>
          <Button variant="outline" size="sm" :disabled="busy || unknown" @click="discardAndClose">
            {{ translate('knowledge.detail.discardClose') }}
          </Button>
        </div>
      </Alert>
      <form class="space-y-4" @submit.prevent="save">
        <FormField :id="nameId" :label="translate('knowledge.detail.knowledgeName')">
          <Input
            :id="nameId"
            v-model="draft.name"
            maxlength="120"
            required
            :disabled="busy || unknown || !canManage"
          />
        </FormField>
        <FormField :id="descId" :label="translate('knowledge.detail.knowledgeDescription')">
          <Textarea
            :id="descId"
            v-model="draft.description"
            :rows="5"
            maxlength="2000"
            :disabled="busy || unknown || !canManage"
          />
        </FormField>
        <div v-if="knowledgeId && canManage" class="space-y-1.5">
          <FormField :id="scopeId" :label="translate('knowledge.detail.sharing')">
            <div class="flex flex-wrap items-center gap-2">
              <Select
                :id="scopeId"
                v-model="draft.scope"
                :options="scopeOptions"
                :disabled="busy || unknown"
                class="min-w-[200px] flex-1"
              />
              <LoadMoreButton
                v-if="session.workspaceCursor"
                :disabled="session.busy || busy || unknown"
                @click="session.moreWorkspaces"
              >
                {{ translate('knowledge.detail.moreTeams') }}
              </LoadMoreButton>
            </div>
          </FormField>
          <p class="text-xs text-muted-foreground">
            {{
              canReturnToPersonal
                ? translate('knowledge.detail.ownerSharingHint')
                : translate('knowledge.detail.teamSharingHint')
            }}
          </p>
        </div>
        <p v-if="current" class="break-words text-xs text-muted-foreground">
          {{
            translate('knowledge.detail.editorResource', {
              id: current.id,
              revision: current.revision,
              count: current.documentCount,
            })
          }}
        </p>
        <Alert v-if="conflict" tone="warning">
          {{
            needsRefresh
              ? translate('knowledge.detail.conflictNeedsRefresh')
              : translate('knowledge.detail.serverName', { name: current?.name ?? '' })
          }}
        </Alert>
        <div class="flex flex-wrap items-center gap-2.5 pt-2">
          <Button
            v-if="canManage"
            :disabled="busy || !!saveBlock"
            :title="saveBlock || undefined"
            type="submit"
          >
            {{
              knowledgeId
                ? translate('knowledge.detail.saveKnowledge')
                : translate('knowledge.detail.createKnowledge')
            }}
          </Button>
          <Button v-if="knowledgeId || unknown" variant="outline" :disabled="busy" @click="recover">
            {{
              unknown
                ? translate('knowledge.detail.verifyKnowledgeSave')
                : translate('knowledge.detail.reloadKeepDraft')
            }}
          </Button>
        </div>
      </form>
    </div>
  </component>
</template>
<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { translate } from './messages'

import { computed, onMounted, onBeforeUnmount, reactive, ref, useId, watch } from 'vue'
import type { KnowledgeBase, KnowledgeInput, KnowledgePatch } from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import FormField from '@/components/ui/FormField.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import Sheet from '@/components/ui/Sheet.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Textarea from '@/components/ui/Textarea.vue'
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import { api, ApiError, isForbidden, isOutcomeUnknown, isAccessDenied } from '../shared/api'
import { managesResource } from '../shared/team-admin'
import { useSession } from '../identity/session'
import {
  readKnowledgeCreation,
  saveKnowledgeCreation,
  removeKnowledgeCreation,
  type KnowledgeCreation,
} from './knowledge-create-recovery'
const props = defineProps<{
  knowledgeId: string | null
  workspaceId: string | null
  actions: string[]
}>()
const emit = defineEmits<{ close: []; changed: [] }>()
const session = useSession(),
  nameId = useId(),
  descId = useId(),
  scopeId = useId(),
  current = ref<KnowledgeBase | null>(null),
  etag = ref<string | null>(null),
  busy = ref(false),
  unknown = ref(false),
  conflict = ref(false),
  error = ref(''),
  notice = ref('')
const draft = reactive({ name: '', description: '', scope: props.workspaceId ?? 'personal' })
const baseline = ref(''),
  discarding = ref(false),
  needsRefresh = ref(false)
const ownerId = session.me?.user.id ?? ''
const canReturnToPersonal = computed(
  () =>
    !current.value || current.value.ownerId === ownerId || current.value.visibility === 'private'
)
const scopeOptions = computed(() => [
  ...(canReturnToPersonal.value
    ? [
        {
          get label() {
            return translate('knowledge.detail.personalDocuments')
          },
          value: 'personal',
        },
      ]
    : []),
  ...session.workspaces.map((team) => ({
    label: translate('knowledge.detail.teamName', { name: team.name }),
    value: team.id,
  })),
  ...(current.value?.workspaceId &&
  !session.workspaces.some((team) => team.id === current.value?.workspaceId)
    ? [
        {
          label: translate('knowledge.detail.teamId', {
            id: current.value.workspaceId.slice(0, 8),
          }),
          value: current.value.workspaceId,
        },
      ]
    : []),
])
const draftSnapshot = () =>
  JSON.stringify({
    name: draft.name.trim(),
    description: draft.description.trim(),
    scope: draft.scope,
  })
baseline.value = draftSnapshot()
let active = true
let initialized = false
let creation: KnowledgeCreation | null = null
const accessLost = ref(false)
const valid = () =>
  active &&
  session.me?.user.id === ownerId &&
  (!props.knowledgeId || props.actions.includes('knowledge.read'))
const canManage = computed(
  () =>
    valid() &&
    !accessLost.value &&
    (props.knowledgeId
      ? props.actions.includes('knowledge.manage') &&
        !!current.value &&
        managesResource(current.value, props.actions, session.me?.user.id)
      : props.actions.includes('knowledge.create'))
)
// 表单只读时的原因；账号或权限中途变化另有错误提示。
const readonlyNote = computed(() => {
  if (canManage.value || accessLost.value) return ''
  if (!props.knowledgeId) return translate('knowledge.detail.createKnowledgeDenied')
  return current.value ? translate('knowledge.detail.readonlyKnowledge') : ''
})
// 保存按钮置灰时的原因。
const saveBlock = computed(() => {
  if (unknown.value) return translate('knowledge.detail.verifySaveFirst')
  return needsRefresh.value || (props.knowledgeId && !etag.value)
    ? translate('knowledge.detail.loadKnowledgeFirst')
    : ''
})
const options = () => (props.workspaceId ? { workspaceId: props.workspaceId } : {})
let sent:
  | { kind: 'create'; body: KnowledgeInput; key: string }
  | { kind: 'patch'; body: KnowledgePatch; etag: string }
  | null = null
function close() {
  if (busy.value || unknown.value) return
  if (canManage.value && draftSnapshot() !== baseline.value) discarding.value = true
  else emit('close')
}
function discardAndClose() {
  // 放弃草稿不能绕过在途或未知保存的核对保护，事件处理与按钮状态保持一致。
  if (busy.value || unknown.value) return
  emit('close')
}
watch(
  () => [session.me?.user.id, props.actions.join(',')],
  () => {
    if (!valid()) {
      current.value = null
      etag.value = null
      Object.assign(draft, { name: '', description: '' })
      sent = null
      creation = null
      unknown.value = false
      discarding.value = false
      accessLost.value = true
      error.value = translate('knowledge.detail.knowledgeAccessChanged')
    }
  },
  { flush: 'sync' }
)
function matches(value: KnowledgeBase) {
  return (
    value.name === sent?.body.name &&
    (sent?.body.description === undefined || value.description === sent.body.description) &&
    (sent?.body.visibility === undefined || value.visibility === sent.body.visibility) &&
    (sent?.body.workspaceId === undefined || value.workspaceId === sent.body.workspaceId)
  )
}
function handleFailure(failure: unknown) {
  if (isAccessDenied(failure)) {
    current.value = null
    etag.value = null
    Object.assign(draft, { name: '', description: '', scope: props.workspaceId ?? 'personal' })
    initialized = false
    accessLost.value = true
    conflict.value = false
    if (!creation) sent = null
    unknown.value = !!creation
  }
  error.value =
    failure instanceof Error ? failure.message : translate('knowledge.detail.readKnowledgeFailed')
}
async function read(scopeWorkspaceId: string | null | undefined = props.workspaceId) {
  const result = await api.request<KnowledgeBase>(`/knowledge-bases/${props.knowledgeId}`, {
    schema: 'KnowledgeBase',
    ...(scopeWorkspaceId ? { workspaceId: scopeWorkspaceId } : {}),
  })
  if (!valid()) throw new Error(translate('knowledge.detail.accountChanged'))
  if (result.data.id !== props.knowledgeId || result.data.workspaceId !== scopeWorkspaceId)
    throw new Error(translate('knowledge.detail.knowledgeIdentityMismatch'))
  current.value = result.data
  accessLost.value = false
  etag.value = result.etag
  // 第一次成功读取必须初始化完整字段；之后才保留用户已有的草稿。
  if (!initialized) {
    Object.assign(draft, {
      name: result.data.name,
      description: result.data.description ?? '',
      scope: result.data.workspaceId ?? 'personal',
    })
    initialized = true
    baseline.value = draftSnapshot()
  }
  return result.data
}
async function perform() {
  if (!sent || !valid() || !canManage.value) return
  if (creation) saveKnowledgeCreation(creation)
  const result =
    sent.kind === 'create'
      ? await api.request<KnowledgeBase>('/knowledge-bases', {
          method: 'POST',
          body: sent.body,
          idempotencyKey: sent.key,
          schema: 'KnowledgeBase',
          ...options(),
        })
      : await api.request<KnowledgeBase>(`/knowledge-bases/${props.knowledgeId}`, {
          method: 'PATCH',
          body: sent.body,
          etag: sent.etag,
          schema: 'KnowledgeBase',
          ...options(),
        })
  if (!valid()) return
  if (creation) removeKnowledgeCreation(creation)
  creation = null
  current.value = result.data
  etag.value = result.etag
  unknown.value = false
  sent = null
  const migrated = result.data.workspaceId !== props.workspaceId
  Object.assign(draft, {
    name: result.data.name,
    description: result.data.description ?? '',
    scope: result.data.workspaceId ?? 'personal',
  })
  baseline.value = draftSnapshot()
  conflict.value = false
  needsRefresh.value = false
  discarding.value = false
  emit('changed')
  notice.value = migrated
    ? translate('knowledge.detail.knowledgeScopeMoved')
    : translate('knowledge.detail.knowledgeSaved')
  if (!props.knowledgeId || migrated) emit('close')
}
async function save() {
  if (busy.value || unknown.value || needsRefresh.value || !canManage.value || !valid()) return
  error.value = ''
  notice.value = ''
  conflict.value = false
  if (!draft.name.trim()) {
    error.value = translate('knowledge.detail.knowledgeNameRequired')
    return
  }
  if (props.knowledgeId && current.value?.description && !draft.description.trim()) {
    error.value = translate('knowledge.detail.descriptionRequired')
    return
  }
  // 协议中的说明可省略，但提供时不能为空；空白创建不能保存成无法恢复的非法请求。
  const description = draft.description.trim()
  const currentScope = current.value?.workspaceId ?? 'personal'
  const scopeChanged = !!props.knowledgeId && draft.scope !== currentScope
  sent = props.knowledgeId
    ? {
        kind: 'patch',
        body: {
          name: draft.name.trim(),
          ...(description ? { description } : {}),
          ...(scopeChanged
            ? {
                visibility: draft.scope === 'personal' ? 'private' : 'workspace',
                workspaceId: draft.scope === 'personal' ? null : draft.scope,
              }
            : {}),
        },
        etag: etag.value!,
      }
    : {
        kind: 'create',
        body: {
          name: draft.name.trim(),
          ...(description ? { description } : {}),
          visibility: props.workspaceId ? 'workspace' : 'private',
          workspaceId: props.workspaceId,
        },
        key: crypto.randomUUID(),
      }
  discarding.value = false
  busy.value = true
  try {
    // 创建请求在 perform 里先落盘再发出，这里只冻结它的正文和原键。
    if (sent.kind === 'create')
      creation = { ownerId, workspaceId: props.workspaceId, body: sent.body, key: sent.key }
    await perform()
  } catch (failure) {
    if (!valid()) return
    // 超时无法证明服务端未受理；保留原正文和原键，刷新后仍核对同一次创建。
    unknown.value = isOutcomeUnknown(failure)
    conflict.value = failure instanceof ApiError && failure.status === 412
    needsRefresh.value = conflict.value
    if (!unknown.value && creation) {
      removeKnowledgeCreation(creation)
      creation = null
    }
    error.value = unknown.value
      ? translate('knowledge.detail.knowledgeSaveUnknown')
      : failure instanceof Error
        ? failure.message
        : translate('knowledge.detail.saveFailed')
    if (isAccessDenied(failure)) handleFailure(failure)
    // 版本冲突后直接读回当前版本，草稿保留；读到了就能比较后再保存，读不到再由用户手动读取。
    if (conflict.value && props.knowledgeId) {
      try {
        await read()
        needsRefresh.value = false
      } catch (readFailure) {
        if (isAccessDenied(readFailure)) handleFailure(readFailure)
      }
    }
  } finally {
    busy.value = false
  }
}
async function recover() {
  if (busy.value || !valid()) return
  busy.value = true
  error.value = ''
  try {
    if (unknown.value && sent?.kind === 'create') {
      await perform()
      return
    }
    let value: KnowledgeBase
    try {
      value = await read()
    } catch (failure) {
      if (sent?.kind !== 'patch' || sent.body.workspaceId === undefined || !isForbidden(failure))
        throw failure
      value = await read(sent.body.workspaceId)
    }
    needsRefresh.value = false
    if (unknown.value && sent?.kind === 'patch') {
      if (matches(value)) {
        unknown.value = false
        sent = null
        baseline.value = draftSnapshot()
        emit('changed')
        notice.value = translate('knowledge.detail.knowledgeSaveVerified')
        if (value.workspaceId !== props.workspaceId) emit('close')
      } else if (etag.value === sent.etag) {
        unknown.value = false
        sent = null
        notice.value = translate('knowledge.detail.saveNotApplied')
      } else {
        unknown.value = false
        conflict.value = true
        sent = null
        notice.value = translate('knowledge.detail.knowledgeConflict')
      }
    } else {
      notice.value = translate('knowledge.detail.knowledgeLoadedDraftKept')
    }
  } catch (failure) {
    handleFailure(failure)
    if (current.value && isOutcomeUnknown(failure))
      error.value += translate('knowledge.detail.staleKnowledge')
  } finally {
    busy.value = false
  }
}
onMounted(async () => {
  if (props.knowledgeId) {
    busy.value = true
    try {
      await read()
    } catch (failure) {
      handleFailure(failure)
    } finally {
      busy.value = false
    }
  } else {
    try {
      creation = readKnowledgeCreation(ownerId, props.workspaceId)
      if (creation) {
        sent = { kind: 'create', body: creation.body, key: creation.key }
        Object.assign(draft, creation.body)
        unknown.value = true
        notice.value = translate('knowledge.detail.creationRestored')
      }
    } catch (failure) {
      unknown.value = true
      handleFailure(failure)
    }
  }
})
onBeforeUnmount(() => {
  active = false
})
</script>
