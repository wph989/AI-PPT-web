<template>
  <section
    class="image-search-panel mt-5 space-y-4 border-t border-border pt-5"
    aria-labelledby="image-search-heading"
  >
    <div>
      <h3 id="image-search-heading" class="text-sm font-semibold text-foreground">
        {{ translate('knowledge.detail.findImages') }}
      </h3>
    </div>
    <p v-if="!allowed" class="text-sm text-muted-foreground" role="status">
      {{ translate('knowledge.detail.imageSearchDenied') }}
    </p>
    <template v-else>
      <Alert
        v-if="!policy.policy.imageSearch && !policy.policy.knowledgeBaseImages"
        tone="warning"
        role="status"
      >
        {{ translate('knowledge.detail.enableImageSources') }}
      </Alert>
      <form class="flex flex-col gap-3" @submit.prevent="search">
        <FormField
          class="space-y-1.5"
          :id="queryInputId"
          :label="translate('knowledge.detail.imageQuery')"
        >
          <Input
            :id="queryInputId"
            v-model="query"
            maxlength="2000"
            :disabled="busy || !!command"
            :placeholder="translate('knowledge.detail.imageQueryPlaceholder')"
          />
        </FormField>
        <div>
          <Button
            size="sm"
            type="submit"
            :disabled="!!searchReason"
            :title="searchReason || undefined"
          >
            {{ translate('knowledge.detail.searchImages') }}
          </Button>
        </div>
      </form>
      <p v-if="busy" class="text-sm text-muted-foreground" role="status">
        {{ translate('knowledge.detail.processingImage') }}
      </p>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
      <div v-if="command" class="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" :disabled="busy" @click="reconcile">
          {{
            command.accepted
              ? translate('knowledge.detail.refreshImage')
              : translate('knowledge.detail.verifyImageRequest')
          }}
        </Button>
        <Button
          v-if="
            command.kind === 'search' && result && !['queued', 'running'].includes(result.status)
          "
          variant="outline"
          size="sm"
          :disabled="busy"
          @click="resetSearch"
        >
          {{ translate('knowledge.detail.searchAgain') }}
        </Button>
        <Button
          v-if="selection && ['preparing', 'ready'].includes(selection.state)"
          variant="outline"
          size="sm"
          :disabled="busy || !canEdit"
          @click="cancelSelection"
        >
          {{ translate('knowledge.detail.cancelSelection') }}
        </Button>
      </div>
      <template v-if="result">
        <FormField
          class="space-y-1.5"
          id="image-purpose"
          :label="translate('knowledge.detail.imagePurpose')"
        >
          <Select
            id="image-purpose"
            v-model="purpose"
            :options="purposeOptions"
            :disabled="busy || command?.kind === 'selection' || !canEdit"
            class="w-full"
          />
        </FormField>
        <Alert v-for="warning in result.warnings" :key="warning" tone="warning">
          {{ warning }}
        </Alert>
        <Alert v-if="result.failure" tone="error">{{ result.failure.message }}</Alert>
        <p v-if="result.outcome === 'empty'" class="text-sm text-muted-foreground" role="status">
          {{ translate('knowledge.detail.noImages') }}
        </p>
        <p
          v-if="['queued', 'running'].includes(result.status)"
          class="text-sm text-muted-foreground"
          role="status"
        >
          {{ translate('knowledge.detail.imageSearchPending') }}
        </p>
        <ol class="space-y-3">
          <li
            v-for="hit in result.hits.filter((item) => item.kind === 'image')"
            :key="hit.id"
            class="space-y-2.5 rounded-xl border border-border bg-card p-4 break-words text-sm shadow-[0_1px_4px_rgba(15,23,42,0.04)]"
          >
            <div
              v-if="externalLink(hit.url)"
              class="aspect-video w-full overflow-hidden rounded-lg border border-border bg-card flex items-center justify-center"
            >
              <img
                v-if="!failedThumbs.has(hit.id)"
                :src="externalLink(hit.url)"
                :alt="hit.title"
                loading="lazy"
                decoding="async"
                referrerpolicy="no-referrer"
                class="h-full w-full object-cover"
                @error="markThumbFailed(hit.id)"
              />
              <ImageOff v-else class="size-6 text-muted-foreground" aria-hidden="true" />
            </div>
            <strong class="block font-semibold text-foreground">{{ hit.title }}</strong>
            <p class="text-foreground">{{ hit.excerpt }}</p>
            <p class="text-xs text-muted-foreground">
              {{ translate('knowledge.detail.licenseLabel')
              }}{{ licenseNames[hit.licenseStatus] }} ·
              {{
                hit.licenseSnapshot?.licenseId || translate('knowledge.detail.licenseUnspecified')
              }}
            </p>
            <p v-if="hit.licenseSnapshot" class="text-xs text-muted-foreground">
              {{ hit.licenseSnapshot.text }}<br />{{ translate('knowledge.detail.attribution')
              }}{{ hit.licenseSnapshot.credit || translate('knowledge.detail.sourceNotProvided') }}
            </p>
            <div>
              <a
                v-if="externalLink(hit.licenseSnapshot?.sourcePageUrl)"
                :href="externalLink(hit.licenseSnapshot?.sourcePageUrl)"
                target="_blank"
                rel="noopener noreferrer"
                class="text-xs font-medium text-primary hover:underline"
              >
                {{ translate('knowledge.detail.viewLicense') }}
              </a>
            </div>
            <div>
              <Button
                variant="outline"
                size="sm"
                :disabled="!!selectReason(hit)"
                :title="selectReason(hit) || undefined"
                @click="select(hit)"
              >
                {{ translate('knowledge.detail.prepareImage') }}
              </Button>
            </div>
          </li>
        </ol>
      </template>
      <article
        v-if="selection"
        class="space-y-3 rounded-xl border border-border bg-card p-4 break-words text-sm shadow-[0_1px_4px_rgba(15,23,42,0.04)]"
      >
        <div
          v-if="selectedThumbUrl && !failedThumbs.has(selection.hitId)"
          class="aspect-video w-full overflow-hidden rounded-lg border border-border bg-card"
        >
          <img
            :src="selectedThumbUrl"
            :alt="selectedHit?.title || selectionNames[selection.state]"
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
            class="h-full w-full object-cover"
            @error="markThumbFailed(selection?.hitId)"
          />
        </div>
        <strong class="block font-semibold text-foreground">{{
          selectionNames[selection.state]
        }}</strong>
        <Alert v-if="selection.failure" tone="error">{{ selection.failure.message }}</Alert>
        <p class="text-xs text-muted-foreground">
          {{ translate('knowledge.detail.licenseLabel')
          }}{{ licenseNames[selection.licenseSnapshot.status] }}。
        </p>
        <p v-if="selection.state === 'ready'" class="text-xs text-foreground">
          {{
            translate('knowledge.detail.selectionExpires', {
              date: formatDateTime(selection.expiresAt),
            })
          }}
        </p>
        <template v-if="selection.state === 'ready' && !command?.application">
          <div class="space-y-1.5">
            <label for="image-target-page" class="block text-xs font-medium text-muted-foreground">
              {{
                replacing
                  ? translate('knowledge.detail.replacePage')
                  : translate('knowledge.detail.insertPage')
              }}
            </label>
            <Select
              id="image-target-page"
              :model-value="targetPage || undefined"
              :options="targetPageOptions"
              :placeholder="translate('knowledge.detail.selectPage')"
              :disabled="busy || !canEdit"
              class="w-full"
              @update:model-value="targetPage = String($event ?? '')"
            />
          </div>
          <template v-if="replacing">
            <FormField
              class="space-y-1.5"
              id="image-target-element"
              :label="translate('knowledge.detail.replacementImage')"
            >
              <Select
                id="image-target-element"
                :model-value="targetElement || undefined"
                :options="targetElementOptions"
                :placeholder="translate('knowledge.detail.selectImage')"
                :disabled="busy || !canEdit"
                class="w-full"
                @update:model-value="targetElement = String($event ?? '')"
              />
            </FormField>
            <p class="text-xs text-muted-foreground">
              {{ translate('knowledge.detail.replacementGeometry') }}
            </p>
            <p
              v-if="targetPage && !targetImages.length"
              class="text-xs text-muted-foreground"
              role="status"
            >
              {{ translate('knowledge.detail.noReplaceableImage') }}
            </p>
          </template>
          <FormField
            class="space-y-1.5"
            :id="altTextId"
            :label="translate('knowledge.detail.altText')"
          >
            <Input
              :id="altTextId"
              v-model="altText"
              maxlength="2000"
              :disabled="busy || !canEdit"
            />
          </FormField>
          <p
            v-if="targetModel && !targetModel.slideOrder.length"
            class="text-xs text-muted-foreground"
          >
            {{ translate('knowledge.detail.noPages') }}
          </p>
          <Button
            variant="outline"
            size="sm"
            :disabled="busy || !canEdit"
            @click="run(loadTargets)"
          >
            {{ translate('knowledge.detail.refresh')
            }}{{
              replacing
                ? translate('knowledge.detail.replace')
                : translate('knowledge.detail.insert')
            }}{{ translate('knowledge.detail.page') }}
          </Button>
        </template>

        <div class="flex flex-wrap items-center gap-2 pt-1">
          <Button
            v-if="selection.assetId && ['ready', 'applied'].includes(selection.state)"
            variant="outline"
            size="sm"
            :disabled="busy || !canDownload"
            :title="canDownload ? undefined : translate('knowledge.detail.downloadPermission')"
            @click="download"
          >
            {{ translate('knowledge.detail.downloadImage') }}
          </Button>
          <Button
            v-if="selection.state === 'ready' || applying"
            size="sm"
            :disabled="!!applyReason"
            :title="applyReason || undefined"
            @click="apply"
          >
            {{
              command?.application
                ? replacing
                  ? translate('knowledge.detail.verifyReplacement')
                  : translate('knowledge.detail.verifyInsertion')
                : replacing
                  ? translate('knowledge.detail.replaceSelected')
                  : translate('knowledge.detail.insertSelected')
            }}
          </Button>
          <Button
            v-if="['applied', 'cancelled', 'failed', 'stale'].includes(selection.state)"
            variant="outline"
            size="sm"
            :disabled="busy"
            @click="resetSearch"
          >
            {{ translate('knowledge.detail.continueImageSearch') }}
          </Button>
        </div>
        <p
          v-if="
            selection.state === 'applied' && command?.applicationReceipt?.status === 'committed'
          "
          class="text-xs text-[var(--status-success-fg)] font-medium"
          role="status"
        >
          {{
            replacing
              ? translate('knowledge.detail.imageReplaced')
              : translate('knowledge.detail.imageInserted')
          }}
        </p>
        <p
          v-else-if="selection.state === 'applied'"
          class="text-xs text-muted-foreground"
          role="status"
        >
          {{
            command?.application
              ? replacing
                ? translate('knowledge.detail.replacementUnknown')
                : translate('knowledge.detail.insertionUnknown')
              : translate('knowledge.detail.assetWithoutInsertion')
          }}
        </p>
        <Alert v-if="command?.applicationReceipt?.status === 'rejected'" tone="error">
          {{ command.applicationReceipt.error.message
          }}{{ translate('knowledge.detail.imageRejectedSuffix') }}
        </Alert>
      </article>
      <Alert v-if="stale" tone="warning" role="status">
        {{ translate('knowledge.detail.imageSourcesStale') }}
      </Alert>
    </template>
  </section>
