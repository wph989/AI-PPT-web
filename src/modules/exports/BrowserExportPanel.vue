<template>
  <SurfaceCard
    as="section"
    class="browser-export design-card"
    aria-labelledby="browser-export-title"
  >
    <h3 id="browser-export-title">导出保存版本</h3>
    <p class="muted">
      先在编辑器保存历史版本，再选择导出。文件固定于所选版本，后续编辑不影响本次导出。
    </p>
    <ol class="export-stages" aria-label="导出步骤">
      <li :aria-current="!state ? 'step' : undefined">选择保存版本</li>
      <li :aria-current="state && (!run || run.state === 'waiting_browser') ? 'step' : undefined">
        准备 PPTX
      </li>
      <li :aria-current="state && run && run.state !== 'waiting_browser' ? 'step' : undefined">
        发布与下载
      </li>
    </ol>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!allowed" role="status">当前导出资格已变化，请关闭面板后重新核对。</p>
    <template v-if="allowed && !state">
      <label for="export-version">保存版本</label>
      <select id="export-version" v-model="selected" :disabled="busy || !versions.length">
        <option disabled value="">请选择保存版本</option>
        <option v-for="version in versions" :key="version.id" :value="version.id">
          {{ new Date(version.createdAt).toLocaleString('zh-CN') }} · 修订
          {{ version.contentRevision }} · {{ version.snapshot.model.slideOrder.length }} 页
        </option>
      </select>
      <div class="row-actions">
        <ElButton :disabled="busy" @click="loadVersions(false)" native-type="button"
          >刷新版本</ElButton
        >
        <LoadMoreButton
          v-if="cursor"
          :disabled="busy"
          @click="loadVersions(true)"
          native-type="button"
          >加载更多版本</LoadMoreButton
        >
        <ElButton
          class="primary"
          :disabled="busy || !selected"
          @click="start"
          native-type="button"
          type="primary"
          >准备 PPTX</ElButton
        >
      </div>
      <p v-if="!busy && !versions.length" role="status">
        还没有完整保存版本，请先在编辑器保存历史版本。
        <ElButton native-type="button" :disabled="!canSaveVersion" @click="emit('saveVersion')">
          前往保存历史版本
        </ElButton>
        <span v-if="!canSaveVersion">需要文稿编辑与历史版本保存权限，请联系文稿维护者。</span>
      </p>
    </template>
    <template v-else-if="allowed && state">
      <p>
        保存版本 {{ state.versionId }}<br />
        {{ run ? names[run.state] : '原导出请求待核对' }}{{ state.blob ? ' · 本地文件已保留' : '' }}
      </p>
      <div class="row-actions">
        <ElButton :disabled="busy" @click="resume(false)" native-type="button">
          {{ state.blob ? '下载同一 PPTX' : '核对并准备原 PPTX' }}
        </ElButton>
        <ElButton
          class="primary"
          :disabled="
            busy ||
            run?.state === 'verifying' ||
            run?.state === 'completed' ||
            run?.state === 'failed' ||
            run?.state === 'canceled'
          "
          @click="resume(true)"
          native-type="button"
          type="primary"
        >
          {{ run?.state === 'verifying' ? '后台正在发布' : '上传并发布历史' }}
        </ElButton>
        <ElButton :disabled="busy" @click="refresh" native-type="button">核对发布状态</ElButton>
        <ElButton
          v-if="run && ['completed', 'failed', 'canceled'].includes(run.state)"
          :disabled="busy"
          @click="reset"
          native-type="button"
        >
          结束本次导出
        </ElButton>
      </div>
      <p class="muted">
        关闭后保留原请求和已生成文件。后台发布成功后才可从导出历史下载；取消或失败后不会采用迟到文件。
      </p>
    </template>
    <p v-if="busy" role="status">正在处理原导出请求…</p>
  </SurfaceCard>
</template>
<script setup lang="ts">
import LoadMoreButton from '../ui/LoadMoreButton.vue'
import SurfaceCard from '../ui/SurfaceCard.vue'
import { ElButton } from 'element-plus'

import { computed, onMounted, onBeforeUnmount, ref, shallowRef, triggerRef } from 'vue'
import type { Deck, DeckVersion, ExportRun, VersionList } from '@aippt/protocol/types'
import { api, ApiError } from '../shared/api'
import { useSession } from '../identity/session'
import { BrowserExport } from './browser-export'
import { fileSha256 } from '../shared/asset-upload'
import {
  readExportRecovery,
  removeExportRecovery,
  saveExportRecovery,
  type ExportRecovery,
} from './export-recovery'

const props = defineProps<{ deck: Deck }>()
const emit = defineEmits<{ published: []; saveVersion: [] }>()
const session = useSession(),
  ownerId = session.me!.user.id
