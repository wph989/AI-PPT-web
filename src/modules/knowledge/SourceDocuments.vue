<template>
  <section
    class="min-w-0 space-y-4"
    aria-labelledby="sources-title"
    @keydown.esc.stop="handleEscape"
  >
    <h2 id="sources-title" ref="heading" tabindex="-1" class="sr-only">
      {{ knowledge.name }}
    </h2>

    <!-- 页签栏 + 上传原件主操作 -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-3">
        <nav
          class="inline-flex items-center rounded-lg border border-border bg-secondary/60 p-0.5"
          :aria-label="translate('knowledge.detail.knowledgeWorkspace')"
        >
          <button
            v-for="tabItem in workspaceTabItems"
            :key="tabItem.value"
            type="button"
            :aria-pressed="activeTab === tabItem.value"
            :class="[
              'h-7 cursor-pointer rounded-md px-3 text-[12px] font-medium transition-colors',
              activeTab === tabItem.value
                ? 'bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="activeTab = tabItem.value"
          >
            {{ tabItem.label }}
          </button>
        </nav>

        <span class="text-[12px] text-muted-foreground tabular-nums">
          {{ knowledge.documentCount }} {{ translate('knowledge.detail.documents') }}
          ·
          {{ translate('knowledge.detail.enabledDocuments') }}
          {{ knowledge.enabledDocumentCount ?? '—' }}
        </span>
      </div>

      <Button
        v-if="activeTab === 'documents'"
        size="sm"
        aria-haspopup="dialog"
        :aria-label="translate('knowledge.detail.addDocumentPlus')"
        :disabled="!!addBlock"
        :title="addBlock || undefined"
        @click="openUpload($event)"
      >
        <Plus class="size-3.5" aria-hidden="true" />
        <span>{{ translate('knowledge.detail.addDocument') }}</span>
      </Button>
    </div>

    <Alert
      v-if="lockCause?.tab && lockCause.tab !== activeTab"
      tone="warning"
      role="status"
      class="my-0"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <span>{{
          translate('knowledge.detail.resolveDocumentBlock', { reason: lockCause.text })
        }}</span>
        <Button variant="outline" size="sm" @click="activeTab = lockCause?.tab || activeTab">
          {{ translate('knowledge.detail.openKnowledgeTab', { tab: lockCause.label }) }}
        </Button>
      </div>
    </Alert>
    <Alert v-if="error" tone="error" class="my-0">{{ error }}</Alert>

    <div v-show="activeTab === 'documents'" class="space-y-3">
      <Alert v-if="canRead && uploadRestriction" tone="info" role="status" class="my-0">
        {{ uploadRestriction }}
      </Alert>
      <Alert v-if="upload.recoveryError" tone="warning" role="alert" class="my-0">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <span>{{ upload.recoveryError }}</span>
          <Button
            variant="outline"
            size="sm"
            :disabled="upload.recovering"
            @click="upload.recover()"
          >
            {{ translate('knowledge.detail.reloadUploadRecord') }}
          </Button>
        </div>
      </Alert>
    </div>

    <template v-if="!upload.open">
      <Alert v-if="upload.error" tone="error" class="my-0">{{ upload.error }}</Alert>
      <p v-if="upload.notice" class="text-[13px] text-muted-foreground" role="status">
        {{ upload.notice }}
      </p>
      <SourceUploadUnknown
        v-if="upload.unknown"
        :upload="upload"
        :restriction="uploadRestriction"
      />
    </template>

    <SourceDocumentList
      v-show="activeTab === 'documents'"
      ref="documents"
      :knowledge="knowledge"
      :actions="actions"
      :can-read="canRead"
      :read-denied="readDenied"
      :can-manage-sources="canBatchManage"
      :can-upload="canManage"
      :replace-block="replaceBlock"
      :lock-reason="outsideLock"
      @locked="listLock = $event"
      @changed="emit('changed')"
      @loaded="loaded"
      @failed="failed"
      @replace="replace"
      @versions="showVersions"
      @renamed="renamed"
    />

    <div v-show="activeTab === 'search'">
      <KnowledgeSearchTrial
        v-if="!readDenied"
        :knowledge="knowledge"
        :actions="actions"
        :shown="activeTab === 'search'"
        @locked="searchLocked = $event"
      />
    </div>

    <div v-show="activeTab === 'indexes'">
      <KnowledgeIndexes
        v-if="!readDenied"
        :knowledge="knowledge"
        :can-manage="canManageIndex"
        :shown="activeTab === 'indexes'"
        @locked="indexLocked = $event"
      />
    </div>

    <SourceUploadDialog
      v-if="upload.open"
      :upload="upload"
      :trigger="uploadTrigger"
      :restriction="uploadRestriction"
      :can-read-task="actions.includes('task.read')"
    />

    <Sheet
      v-if="versionSource"
      :open="!!versionSource"
      :title="versionSource.title"
      :trigger="versionTrigger"
      close-on-outside
      class="max-w-[min(860px,calc(100vw-48px))]"
      @dismiss="closeVersions"
    >
      <SourceVersions
        :key="versionSource.id"
        :source="versionSource"
        :workspace-id="knowledge.workspaceId"
        :can-read="canRead"
        :can-download="canDownload"
        :can-manage="canBatchManage"
        @close="closeVersions"
        @changed="
          () => {
            void documents?.reload()
            emit('changed')
          }
        "
        @failed="versionsFailed"
      />
    </Sheet>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { KnowledgeBase, SourceDocument } from '@aippt/protocol/types'
