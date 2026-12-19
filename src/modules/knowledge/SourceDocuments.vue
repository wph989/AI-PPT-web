<template>
  <section
    class="min-w-0 space-y-5"
    aria-labelledby="sources-title"
    @keydown.esc.stop="handleEscape"
  >
    <!-- 知识库详情头部：内联关键指标、用此库起稿与设置入口 -->
    <header
      class="source-workspace-heading flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-start sm:justify-between"
    >
      <div class="min-w-0 flex-1 space-y-2.5 break-words">
        <div class="flex flex-wrap items-center gap-2.5">
          <component
            :is="standalone ? 'h1' : 'h2'"
            id="sources-title"
            ref="heading"
            tabindex="-1"
            class="m-0 text-lg font-semibold tracking-[-0.015em] text-foreground focus:not(:focus-visible):outline-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:rounded-sm"
          >
            {{
              masterDetail
                ? knowledge.name
                : translate('knowledge.detail.sourceWorkspaceTitle', { title: knowledge.name })
            }}
          </component>
          <Badge :tone="knowledge.visibility === 'private' ? 'neutral' : 'brand'" effect="soft">
            {{
              knowledge.visibility === 'private'
                ? translate('knowledge.detail.personal')
                : translate('knowledge.detail.teamShared')
            }}
          </Badge>
        </div>

        <p class="m-0 text-[13.5px] leading-relaxed text-muted-foreground">
          {{ knowledge.description || translate('knowledge.detail.noKnowledgeDescription') }}
        </p>

        <div
          class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground tabular-nums"
        >
          <span>
            <strong class="font-semibold text-foreground">{{ knowledge.documentCount }}</strong>
            {{ translate('knowledge.detail.documents') }}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {{ translate('knowledge.detail.enabledDocuments') }}：
            <strong class="font-semibold text-foreground">
              {{ knowledge.enabledDocumentCount ?? translate('knowledge.detail.countPending') }}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {{ translate('knowledge.detail.manageSourcesLabel')
            }}{{
              canBatchManage
                ? translate('knowledge.detail.canManage')
                : translate('knowledge.detail.readonlyOrDenied')
            }}
          </span>
        </div>
      </div>

      <div class="flex shrink-0 flex-wrap items-center gap-2">
        <slot name="compose" />
        <slot name="settings" />
        <Button
          v-if="!masterDetail"
          variant="outline"
          size="sm"
          :disabled="!!lockCause"
          :title="
            lockCause
              ? translate('knowledge.detail.resolveDocumentBlock', { reason: lockCause.text })
              : undefined
          "
          @click="close"
        >
          {{ translate('knowledge.detail.backToKnowledge') }}
        </Button>
      </div>
    </header>

    <!-- 3 页签切换 + 添加原件操作栏 -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <nav :aria-label="translate('knowledge.detail.knowledgeWorkspace')">
        <Tabs
          :model-value="activeTab"
          variant="pill"
          :items="workspaceTabItems"
          :aria-label="translate('knowledge.detail.knowledgeWorkspace')"
          @tab-change="activeTab = $event"
        />
      </nav>

      <Button
        v-if="activeTab === 'documents'"
        size="sm"
        aria-haspopup="dialog"
        :aria-label="translate('knowledge.detail.addDocumentPlus')"
        :disabled="!!addBlock"
        :title="addBlock || undefined"
        @click="openUpload($event)"
      >
        <Plus class="size-4" aria-hidden="true" />
        <span>{{ translate('knowledge.detail.addDocument') }}</span>
      </Button>
    </div>

    <Card class="source-workspace-content min-w-0 space-y-4 p-5">
      <Alert v-if="lockCause?.tab && lockCause.tab !== activeTab" tone="warning" role="status">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <span>{{
            translate('knowledge.detail.resolveDocumentBlock', { reason: lockCause.text })
          }}</span>
          <Button variant="outline" size="sm" @click="activeTab = lockCause?.tab || activeTab">
            {{ translate('knowledge.detail.openKnowledgeTab', { tab: lockCause.label }) }}
          </Button>
        </div>
      </Alert>
      <Alert v-if="error" tone="error">{{ error }}</Alert>

      <div v-show="activeTab === 'documents'" class="space-y-3">
        <Alert v-if="canRead && uploadRestriction" tone="info" role="status">
          {{ uploadRestriction }}
        </Alert>
        <Alert v-if="upload.recoveryError" tone="warning" role="alert">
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

      <!-- 上传窗口关着时，它的结果和待核对的请求留在页面上 -->
      <template v-if="!upload.open">
        <Alert v-if="upload.error" tone="error">{{ upload.error }}</Alert>
        <p v-if="upload.notice" class="text-sm text-muted-foreground" role="status">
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
    </Card>

    <!-- 右侧滑出原件版本与解析分块检查器：主文档列表始终保留在底层 -->
    <Sheet
      v-if="versionSource"
      :open="!!versionSource"
      :title="versionSource.title"
      :trigger="versionTrigger"
      close-on-outside
      class="max-w-[min(780px,calc(100vw-48px))]"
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
import { translate } from './messages'

import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { KnowledgeBase, SourceDocument } from '@aippt/protocol/types'
import { Plus } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Sheet from '@/components/ui/Sheet.vue'
import Tabs from '@/components/ui/Tabs.vue'
import { isAccessDenied } from '../shared/api'
import { managesResource } from '../shared/team-admin'
import { useSession } from '../identity/session'
import KnowledgeIndexes from './KnowledgeIndexes.vue'
import KnowledgeSearchTrial from './KnowledgeSearchTrial.vue'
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

const workspaceTabs = computed(() => [
  {
    value: 'documents',
    label: translate('knowledge.detail.documents'),
  },
  {
    value: 'search',
    label: translate('knowledge.detail.searchTest'),
  },
  {
    value: 'indexes',
    label: translate('knowledge.detail.indexesModels'),
  },
])
const workspaceTabItems = workspaceTabs

const session = useSession()
const ownerId = session.me?.user.id ?? ''
const activeTab = ref('documents'),
  heading = ref<HTMLElement>(),
  documents = ref<InstanceType<typeof SourceDocumentList>>(),
  versionSource = ref<SourceDocument | null>(null),
  readDenied = ref(false),
  error = ref(''),
  listLock = ref(''),
  searchLocked = ref(false),
  indexLocked = ref(false)
const uploadTrigger = shallowRef<HTMLElement | null>(null)
const versionTrigger = shallowRef<HTMLElement | null>(null)

const canRead = computed(
    () => session.me?.user.id === ownerId && props.actions.includes('source.read')
  ),
  canManage = computed(
    () =>
      canRead.value &&
      props.canManage &&
      ['source.manage', 'asset.create', 'asset.owner', 'asset.read'].every((action) =>
        props.actions.includes(action)
      )
  ),
  canBatchManage = computed(
    () => canRead.value && props.canManage && props.actions.includes('source.manage')
  ),
  canDownload = computed(() => canRead.value && props.actions.includes('asset.download'))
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
  if (!props.masterDetail) heading.value?.focus()
  void upload.recover()
})
onBeforeUnmount(() => emit('locked', false))
</script>