const canSaveVersion = computed(() =>
  ['deck.read', 'deck.edit', 'deck.save', 'authoring.read'].every((action) =>
    session.me?.personalActions.includes(action)
  )
)
const state = shallowRef<ExportRecovery | null>(null),
  run = shallowRef<ExportRun | null>(null)
const versions = ref<DeckVersion[]>([]),
  selected = ref(''),
  cursor = ref<string | null>(null)
const busy = ref(false),
  error = ref(''),
  notice = ref(''),
  denied = ref(false)
let active = true
const allowed = computed(
  () =>
    !denied.value &&
    session.me?.user.id === ownerId &&
    ['deck.read', 'export.read', 'export.create', 'asset.create', 'asset.owner'].every((action) =>
      session.me!.personalActions.includes(action)
    )
)
const valid = () => active && allowed.value
const names = {
  waiting_browser: '等待浏览器文件',
  verifying: '服务器正在发布',
  completed: '历史已发布',
  failed: '导出失败',
  canceled: '导出已取消',
}
async function persist() {
  if (!state.value || !valid()) throw new Error('导出资格已变化。')
  await saveExportRecovery(state.value, valid)
  if (valid()) triggerRef(state)
}
function controller() {
  if (!state.value) throw new Error('缺少原导出请求。')
  return new BrowserExport(state.value, persist, valid, async (version) => {
    // 仅加载固定版本副本；PPTist活动store、当前页和用户手改均不得参与文件构造。
    const [
      { toPptistDocument },
      { loadEditorImages },
      { loadDocumentFonts },
      { default: useExport },
    ] = await Promise.all([
      import('../editor/pptist-adapter'),
      import('../editor/image-resources'),
      import('../editor/font-resources'),
      import('../../hooks/useExport'),
    ])
    const urls: string[] = []
    const fonts: Array<() => void> = []
    try {
      await loadDocumentFonts(version.snapshot.model, valid, (release) => fonts.push(release))
      const images = await loadEditorImages(
        version.snapshot.model,
        valid,
        (url) => urls.push(url),
        'data-url'
      )
      if (!valid()) throw new Error('导出资格已变化。')
      const document = toPptistDocument(version.snapshot.model, images)
      const exporter = useExport({
        kind: 'document',
        model: version.snapshot.model,
        slides: document.slides,
        theme: document.theme,
        title: props.deck.title,
        viewportSize: document.width,
        pageSizePt: version.snapshot.model.pageSize,
        sourceSha256: version.sha256,
      })
      const blob = await exporter.exportPPTX(document.slides, false, true)
      if (!(blob instanceof Blob)) throw new Error('PPTist没有返回实际PPTX文件。')
      return blob
    } finally {
      urls.forEach((url) => URL.revokeObjectURL(url))
      fonts.forEach((release) => release())
    }
  })
}
async function failure(value: unknown) {
  if (!active) return
  let cleanup = ''
  if (value instanceof ApiError && [401, 403, 404].includes(value.status)) {
    denied.value = true
    state.value = null
    versions.value = []
    run.value = null
    selected.value = ''
    await removeExportRecovery(ownerId, props.deck.id).catch(() => {
      cleanup = '；本地文件清理失败，请清除本站浏览器存储。'
    })
  }
  if (active)
    error.value =
      (value instanceof Error ? value.message : '导出尚未确认，请核对原请求。') + cleanup
}
async function loadVersions(append: boolean) {
  if (busy.value || !valid()) return
  busy.value = true
  error.value = ''
  try {
    const query = new URLSearchParams({ limit: '20' })
    if (append && cursor.value) query.set('cursor', cursor.value)
    const { data } = await api.request<VersionList>(`/decks/${props.deck.id}/versions?${query}`, {
      schema: 'VersionList',
    })
    if (!valid()) return
    if (data.items.some((version) => version.deckId !== props.deck.id))
      throw new Error('保存版本归属不一致。')
    versions.value = append
      ? [
          ...versions.value,
          ...data.items.filter((version) => !versions.value.some((old) => old.id === version.id)),
        ]
      : data.items
    cursor.value = data.nextCursor
    if (!versions.value.some((version) => version.id === selected.value)) selected.value = ''
  } catch (value) {
    await failure(value)
  } finally {
    if (active) busy.value = false
  }
}
async function start() {
  if (busy.value || !valid() || state.value) return
  const version = versions.value.find((item) => item.id === selected.value)
  if (!version) return
  // 原身份先落盘；受理响应丢失或关闭页面均只能继续此请求。
  state.value = {
    ownerId,
    deckId: props.deck.id,
    versionId: version.id,
    versionSha256: version.sha256,
    createKey: crypto.randomUUID(),
    completionKey: crypto.randomUUID(),
  }
  await resume(false)
}
async function resume(publish: boolean) {
  if (busy.value || !valid() || !state.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const runner = controller()
    const deadline = Date.now() + 30000
    let snapshot = await runner.snapshot()
    // 固定版本是正常后台阶段，只查询已受理的同一请求；关闭或撤权后停止等待，避免迟到生成文件。
    while (snapshot.state === 'waiting_browser' && snapshot.phase === 'freeze') {
      run.value = snapshot
      notice.value = '正在准备所选历史版本…'
      if (Date.now() >= deadline) {
        notice.value = '所选历史版本仍在准备中，请稍后核对并准备原 PPTX。'
        return
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 500))
      if (!valid()) return
      snapshot = await runner.snapshot()
    }
    if (publish) notice.value = '正在上传并发布所选历史版本…'
    let result = publish ? await runner.publish() : await runner.prepare()
    if (!valid()) return
    if (publish && result.state === 'verifying') {
      const publishDeadline = Date.now() + 30000
      run.value = result
      notice.value = '正在发布所选历史版本…'
      // 完成登记已受理，后续只读取同一导出；让短暂后台发布直接交接到可下载历史。
      while (result.state === 'verifying' && Date.now() < publishDeadline) {
        await new Promise<void>((resolve) => setTimeout(resolve, 500))
        if (!valid()) return
        result = await runner.snapshot()
      }
      if (!valid()) return
      if (result.state === 'failed' || result.state === 'canceled')
        throw new Error(result.error?.message ?? '导出已失败或取消，请核对任务。')
    }
    run.value = result
    triggerRef(state)
    if (publish) {
      notice.value =
        result.state === 'completed' ? '正式历史文件已发布。' : '文件已交后台发布，请核对发布状态。'
      emit('published')
    } else if (state.value.blob) {
      // 本地文件与后台完成请求绑定同一SHA-256，不在上传失败后重新编译。
      if (state.value.upload?.input.sha256 !== (await fileSha256(state.value.blob)))
        throw new Error('本地PPTX与原摘要不一致。')
      if (!valid()) return
      const { saveAs } = await import('file-saver')
      if (!valid()) return
      saveAs(state.value.blob, state.value.upload!.input.filename)
      notice.value = '已下载本地PPTX；上传并发布成功后才有服务器历史文件。'
    } else notice.value = '历史已发布，请从下方记录下载。'
  } catch (value) {
    await failure(value)
  } finally {
    if (active) busy.value = false
  }
}
async function refresh() {
  if (busy.value || !valid() || !state.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await controller().snapshot()
    if (!valid()) return
    run.value = result
    // 原请求的最新状态也刷新下方历史，避免本地面板与旧列表给出矛盾提示。
    emit('published')
    if (result.state === 'completed') {
      notice.value = '正式历史文件已发布。'
    }
  } catch (value) {
    await failure(value)
  } finally {
    if (active) busy.value = false
  }
}
async function reset() {
  if (
    busy.value ||
    !valid() ||
    !run.value ||
    !['completed', 'failed', 'canceled'].includes(run.value.state)
  )
    return
  busy.value = true
  try {
    await removeExportRecovery(ownerId, props.deck.id)
    if (!valid()) return
    state.value = null
    run.value = null
    notice.value = ''
    error.value = ''
  } catch (value) {
    await failure(value)
  } finally {
    if (active) busy.value = false
  }
  if (valid() && !state.value) await loadVersions(false)
}
onMounted(async () => {
  try {
    const recovered = await readExportRecovery(ownerId, props.deck.id)
    if (!valid()) return
    state.value = recovered
    if (recovered) await refresh()
    else await loadVersions(false)
  } catch (value) {
    await failure(value)
  }
})
onBeforeUnmount(() => {
  active = false
})
</script>
<style scoped>
.browser-export {
  margin: 20px 0;
  padding: 20px;
}
.browser-export h3 {
  margin-top: 0;
  font-size: 21px;
}
.browser-export select {
  display: block;
  width: 100%;
  margin: 8px 0 16px;
}
.browser-export p {
  overflow-wrap: anywhere;
}
/* 固定版本、浏览器文件与后台发布是三个实际步骤，不能把本地下载误写成历史已发布。 */
.export-stages {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  list-style: none;
  padding: 0;
  margin: 20px 0;
}
.export-stages li {
  padding: 8px 12px;
  border-left: 3px solid #d3dce8;
  background: #f7f9fc;
  color: #52647d;
  font-size: 15px;
}
.export-stages li[aria-current='step'] {
  color: #3157d5;
  border-color: #3157d5;
  background: #eef3ff;
}
</style>