import { Plus } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Sheet from '@/components/ui/Sheet.vue'
import { useSession } from '../identity/session'
import { isAccessDenied } from '../shared/api'
import { managesResource } from '../shared/team-admin'
import KnowledgeIndexes from './KnowledgeIndexes.vue'
import KnowledgeSearchTrial from './KnowledgeSearchTrial.vue'
import { translate } from './messages'
import SourceDocumentList from './SourceDocumentList.vue'
import SourceUploadDialog from './SourceUploadDialog.vue'
import SourceUploadUnknown from './SourceUploadUnknown.vue'
import SourceVersions from './SourceVersions.vue'
import { useSourceUpload } from './use-source-upload'

const props = defineProps<{
  knowledge: KnowledgeBase
  actions: string[]
  canManage: boolean
  standalone?: boolean
  masterDetail?: boolean
}>()
const emit = defineEmits<{ close: []; changed: []; locked: [boolean] }>()

const workspaceTabItems = computed(() => [
  { value: 'documents', label: translate('knowledge.detail.documents') },
  { value: 'search', label: translate('knowledge.detail.searchTest') },
  { value: 'indexes', label: translate('knowledge.detail.indexesModels') },
])

const session = useSession()
const ownerId = session.me?.user.id ?? ''
const activeTab = ref('documents')
const heading = ref<HTMLElement>()
const documents = ref<InstanceType<typeof SourceDocumentList>>()
const versionSource = ref<SourceDocument | null>(null)
const readDenied = ref(false)
const error = ref('')
const listLock = ref('')
const searchLocked = ref(false)
const indexLocked = ref(false)
const uploadTrigger = shallowRef<HTMLElement | null>(null)
const versionTrigger = shallowRef<HTMLElement | null>(null)

const canRead = computed(
  () => session.me?.user.id === ownerId && props.actions.includes('source.read')
)
const canManage = computed(
  () =>
    canRead.value &&
    props.canManage &&
    ['source.manage', 'asset.create', 'asset.owner', 'asset.read'].every((action) =>
      props.actions.includes(action)
    )
)
const canBatchManage = computed(
  () => canRead.value && props.canManage && props.actions.includes('source.manage')
)
const canDownload = computed(() => canRead.value && props.actions.includes('asset.download'))
const canManageIndex = computed(
  () =>
    props.actions.includes('knowledge.manage') &&
    props.actions.includes('source.read') &&
    props.actions.includes('asset.read') &&
    managesResource(props.knowledge, props.actions, session.me?.user.id)
)
const uploadRestriction = computed(() =>
  !canBatchManage.value
    ? translate('knowledge.detail.readonlySources')
    : !canManage.value
      ? translate('knowledge.detail.uploadPermissionHint')
      : ''
)
const upload = useSourceUpload({
  knowledge: () => props.knowledge,
  canManage: () => canManage.value,
  async accepted() {
    emit('changed')
    await documents.value?.reload()
  },
  failed,
})

