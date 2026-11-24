<template>
  <section class="image-search-panel" aria-labelledby="image-search-heading">
    <h3 id="image-search-heading">查找配图</h3>
    <p class="muted">在当前选择的来源中检索，确认许可后下载、插入或替换页面图片。</p>
    <p v-if="!allowed" role="status">当前账号没有图片检索权限。</p>
    <template v-else>
      <p
        v-if="!policy.policy.imageSearch && !policy.policy.knowledgeBaseImages"
        role="status"
        class="design-notice"
      >
        图片来源均未开启，请先在资料与配图设置中选择来源。
      </p>
      <form @submit.prevent="search">
        <label
          >配图关键词<input
            v-model="query"
            maxlength="2000"
            :disabled="busy || !!command"
            placeholder="描述需要的图片内容"
        /></label>
        <ElButton
          type="primary"
          native-type="submit"
          class="primary"
          :disabled="busy || invalidRecovery || !!command || !query.trim() || !channels"
        >
          搜索配图
        </ElButton>
      </form>
      <p v-if="busy" role="status">正在处理配图请求…</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <div v-if="command" class="row-actions">
        <ElButton native-type="submit" :disabled="busy" @click="reconcile">
          {{ command.accepted ? '刷新配图状态' : '核对原配图请求' }}
        </ElButton>
        <ElButton
          native-type="submit"
          v-if="
            command.kind === 'search' && result && !['queued', 'running'].includes(result.status)
          "
          :disabled="busy"
          @click="resetSearch"
        >
          重新搜索
        </ElButton>
        <ElButton
          native-type="submit"
          v-if="selection && ['preparing', 'ready'].includes(selection.state)"
          :disabled="busy || !canEdit"
          @click="cancelSelection"
        >
          取消选择
        </ElButton>
      </div>
      <template v-if="result">
        <label for="image-purpose">图片用途</label>
        <select
          id="image-purpose"
          v-model="purpose"
          :disabled="busy || command?.kind === 'selection' || !canEdit"
        >
          <option value="insert">插入新图片</option>
          <option value="replace">替换现有图片</option>
        </select>
        <p v-for="warning in result.warnings" :key="warning" class="design-notice">{{ warning }}</p>
        <p v-if="result.failure" class="error" role="alert">{{ result.failure.message }}</p>
        <p v-if="result.outcome === 'empty'" role="status">当前来源没有匹配图片。</p>
        <p v-if="['queued', 'running'].includes(result.status)" role="status">
          图片检索尚未完成，请刷新状态。
        </p>
        <ol class="image-hits">
          <li v-for="hit in result.hits.filter((item) => item.kind === 'image')" :key="hit.id">
            <strong>{{ hit.title }}</strong>
            <p>{{ hit.excerpt }}</p>
            <p>
              许可：{{ licenseNames[hit.licenseStatus] }} ·
              {{ hit.licenseSnapshot?.licenseId || '未声明许可类型' }}
            </p>
            <p v-if="hit.licenseSnapshot" class="muted">
              {{ hit.licenseSnapshot.text }}<br />署名：{{
                hit.licenseSnapshot.credit || '来源未提供'
              }}
            </p>
            <a
              v-if="safeLink(hit.licenseSnapshot?.sourcePageUrl)"
              :href="safeLink(hit.licenseSnapshot?.sourcePageUrl)"
              target="_blank"
              rel="noopener noreferrer"
              >查看来源与许可</a
            >
            <label v-if="!hit.autoUseEligible" class="risk-confirm"
              ><input
                v-model="risks[hit.id]"
                type="checkbox"
                :disabled="busy || command?.kind === 'selection'"
              />我已核对用途与许可，确认自行承担使用风险</label
            >
            <ElButton
              native-type="submit"
              :disabled="
                busy ||
                !canEdit ||
                command?.kind === 'selection' ||
                !hit.licenseSnapshot ||
                (!hit.autoUseEligible && !risks[hit.id]) ||
                stale
              "
              @click="select(hit)"
            >
              选择并准备此图片
            </ElButton>
          </li>
        </ol>
      </template>
      <article v-if="selection" class="selection-result">
        <strong>{{ selectionNames[selection.state] }}</strong>
        <p v-if="selection.failure" class="error" role="alert">{{ selection.failure.message }}</p>
        <p class="muted">
          许可：{{ licenseNames[selection.licenseSnapshot.status] }}；确认不会把未知许可改成已授权。
        </p>
        <p v-if="selection.state === 'ready'">
          准备有效期至 {{ new Date(selection.expiresAt).toLocaleString('zh-CN') }}
        </p>
        <template v-if="selection.state === 'ready' && !command?.application">
          <label for="image-target-page">{{ replacing ? '替换页面' : '插入页面' }}</label>
          <select id="image-target-page" v-model="targetPage" :disabled="busy || !canEdit">
            <option value="" disabled>请选择页面</option>
            <option v-for="(id, index) in targetModel?.slideOrder ?? []" :key="id" :value="id">
              第 {{ index + 1 }} 页
            </option>
          </select>
          <template v-if="replacing">
            <label for="image-target-element">替换图片</label>
            <select id="image-target-element" v-model="targetElement" :disabled="busy || !canEdit">
              <option value="" disabled>请选择现有图片</option>
              <option
                v-for="(image, index) in targetImages"
                :key="image.elementId"
                :value="image.elementId"
              >
                {{ image.content.altText || `图片 ${index + 1}` }}
              </option>
            </select>
            <p class="muted">保留原图片的位置、尺寸和旋转，新图按原边框填充并重置裁剪。</p>
            <p v-if="targetPage && !targetImages.length" role="status">此页没有可替换的图片。</p>
          </template>
          <label
            >图片替代文本<input v-model="altText" maxlength="2000" :disabled="busy || !canEdit"
          /></label>
          <p v-if="targetModel && !targetModel.slideOrder.length" class="muted">
            文稿尚无页面，请先创建页面。
          </p>
          <ElButton native-type="submit" :disabled="busy || !canEdit" @click="run(loadTargets)">
            刷新{{ replacing ? '替换' : '插入' }}页面
          </ElButton>
        </template>
        <p v-if="command?.application" class="muted">
          {{ replacing ? '替换' : '插入' }}目标和正文基准已固定，核对时不会换页或更换对象。
        </p>
        <div class="row-actions">
          <ElButton
            native-type="submit"
            v-if="selection.assetId && ['ready', 'applied'].includes(selection.state)"
            :disabled="busy || !canDownload"
            @click="download"
          >
            下载图片
          </ElButton>
          <ElButton
            type="primary"
            native-type="submit"
            v-if="selection.state === 'ready' || applying"
            class="primary"
            :disabled="
              busy ||
              !canEdit ||
              (stale && !command?.application) ||
              (!command?.application && !targetPage) ||
              (!command?.application &&
                replacing &&
                !targetImages.some((image) => image.elementId === targetElement)) ||
              command?.applicationReceipt?.status === 'rejected'
            "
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
          </ElButton>
          <ElButton
            native-type="submit"
            v-if="['applied', 'cancelled', 'failed', 'stale'].includes(selection.state)"
            :disabled="busy"
            @click="resetSearch"
          >
            继续搜索配图
          </ElButton>
        </div>
        <p
          v-if="
            selection.state === 'applied' && command?.applicationReceipt?.status === 'committed'
          "
          role="status"
        >
          {{
            replacing
              ? '已替换图片并登记正式资产引用，原位置和尺寸已保留。'
              : '已插入页面并登记正式资产引用，可在在线编辑中调整图片。'
          }}
        </p>
        <p v-else-if="selection.state === 'applied'" role="status">
          {{
            command?.application
              ? replacing
                ? '原替换结果待核对，请核对原图片替换。'
                : '原插入结果待核对，请核对原图片插入。'
              : '此素材已登记，尚无页面插入回执；请重新选择图片后插入。'
          }}
        </p>
        <p v-if="command?.applicationReceipt?.status === 'rejected'" class="error" role="alert">
          {{ command.applicationReceipt.error.message }}；原操作已被拒绝，请取消选择后重新准备。
        </p>
      </article>
      <p v-if="stale" class="design-notice" role="status">
        来源范围已变化，请核对原请求后重新搜索，旧结果不能继续采用。
      </p>
    </template>
  </section>
