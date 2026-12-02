<template>
  <section
    class="image-search-panel mt-5 space-y-4 border-t border-border pt-5"
    aria-labelledby="image-search-heading"
  >
    <div>
      <h3 id="image-search-heading" class="text-sm font-semibold text-foreground">查找配图</h3>
      <p class="mt-1 text-xs text-muted-foreground">
        在当前选择的来源中检索，确认许可后下载、插入或替换页面图片。
      </p>
    </div>
    <p v-if="!allowed" class="text-sm text-muted-foreground" role="status">
      当前账号没有图片检索权限。
    </p>
    <template v-else>
      <Alert
        v-if="!policy.policy.imageSearch && !policy.policy.knowledgeBaseImages"
        tone="warning"
        role="status"
      >
        图片来源均未开启，请先在资料与配图设置中选择来源。
      </Alert>
      <form class="flex flex-col gap-3" @submit.prevent="search">
        <div class="space-y-1.5">
          <label :for="queryInputId" class="block text-xs font-medium text-muted-foreground">
            配图关键词
          </label>
          <Input
            :id="queryInputId"
            v-model="query"
            maxlength="2000"
            :disabled="busy || !!command"
            placeholder="描述需要的图片内容"
          />
        </div>
        <div>
          <Button
            size="sm"
            type="submit"
            :disabled="!!searchReason"
            :title="searchReason || undefined"
          >
            搜索配图
          </Button>
        </div>
      </form>
      <p v-if="busy" class="text-sm text-muted-foreground" role="status">正在处理配图请求…</p>
      <Alert v-if="error" tone="error">{{ error }}</Alert>
      <p v-if="notice" class="text-sm text-muted-foreground" role="status">{{ notice }}</p>
      <div v-if="command" class="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" :disabled="busy" @click="reconcile">
          {{ command.accepted ? '刷新配图状态' : '核对原配图请求' }}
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
          重新搜索
        </Button>
        <Button
          v-if="selection && ['preparing', 'ready'].includes(selection.state)"
          variant="outline"
          size="sm"
          :disabled="busy || !canEdit"
          @click="cancelSelection"
        >
          取消选择
        </Button>
      </div>
      <template v-if="result">
        <div class="space-y-1.5">
          <label for="image-purpose" class="block text-xs font-medium text-muted-foreground">
            图片用途
          </label>
          <Select
            id="image-purpose"
            v-model="purpose"
            :options="purposeOptions"
            :disabled="busy || command?.kind === 'selection' || !canEdit"
            class="w-full"
          />
        </div>
        <Alert v-for="warning in result.warnings" :key="warning" tone="warning">
          {{ warning }}
        </Alert>
        <Alert v-if="result.failure" tone="error">{{ result.failure.message }}</Alert>
        <p v-if="result.outcome === 'empty'" class="text-sm text-muted-foreground" role="status">
          当前来源没有匹配图片。
        </p>
        <p
          v-if="['queued', 'running'].includes(result.status)"
          class="text-sm text-muted-foreground"
          role="status"
        >
          图片检索尚未完成，请刷新状态。
        </p>
        <ol class="space-y-3">
          <li
            v-for="hit in result.hits.filter((item) => item.kind === 'image')"
            :key="hit.id"
            class="space-y-2 rounded-xl border border-border bg-secondary p-4 break-words text-sm"
          >
            <strong class="block font-semibold text-foreground">{{ hit.title }}</strong>
            <p class="text-foreground">{{ hit.excerpt }}</p>
            <p class="text-xs text-muted-foreground">
              许可：{{ licenseNames[hit.licenseStatus] }} ·
              {{ hit.licenseSnapshot?.licenseId || '未声明许可类型' }}
            </p>
            <p v-if="hit.licenseSnapshot" class="text-xs text-muted-foreground">
              {{ hit.licenseSnapshot.text }}<br />署名：{{
                hit.licenseSnapshot.credit || '来源未提供'
              }}
            </p>
            <div>
              <a
                v-if="externalLink(hit.licenseSnapshot?.sourcePageUrl)"
                :href="externalLink(hit.licenseSnapshot?.sourcePageUrl)"
                target="_blank"
                rel="noopener noreferrer"
                class="text-xs font-medium text-primary hover:underline"
              >
                查看来源与许可
              </a>
            </div>
            <Checkbox
              v-if="!hit.autoUseEligible"
              v-model="risks[hit.id]"
              :disabled="busy || command?.kind === 'selection'"
              class="items-start"
            >
              我已核对用途与许可，确认自行承担使用风险
            </Checkbox>
            <div>
              <Button
                variant="outline"
                size="sm"
                :disabled="!!selectReason(hit)"
                :title="selectReason(hit) || undefined"
                @click="select(hit)"
              >
                选择并准备此图片
              </Button>
            </div>
          </li>
        </ol>
      </template>
      <article
        v-if="selection"
        class="space-y-3 rounded-xl border border-border bg-secondary p-4 break-words text-sm"
      >
        <strong class="block font-semibold text-foreground">{{
          selectionNames[selection.state]
        }}</strong>
        <Alert v-if="selection.failure" tone="error">{{ selection.failure.message }}</Alert>
        <p class="text-xs text-muted-foreground">
          许可：{{ licenseNames[selection.licenseSnapshot.status] }}；确认不会把未知许可改成已授权。
        </p>
        <p v-if="selection.state === 'ready'" class="text-xs text-foreground">
          准备有效期至 {{ formatDateTime(selection.expiresAt) }}
        </p>
        <template v-if="selection.state === 'ready' && !command?.application">
          <div class="space-y-1.5">
            <label for="image-target-page" class="block text-xs font-medium text-muted-foreground">
              {{ replacing ? '替换页面' : '插入页面' }}
            </label>
            <Select
              id="image-target-page"
              :model-value="targetPage || undefined"
              :options="targetPageOptions"
              placeholder="请选择页面"
              :disabled="busy || !canEdit"
              class="w-full"
              @update:model-value="targetPage = String($event ?? '')"
            />
          </div>
          <template v-if="replacing">
            <div class="space-y-1.5">
              <label
                for="image-target-element"
                class="block text-xs font-medium text-muted-foreground"
              >
                替换图片
              </label>
              <Select
                id="image-target-element"
                :model-value="targetElement || undefined"
                :options="targetElementOptions"
                placeholder="请选择现有图片"
                :disabled="busy || !canEdit"
                class="w-full"
                @update:model-value="targetElement = String($event ?? '')"
              />
            </div>
            <p class="text-xs text-muted-foreground">
              保留原图片的位置、尺寸和旋转，新图按原边框填充并重置裁剪。
            </p>
            <p
              v-if="targetPage && !targetImages.length"
              class="text-xs text-muted-foreground"
              role="status"
            >
              此页没有可替换的图片。
            </p>
          </template>
          <div class="space-y-1.5">
            <label :for="altTextId" class="block text-xs font-medium text-muted-foreground">
              图片替代文本
            </label>
            <Input
              :id="altTextId"
              v-model="altText"
              maxlength="2000"
              :disabled="busy || !canEdit"
            />
          </div>
          <p
            v-if="targetModel && !targetModel.slideOrder.length"
            class="text-xs text-muted-foreground"
          >
            文稿尚无页面，请先创建页面。
          </p>
          <Button
            variant="outline"
            size="sm"
            :disabled="busy || !canEdit"
            @click="run(loadTargets)"
          >
            刷新{{ replacing ? '替换' : '插入' }}页面
          </Button>
        </template>
        <p v-if="command?.application" class="text-xs text-muted-foreground">
          {{ replacing ? '替换' : '插入' }}目标和正文基准已固定，核对时不会换页或更换对象。
        </p>
        <div class="flex flex-wrap items-center gap-2 pt-1">
          <Button
            v-if="selection.assetId && ['ready', 'applied'].includes(selection.state)"
            variant="outline"
            size="sm"
            :disabled="busy || !canDownload"
            :title="canDownload ? undefined : '需要资产下载权限'"
            @click="download"
          >
            下载图片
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
                  ? '核对原图片替换'
                  : '核对原图片插入'
                : replacing
                  ? '替换所选图片'
                  : '插入所选页面'
            }}
          </Button>
          <Button
            v-if="['applied', 'cancelled', 'failed', 'stale'].includes(selection.state)"
            variant="outline"
            size="sm"
            :disabled="busy"
            @click="resetSearch"
          >
            继续搜索配图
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
              ? '已替换图片并登记正式资产引用，原位置和尺寸已保留。'
              : '已插入页面并登记正式资产引用，可在在线编辑中调整图片。'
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
                ? '原替换结果待核对，请核对原图片替换。'
                : '原插入结果待核对，请核对原图片插入。'
              : '此素材已登记，尚无页面插入回执；请重新选择图片后插入。'
          }}
        </p>
        <Alert v-if="command?.applicationReceipt?.status === 'rejected'" tone="error">
          {{ command.applicationReceipt.error.message }}；原操作已被拒绝，请取消选择后重新准备。
        </Alert>
      </article>
      <Alert v-if="stale" tone="warning" role="status">
        来源范围已变化，请核对原请求后重新搜索，旧结果不能继续采用。
      </Alert>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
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
  risks = ref<Record<string, boolean>>({}),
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
      notice.value = '请先完成或取消当前图片选择，再替换此图片。'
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
const purposeOptions = [
  { label: '插入新图片', value: 'insert' as const },
  { label: '替换现有图片', value: 'replace' as const },
]
const targetPageOptions = computed(() =>
  (targetModel.value?.slideOrder ?? []).map((id, index) => ({
    label: `第 ${index + 1} 页`,
    value: id,
  }))
)
const targetElementOptions = computed(() =>
  targetImages.value.map((image, index) => ({
    label: image.content.altText || `图片 ${index + 1}`,
    value: image.elementId,
  }))
)
const stale = computed(
  () => !!command.value && command.value.body.sourcePolicyVersion !== props.policy.version
)
const selectionNames = {
  preparing: '正在准备图片',
  ready: '图片已就绪',
  applied: '文稿素材已登记',
  failed: '图片准备失败',
  stale: '图片选择已失效',
  cancelled: '已取消图片选择',
}
let active = true
const eligible = () => active && allowed.value
// 各动作现在不能做的原因；可以做时为空。
const searchReason = computed(() => {
  if (busy.value) return '正在处理配图请求，请稍候'
  if (invalidRecovery.value) return '本地原配图请求损坏，请核对任务记录'
  if (command.value) return '请先完成当前这次配图请求'
  if (!channels.value) return '图片来源均未开启'
  return query.value.trim() ? '' : '请输入配图关键词'
})
function selectReason(hit: SearchHit) {
  if (busy.value) return '正在处理配图请求，请稍候'
  if (!canEdit.value) return '需要文稿编辑权限'
  if (command.value?.kind === 'selection') return '已选择一张图片，请先完成或取消当前选择'
  if (stale.value) return '来源范围已变化，请重新搜索'
  if (!hit.licenseSnapshot) return '来源没有提供许可信息，不能选择'
  return !hit.autoUseEligible && !risks.value[hit.id] ? '请先勾选许可核对确认' : ''
}
const applyReason = computed(() => {
  const fixed = !!command.value?.application
  if (busy.value) return '正在处理配图请求，请稍候'
  if (!canEdit.value) return '需要文稿编辑权限'
  if (command.value?.applicationReceipt?.status === 'rejected')
    return '原操作已被拒绝，请取消选择后重新准备'
  if (fixed) return ''
  if (stale.value) return '来源范围已变化，请重新搜索'
  if (!targetPage.value) return '请先选择页面'
  return replacing.value &&
    !targetImages.value.some((image) => image.elementId === targetElement.value)
    ? '请先选择要替换的图片'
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
  risks.value = {}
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
      throw new Error('图片检索回执身份不一致。')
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
      throw new Error('图片选择回执与原请求不一致。')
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
      throw new Error('图片任务回执无效。')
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
      error.value = failure instanceof Error ? failure.message : '图片请求失败。'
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
  if (
    !result.value ||
    !canEdit.value ||
    stale.value ||
    !hit.licenseSnapshot ||
    (!hit.autoUseEligible && !risks.value[hit.id])
  )
    return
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
        riskAcknowledged: !!risks.value[hit.id],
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
    throw new Error('插入页面归属不一致。')
  if (data.writeControl.mode !== 'editable') throw new Error('当前正文只读，暂不能插入图片。')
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
      throw new Error('图片下载回执无效。')
    saveTicketFile(data, '图片下载回执无效。')
    notice.value = '已发起图片下载。'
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
      throw new Error('本地原配图请求损坏，请核对任务记录。')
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
    error.value = failure instanceof Error ? failure.message : '无法恢复原请求。'
  }
})
onBeforeUnmount(() => {
  active = false
})
</script>