</template>
<script setup lang="ts">
import FormField from '@/components/ui/FormField.vue'
import { translate } from './messages'

import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { ImageOff } from '@lucide/vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import { recoverySession } from '../shared/recovery-storage'
import type {
  Accepted,
  DownloadTicket,
  ImageSelection,
  ImageSelectionInput,
  SearchHit,
  SearchInput,
  SearchResult,
  SourcePolicyRevision,
  DocumentModel,
  DocWriteImageElement,
  DocumentOperationReceipt,
  ImageSelectionApplicationInput,
  WorkspaceSnapshot,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import { formatDateTime } from '../shared/format'
import { saveTicketFile } from '../shared/ticket-download'
import { imageSearchRecoveryKey } from './image-search-recovery'
import { externalLink, licenseNames } from './source-links'
import { neverExecuted } from './use-pending-command'
import { indexElements } from '@aippt/protocol/model'
import {
  createImageInsertion,
  createImageReplacement,
  insertSelectedImage,
} from './image-insertion'
const props = defineProps<{
    deckId: string
    policy: SourcePolicyRevision
    replacementTarget?: { slideId: string; elementId: string; altText: string }
  }>(),
  session = useSession(),
  owner = session.me!.user.id
const emit = defineEmits<{ changed: [] }>()
const revoked = ref(false)
const allowed = computed(
  () =>
    !revoked.value &&
    session.me?.user.id === owner &&
    ['source.search', 'deck.read', 'task.read'].every((a) =>
      session.me?.personalActions.includes(a)
    )
)
const canEdit = computed(() => allowed.value && session.me?.personalActions.includes('deck.edit')),
  canDownload = computed(
    () => allowed.value && session.me?.personalActions.includes('asset.download')
  ),
  channels = computed(
    () => props.policy.policy.imageSearch || props.policy.policy.knowledgeBaseImages
  )
const query = ref(''),
  invalidRecovery = ref(false),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  result = ref<SearchResult | null>(null),
  selection = ref<ImageSelection | null>(null),
  applying = ref(false)
const targetModel = ref<DocumentModel | null>(null),
  targetPage = ref(''),
  targetElement = ref(''),
  purpose = ref<ImageSelectionInput['purpose']>('insert'),
  altText = ref('')
type Command = {
  owner: string
  deckId: string
  kind: 'search' | 'selection'
  key: string
  searchId?: string
  body: SearchInput | ImageSelectionInput
  accepted?: Accepted
  applying?: boolean
  cancelKey?: string
  application?: ImageSelectionApplicationInput
  applicationReceipt?: DocumentOperationReceipt
}
const command = ref<Command | null>(null),
  storageKey = imageSearchRecoveryKey(owner, props.deckId)
watch(
  () => props.replacementTarget,
  (target) => {
    if (!target) return
    // 已冻结的选择与未知写入必须先核对；不能因另选画布对象改写原请求的用途或目标。
    if (command.value?.kind === 'selection') {
      notice.value = translate('knowledge.detail.finishImageSelection')
      return
    }
    purpose.value = 'replace'
    targetPage.value = target.slideId
    targetElement.value = target.elementId
    altText.value = target.altText
  },
  { immediate: true }
)
const replacing = computed(
  () =>
    (command.value?.kind === 'selection'
      ? (command.value.body as ImageSelectionInput).purpose
      : purpose.value) === 'replace'
)
const targetImages = computed(() =>
  targetModel.value
    ? [...indexElements(targetModel.value).values()]
        .filter((entry) => entry.page.slideId === targetPage.value)
        .map((entry) => entry.element)
        .filter((element): element is DocWriteImageElement => element.kind === 'image')
    : []
)
const queryInputId = useId(),
  altTextId = useId()
const failedThumbs = ref(new Set<string>())
function markThumbFailed(id: string | undefined) {
  // 撤权清除选择后，迟到的图片加载失败事件可以直接忽略。
  if (!id) return
  const next = new Set(failedThumbs.value)
  next.add(id)
  failedThumbs.value = next
}
const selectedHit = computed(() =>
  result.value?.hits.find((item) => item.id === selection.value?.hitId)
)
const selectedThumbUrl = computed(() => externalLink(selectedHit.value?.url))
watch(
  () => result.value?.id,
  () => {
    failedThumbs.value = new Set()
  }
)
const purposeOptions = [
  {
    get label() {
      return translate('knowledge.detail.insertNewImage')
    },
    value: 'insert' as const,
  },
  {
    get label() {
      return translate('knowledge.detail.replaceImage')
    },
    value: 'replace' as const,
  },
]
const targetPageOptions = computed(() =>
  (targetModel.value?.slideOrder ?? []).map((id, index) => ({
    label: translate('knowledge.detail.documentPage', { page: index + 1 }),
    value: id,
  }))
)
const targetElementOptions = computed(() =>
  targetImages.value.map((image, index) => ({
    label:
      image.content.altText || translate('knowledge.detail.imageAltLabel', { index: index + 1 }),
    value: image.elementId,
  }))
)
const stale = computed(
  () => !!command.value && command.value.body.sourcePolicyVersion !== props.policy.version
)
const selectionNames = {
  get preparing() {
    return translate('knowledge.detail.preparingImage')
  },
  get ready() {
    return translate('knowledge.detail.imageReady')
  },
  get applied() {
    return translate('knowledge.detail.assetRegistered')
  },
  get failed() {
    return translate('knowledge.detail.imageFailed')
  },
  get stale() {
    return translate('knowledge.detail.imageExpired')
  },
  get cancelled() {
    return translate('knowledge.detail.imageCanceled')
  },
}
let active = true
const eligible = () => active && allowed.value
// 各动作现在不能做的原因；可以做时为空。
const searchReason = computed(() => {
  if (busy.value) return translate('knowledge.detail.imageBusy')
  if (invalidRecovery.value) return translate('knowledge.detail.imageRecoveryInvalid')
  if (command.value) return translate('knowledge.detail.finishImageRequest')
  if (!channels.value) return translate('knowledge.detail.imageSourcesOff')
  return query.value.trim() ? '' : translate('knowledge.detail.enterImageQuery')
})
function selectReason(hit: SearchHit) {
  if (busy.value) return translate('knowledge.detail.imageBusy')
  if (!canEdit.value) return translate('knowledge.detail.editPermission')
  if (command.value?.kind === 'selection') return translate('knowledge.detail.imageAlreadySelected')
  if (stale.value) return translate('knowledge.detail.imageSourceChanged')
  return hit.licenseSnapshot ? '' : translate('knowledge.detail.licenseMissing')
}
const applyReason = computed(() => {
  const fixed = !!command.value?.application
  if (busy.value) return translate('knowledge.detail.imageBusy')
  if (!canEdit.value) return translate('knowledge.detail.editPermission')
  if (command.value?.applicationReceipt?.status === 'rejected')
    return translate('knowledge.detail.imageRejected')
  if (fixed) return ''
  if (stale.value) return translate('knowledge.detail.imageSourceChanged')
  if (!targetPage.value) return translate('knowledge.detail.choosePage')
  return replacing.value &&
    !targetImages.value.some((image) => image.elementId === targetElement.value)
    ? translate('knowledge.detail.chooseReplacementImage')
    : ''
})
function persist(value: Command) {
  recoverySession.setItem(storageKey, JSON.stringify(value))
  command.value = value
}
/** 撤下这次检索的结果、选择和插入目标。 */
function clearResults() {
  command.value = null
  selection.value = null
  result.value = null
  applying.value = false
  targetModel.value = null
  targetPage.value = ''
  targetElement.value = ''
  purpose.value = 'insert'
  altText.value = ''
}
function resetSearch() {
  if (busy.value) return
  recoverySession.removeItem(storageKey)
  clearResults()
  notice.value = ''
  error.value = ''
}
async function read() {
  const cmd = command.value
  if (!cmd?.accepted) return
  if (cmd.kind === 'search') {
    const { data } = await api.request<SearchResult>(`/searches/${cmd.accepted.resourceId}`, {
      schema: 'SearchResult',
    })
    if (!eligible()) return
    if (
      data.id !== cmd.accepted.resourceId ||
      data.taskId !== cmd.accepted.taskId ||
      data.executionSnapshot.deckId !== props.deckId ||
      data.sourcePolicyVersion !== cmd.body.sourcePolicyVersion
    )
      throw new Error(translate('knowledge.detail.imageSearchReceiptMismatch'))
    result.value = data
  } else {
    const { data } = await api.request<ImageSelection>(
      `/image-selections/${cmd.accepted.resourceId}`,
      { schema: 'ImageSelection' }
    )
    if (!eligible()) return
    const input = cmd.body as ImageSelectionInput
    if (
      data.deckId !== props.deckId ||
      data.id !== cmd.accepted.resourceId ||
      data.operationId !== input.operationId ||
      data.hitId !== input.hitId ||
      data.searchId !== cmd.searchId ||
      data.licenseSnapshot.sha256 !== input.licenseSnapshotHash ||
      data.acknowledgedBy !== owner
    )
      throw new Error(translate('knowledge.detail.imageSelectionMismatch'))
    selection.value = data
    if (data.state === 'ready' && !cmd.application) await loadTargets()
    if (
      ['applied', 'failed', 'cancelled', 'stale'].includes(data.state) &&
      (!cmd.application || data.state !== 'applied' || cmd.applicationReceipt)
    ) {
      applying.value = false
      cmd.applying = false
      cmd.cancelKey = undefined
      persist({ ...cmd })
    }
  }
}
async function send(wasUnknown: boolean) {
  const cmd = command.value
  if (!cmd || !eligible() || (cmd.kind === 'selection' && !canEdit.value)) return
  try {
    const { data } = await api.request<Accepted>(
      cmd.kind === 'search' ? '/searches' : `/searches/${cmd.searchId}/image-selections`,
      { method: 'POST', body: cmd.body, idempotencyKey: cmd.key, schema: 'Accepted' }
    )
    if (!eligible()) return
    if (
      data.resourceId !== data.taskId ||
      data.resourceUrl !==
        (cmd.kind === 'search'
          ? `/api/v1/searches/${data.resourceId}`
          : `/api/v1/image-selections/${data.resourceId}`)
    )
      throw new Error(translate('knowledge.detail.invalidImageTask'))
    persist({ ...cmd, accepted: data })
    await read()
  } catch (failure) {
    if (!eligible()) return
    if (!cmd.accepted && neverExecuted(failure, !wasUnknown)) {
      recoverySession.removeItem(storageKey)
      command.value = null
    }
    throw failure
  }
}
async function run(action: () => Promise<void>) {
  if (busy.value || !eligible()) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await action()
  } catch (failure) {
    if (eligible()) {
      error.value =
        failure instanceof Error
          ? failure.message
          : translate('knowledge.detail.imageRequestFailed')
      if (failure instanceof ApiError && [401, 403].includes(failure.status)) {
        recoverySession.removeItem(storageKey)
        revoked.value = true
      }
    }
  } finally {
    if (active) busy.value = false
  }
}
async function search() {
  if (!channels.value || command.value || invalidRecovery.value || !query.value.trim()) return
  await run(async () => {
    persist({
      owner,
      deckId: props.deckId,
      kind: 'search',
      key: crypto.randomUUID(),
      body: {
        deckId: props.deckId,
        query: query.value.trim(),
        kind: 'image',
        sourcePolicyVersion: props.policy.version,
        limit: 12,
      },
    })
    await send(false)
  })
}
async function select(hit: SearchHit) {
  if (!result.value || !canEdit.value || stale.value || !hit.licenseSnapshot) return
  const searchId = result.value.id
  await run(async () => {
    persist({
      owner,
      deckId: props.deckId,
      kind: 'selection',
      searchId,
      key: crypto.randomUUID(),
      body: {
        deckId: props.deckId,
        hitId: hit.id,
        operationId: crypto.randomUUID(),
        sourcePolicyVersion: props.policy.version,
        licenseSnapshotHash: hit.licenseSnapshot!.sha256,
        purpose: purpose.value,
      },
    })
    await send(false)
  })
}
async function reconcile() {
  await run(async () => {
    if (command.value?.accepted) await read()
    else await send(true)
  })
}
async function apply() {
  if (!selection.value || !canEdit.value || (stale.value && !command.value?.application)) return
  await run(async () => {
    const cmd = command.value!,
      selected = selection.value!
    if (!cmd.application) {
      await loadTargets()
      if (!eligible() || !targetModel.value) return
      persist({
        ...cmd,
        applying: true,
        application: replacing.value
          ? createImageReplacement(
              targetModel.value,
              targetPage.value,
              targetElement.value,
              altText.value
            )
          : createImageInsertion(targetModel.value, targetPage.value, altText.value),
      })
    }
    applying.value = true
    const receipt = await insertSelectedImage(
      selected,
      command.value!.application!,
      () => eligible() && !!canEdit.value,
      (cmd.body as ImageSelectionInput).purpose
    )
    if (!eligible()) return
    persist({ ...command.value!, applicationReceipt: receipt, applying: false })
    applying.value = false
    if (receipt.status === 'committed') {
      await read()
      emit('changed')
    }
  })
}
async function loadTargets() {
  const { data } = await api.request<WorkspaceSnapshot>(`/decks/${props.deckId}/workspace`, {
    schema: 'WorkspaceSnapshot',
  })
  if (!eligible()) return
  if (
    data.deck.id !== props.deckId ||
    data.deck.ownerId !== owner ||
    data.documentModel.deckId !== props.deckId
  )
    throw new Error(translate('knowledge.detail.pageOwnerMismatch'))
  if (data.writeControl.mode !== 'editable')
    throw new Error(translate('knowledge.detail.readonlyImage'))
  targetModel.value = data.documentModel
  if (!data.documentModel.slideOrder.includes(targetPage.value)) targetPage.value = ''
  if (!targetImages.value.some((image) => image.elementId === targetElement.value))
    targetElement.value = ''
}
async function cancelSelection() {
  if (!selection.value || !canEdit.value) return
  await run(async () => {
    const cmd = command.value!
    persist({ ...cmd, cancelKey: cmd.cancelKey ?? crypto.randomUUID() })
    await api.request<ImageSelection>(`/image-selections/${selection.value!.id}/cancellation`, {
      method: 'POST',
      schema: 'ImageSelection',
      idempotencyKey: command.value!.cancelKey,
      etag: `"${selection.value!.revision}"`,
    })
    if (eligible()) await read()
  })
}
async function download() {
  if (!selection.value?.assetId || !canDownload.value) return
  const assetId = selection.value.assetId
  await run(async () => {
    const { data } = await api.request<DownloadTicket>(`/assets/${assetId}/download`, {
      schema: 'DownloadTicket',
    })
    if (!eligible()) return
    if (data.assetId !== assetId || Date.parse(data.expiresAt) <= Date.now())
      throw new Error(translate('knowledge.detail.imageDownloadInvalid'))
    saveTicketFile(data, translate('knowledge.detail.imageDownloadInvalid'))
    notice.value = translate('knowledge.detail.imageDownloadStarted')
  })
}
watch(allowed, (value) => {
  if (value) return
  clearResults()
  query.value = ''
})
onMounted(() => {
  try {
    const raw = recoverySession.getItem(storageKey)
    if (!raw) return
    const value = JSON.parse(raw) as Command
    if (
      value.owner !== owner ||
      value.deckId !== props.deckId ||
      !['search', 'selection'].includes(value.kind) ||
      typeof value.key !== 'string' ||
      publicValidator.check(
        value.kind === 'search' ? 'SearchInput' : 'ImageSelectionInput',
        value.body
      ).length ||
      value.body.deckId !== props.deckId ||
      (value.accepted && publicValidator.check('Accepted', value.accepted).length) ||
      (value.application &&
        publicValidator.check('ImageSelectionApplicationInput', value.application).length) ||
      (value.applicationReceipt &&
        publicValidator.check('DocumentOperationReceipt', value.applicationReceipt).length)
    )
      throw new Error(translate('knowledge.detail.imageRecoveryDamaged'))
    command.value = value
    applying.value = !!value.applying
    if (value.kind === 'selection') purpose.value = (value.body as ImageSelectionInput).purpose
    if (value.application) {
      targetPage.value = value.application.slideId
      targetElement.value = value.application.elementId
      altText.value = value.application.altText
    }
    if (value.kind === 'search') query.value = (value.body as SearchInput).query
  } catch (failure) {
    invalidRecovery.value = true
    error.value =
      failure instanceof Error
        ? failure.message
        : translate('knowledge.detail.requestRecoveryFailed')
  }
})
onBeforeUnmount(() => {
  active = false
})
</script>