</template>
<script setup lang="ts">
import { recoverySession } from '../shared/recovery-storage'

import { ElButton } from 'element-plus'

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
import { imageSearchRecoveryKey } from './image-search-recovery'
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
const stale = computed(
  () => !!command.value && command.value.body.sourcePolicyVersion !== props.policy.version
)
const licenseNames = { unknown: '许可未知', declared: '来源声明', verified: '已核验' },
  selectionNames = {
    preparing: '正在准备图片',
    ready: '图片已就绪',
    applied: '文稿素材已登记',
    failed: '图片准备失败',
    stale: '图片选择已失效',
    cancelled: '已取消图片选择',
  }
let active = true
const eligible = () => active && allowed.value
function safeLink(value?: string) {
  try {
    const url = new URL(value ?? '')
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined
  } catch {
    return undefined
  }
}
function persist(value: Command) {
  recoverySession.setItem(storageKey, JSON.stringify(value))
  command.value = value
}
function resetSearch() {
  if (busy.value) return
  recoverySession.removeItem(storageKey)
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
    if (!wasUnknown && !cmd.accepted && failure instanceof ApiError && failure.status < 500) {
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
    const url = new URL(data.url, location.origin)
    if (
      data.assetId !== assetId ||
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      Date.parse(data.expiresAt) <= Date.now()
    )
      throw new Error('图片下载回执无效。')
    const link = document.createElement('a')
    link.href = url.href
    link.download = data.filename
    link.rel = 'noopener noreferrer'
    link.click()
    notice.value = '已发起图片下载。'
  })
}
watch(allowed, (value) => {
  if (!value) {
    result.value = null
    selection.value = null
    command.value = null
    query.value = ''
    risks.value = {}
    targetModel.value = null
    targetPage.value = ''
    targetElement.value = ''
    purpose.value = 'insert'
    altText.value = ''
  }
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
<style scoped>
.image-search-panel {
  border-top: 1px solid #dbe3f1;
  margin-top: 24px;
  padding-top: 8px;
}
form,
form label {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
form {
  margin: 16px 0;
}
form button {
  align-self: flex-start;
}
.image-hits {
  list-style: none;
  margin: 20px 0;
  padding: 0;
  display: grid;
  gap: 16px;
}
.image-hits li,
.selection-result {
  border: 1px solid #dbe3f1;
  border-radius: 10px;
  padding: 16px;
  overflow-wrap: anywhere;
}
.risk-confirm {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin: 12px 0;
}
.selection-result label {
  display: block;
  margin-top: 12px;
}
.selection-result select,
.selection-result input {
  display: block;
  width: 100%;
  margin: 8px 0 12px;
}
.selection-result > .row-actions {
  margin-top: 12px;
}
.image-search-panel > .row-actions {
  margin-bottom: 12px;
}
.risk-confirm input {
  width: auto;
  margin-top: 5px;
}
.image-hits button {
  margin-top: 12px;
}
a {
  color: #3157d5;
}
</style>