const lockCause = computed(() => {
  const held = (text: string, tab = '', label = '') => ({ text, tab, label })
  if (upload.unknown) return held(translate('knowledge.detail.previousUploadUnknown'))
  if (upload.busy) return held(translate('knowledge.detail.uploadBusy'))
  if (listLock.value)
    return held(listLock.value, 'documents', translate('knowledge.detail.documents'))
  if (indexLocked.value)
    return held(
      translate('knowledge.detail.rebuildUnsettled'),
      'indexes',
      translate('knowledge.detail.indexesModels')
    )
  return searchLocked.value
    ? held(
        translate('knowledge.detail.searchUnsettled'),
        'search',
        translate('knowledge.detail.searchTest')
      )
    : null
})
const outsideLock = computed(() =>
  lockCause.value && lockCause.value.tab !== 'documents' ? lockCause.value.text : ''
)
watch(
  () => !!lockCause.value,
  (locked) => emit('locked', locked),
  { immediate: true, flush: 'sync' }
)
const addBlock = computed(() => {
  if (!canManage.value) return uploadRestriction.value
  if (upload.unknown) return ''
  return (
    upload.startBlock() ||
    (lockCause.value
      ? translate('knowledge.detail.resolveUploadBlock', { reason: lockCause.value.text })
      : '')
  )
})
const replaceBlock = computed(() => {
  if (!canManage.value) return uploadRestriction.value
  return upload.unknown ? translate('knowledge.detail.verifyUploadFirst') : upload.startBlock()
})
const denied = (failure: unknown) => isAccessDenied(failure)
function failed(failure: unknown) {
  if (!denied(failure)) return
  readDenied.value = true
  versionSource.value = null
  documents.value?.clear()
}
function versionsFailed(failure: unknown) {
  if (!denied(failure)) return
  failed(failure)
  error.value =
    failure instanceof Error ? failure.message : translate('knowledge.detail.sourceOperationFailed')
}
function loaded() {
  readDenied.value = false
  error.value = ''
}
watch(
  canRead,
  (allowed) => {
    if (allowed) return
    versionSource.value = null
    upload.revoke()
    readDenied.value = true
  },
  { flush: 'sync' }
)
function openUpload(event: Event) {
  uploadTrigger.value = event.currentTarget as HTMLElement
  upload.show()
}
function replace(item: SourceDocument, trigger: HTMLElement) {
  uploadTrigger.value = trigger
  upload.replace(item)
}
watch(
  () => upload.open,
  async (open) => {
    if (open) {
      activeTab.value = 'documents'
      return
    }
    await nextTick()
    if (document.activeElement === document.body) heading.value?.focus()
  }
)
function showVersions(item: SourceDocument, trigger: HTMLElement) {
  if (!canRead.value) return
  versionTrigger.value = trigger
  versionSource.value = item
}
async function closeVersions() {
  const trigger = versionTrigger.value
  versionSource.value = null
  await nextTick()
  if (trigger?.isConnected) trigger.focus()
  else heading.value?.focus()
}
function renamed(item: SourceDocument) {
  if (versionSource.value?.id === item.id) versionSource.value = item
}
function close() {
  if (!lockCause.value) emit('close')
}
function handleEscape(event: KeyboardEvent) {
  const target = event.target instanceof Element ? event.target : null
  if (
    target?.closest('dialog[open], [role="dialog"]') ||
    target?.closest('input, textarea, select, [contenteditable="true"]')
  )
    return
  if (versionSource.value) {
    void closeVersions()
    return
  }
  close()
}
onMounted(() => {
  void upload.recover()
})
onBeforeUnmount(() => emit('locked', false))
</script>
