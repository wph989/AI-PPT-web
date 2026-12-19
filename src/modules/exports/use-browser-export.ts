import { translate } from './messages'
import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  triggerRef,
  watch,
} from 'vue'
import type { Deck, DeckVersion, ExportRun, Task } from '@aippt/protocol/types'
import { useSession } from '../identity/session'
import { api, isAccessDenied } from '../shared/api'
import { fileSha256 } from '../shared/asset-upload'
import { useAppendList } from '../shared/cursor-list'
import { readDeckVersions } from '../shared/deck-versions'
import { formatDateTime } from '../shared/format'
import { pollWhile } from '../shared/wait-until'
import { BrowserExport, exportWaitLimit } from './browser-export'
import {
  readExportRecovery,
  removeExportRecovery,
  saveExportRecovery,
  type ExportRecovery,
} from './export-recovery'
import { exportCreateActions, exportStateNames } from './export-state'

/** 后台还在固定所选的保存版本：这期间没有可用的导出输入，不能生成文件。 */
const freezing = (run: ExportRun) => run.state === 'waiting_browser' && run.phase === 'freeze'

interface BrowserExportOptions {
  /** 要导出的文稿；面板存在期间始终是同一份。 */
  deck(): Deck
  /** 服务器上的导出记录有了变化，外面的历史列表该重读了。 */
  onChanged(): void
}

/**
 * 在浏览器里导出一个保存版本：选版本、生成 PPTX、上传并发布到导出历史。
 * 原请求和生成的文件随本地恢复记录保存，关闭后再打开接着原请求走；同一时间只做一件事。
 * 须在组件 setup 中调用。
 */
export function useBrowserExport(options: BrowserExportOptions) {
  const session = useSession(),
    ownerId = session.me!.user.id
  const deckId = () => options.deck().id
  let active = true

  /** 服务器已拒绝访问：本地记录和文件随之清除，面板不再提供动作。 */
  const denied = ref(false)
  const allowed = computed(
    () =>
      !denied.value &&
      session.me?.user.id === ownerId &&
      exportCreateActions.every((action) => session.me!.personalActions.includes(action))
  )
  const valid = () => active && allowed.value
  /** 没有保存版本时引导去保存一份；那条路要经过会话页和编辑器。 */
  const canSaveVersion = computed(() =>
    ['deck.read', 'deck.edit', 'deck.save', 'authoring.read'].every((action) =>
      session.me?.personalActions.includes(action)
    )
  )

  /** 本次导出的原请求，随本地恢复记录保存；没有时处于选择版本的阶段。 */
  const state = shallowRef<ExportRecovery | null>(null)
  /** 原请求在服务器上的最新状态；还没核对过时没有。 */
  const run = shallowRef<ExportRun | null>(null)
  const selected = ref(''),
    error = ref(''),
    notice = ref('')
  /** 正在对原请求做一件事。起步先读本地恢复记录，读完之前不能当成“没有进行中的导出”。 */
  const working = ref(true)

  const versions = useAppendList<DeckVersion>({
    canRead: valid,
    async read(cursor) {
      const merged: DeckVersion[] = []
      let next: string | null = cursor ?? null
      for (let pageIndex = 0; pageIndex < 10; pageIndex += 1) {
        const page = await readDeckVersions(deckId(), next)
        merged.push(...page.items)
        next = page.nextCursor ?? null
        if (!next) break
      }
      return { items: merged, nextCursor: next }
    },
    key: (version) => version.id,
    get failureText() {
      return translate('exports.versionsReadFailed')
    },
    // 失败统一交给 failed 呈现：失去访问时它还要清掉列表和本地记录。
    onFailure: (failure) => void failed(failure),
  })
  const busy = computed(() => working.value || versions.busy.value)
  const versionOptions = computed(() =>
    versions.items.value.map((version) => ({
      id: version.id,
      label: translate('exports.versionOption', {
        date: formatDateTime(version.createdAt),
        revision: version.contentRevision,
        count: version.snapshot.model.slideOrder.length,
      }),
    }))
  )
  // 选中的版本不在读到的列表里了：回到未选择，不能拿一个看不见的版本去导出。
  watch(versions.items, (items) => {
    if (!items.some((version) => version.id === selected.value)) selected.value = ''
  })

  /** 0 选择保存版本，1 准备 PPTX，2 发布与下载。 */
  const stage = computed(() => {
    if (!state.value) return 0
    return !run.value || run.value.state === 'waiting_browser' ? 1 : 2
  })
  const status = computed(() => {
    const record = state.value
    if (!record) return ''
    let name = record.terminal
      ? translate('exports.exportNotAccepted')
      : translate('exports.exportNeedsVerification')
    if (run.value) name = exportStateNames[run.value.state]
    return name + (record.blob ? translate('exports.localFileRetained') : '')
  })
  // 服务器已给出最终结果，或原请求按原身份已无法继续时，才允许结束并清除本地记录。
  const finished = computed(
    () =>
      !!state.value?.terminal || (!!run.value && ['failed', 'canceled'].includes(run.value.state))
  )
  /** “上传并发布历史”现在不能用的原因；可用时为空。 */
  const publishReason = computed(() => {
    if (busy.value) return translate('exports.waitForOriginal')
    if (run.value?.state === 'verifying') return translate('exports.filePublishing')
    return run.value?.state === 'failed' || run.value?.state === 'canceled'
      ? translate('exports.endFailedExport')
      : ''
  })

  async function persist() {
    if (!state.value || !valid()) throw new Error(translate('exports.exportAccessChanged'))
    await saveExportRecovery(state.value, valid)
    if (valid()) triggerRef(state)
  }
  /** 用所选版本的副本生成 PPTX：只读固定版本，PPTist 的活动 store、当前页和用户手改都不参与。 */
  async function generate(version: DeckVersion): Promise<Blob> {
    const [{ toPptistDocument }, { loadDocumentResources }, { default: useExport }] =
      await Promise.all([
        import('../editor/pptist-adapter'),
        import('../editor/document-resources'),
        import('@/hooks/useExport'),
      ])
    const model = version.snapshot.model
    // PptxGenJS 只能内嵌图片字节，不能引用当前页面里的临时地址。
    const resources = await loadDocumentResources(model, valid, { images: 'data-url' })
    try {
      if (!valid()) throw new Error(translate('exports.exportAccessChanged'))
      const document = toPptistDocument(model, resources.images)
      const exporter = useExport({
        kind: 'document',
        model,
        slides: document.slides,
        theme: document.theme,
        title: options.deck().title,
        viewportSize: document.width,
        pageSizePt: model.pageSize,
        sourceSha256: version.sha256,
      })
      const blob = await exporter.exportPPTX(document.slides, false, true)
      if (!(blob instanceof Blob)) throw new Error(translate('exports.missingPptx'))
      return blob
    } finally {
      resources.release()
    }
  }
  const runner = (record: ExportRecovery) => new BrowserExport(record, persist, valid, generate)

  async function failed(failure: unknown) {
    if (!active) return
    let cleanup = ''
    if (isAccessDenied(failure)) {
      denied.value = true
      state.value = null
      run.value = null
      selected.value = ''
      versions.clear()
      await removeExportRecovery(ownerId, deckId()).catch(() => {
        cleanup = translate('exports.cleanupFailed')
      })
    }
    if (!active) return
    // 终止原因已随恢复记录保存并单独呈现，不再重复成一条普通错误。
    if (state.value?.terminal) {
      triggerRef(state)
      return
    }
    error.value =
      (failure instanceof Error ? failure.message : translate('exports.exportUnknown')) + cleanup
  }
  /** 清除本地的原请求和文件，回到选择版本。发布完成后服务器已持有同一文件，不必再手动结束。 */
  async function end(message = '') {
    await removeExportRecovery(ownerId, deckId())
    if (!valid()) return
    state.value = null
    run.value = null
    error.value = ''
    notice.value = message
  }
  /** 对原请求做一件事。同一时间只做一件，失败统一呈现；做完若已回到选择版本的阶段，重读版本列表。 */
  async function act(work: (record: ExportRecovery) => Promise<void>) {
    const record = state.value
    if (busy.value || !valid() || !record) return
    working.value = true
    error.value = ''
    try {
      await work(record)
    } catch (failure) {
      await failed(failure)
    } finally {
      if (active) working.value = false
    }
    if (valid() && !state.value) await versions.reload()
  }

  /** 把已生成的文件存到本地。它和发布用的是同一份文件，摘要对不上就不交出去。 */
  async function saveLocal(record: ExportRecovery) {
    const { blob, upload } = record
    if (!blob || !upload || upload.input.sha256 !== (await fileSha256(blob)))
      throw new Error(translate('exports.localDigestMismatch'))
    if (!valid()) return
    const { saveAs } = await import('file-saver')
    if (!valid()) return
    saveAs(blob, upload.input.filename)
    notice.value = translate('exports.localDownloaded')
  }
  /** 接着原请求往下走：publish 为真时上传并发布，否则准备本地文件并存到本地。 */
  const resume = (publish: boolean) =>
    act(async (record) => {
      notice.value = ''
      const request = runner(record)
      const read = async () => {
        const snapshot = await request.snapshot()
        run.value = snapshot
        return snapshot
      }
      let current = await read()
      if (freezing(current)) {
        // 固定版本是正常的后台阶段：只查询已受理的同一请求，等它结束再生成文件。
        notice.value = translate('exports.preparingVersion')
        current = await pollWhile(current, read, freezing, exportWaitLimit)
        if (freezing(current)) {
          notice.value = translate('exports.versionPreparing')
          return
        }
      }
      if (publish) notice.value = translate('exports.uploadingVersion')
      current = publish ? await request.publish(current) : await request.prepare(current)
      if (!valid()) return
      if (publish && current.state === 'verifying') {
        run.value = current
        notice.value = translate('exports.publishingVersion')
        // 完成登记已受理，后续只读取同一导出：短暂的后台发布直接交接到可下载的历史。
        current = await pollWhile(
          current,
          read,
          (snapshot) => snapshot.state === 'verifying',
          exportWaitLimit
        )
        if (current.state === 'failed' || current.state === 'canceled')
          throw new Error(current.error?.message ?? translate('exports.terminated'))
      }
      run.value = current
      triggerRef(state)
      if (current.state === 'completed') {
        options.onChanged()
        await end(translate('exports.historyPublished'))
      } else if (publish) {
        notice.value = translate('exports.fileSubmitted')
        options.onChanged()
      } else if (record.blob) await saveLocal(record)
      else notice.value = translate('exports.fileValidating')
    })
  /** 读取原请求的最新状态；已经发布完成就结束本次导出。 */
  const refresh = () =>
    act(async (record) => {
      const current = await runner(record).snapshot()
      if (!valid()) return
      run.value = current
      // 原请求的最新状态也刷新外面的历史，避免面板与旧列表给出矛盾的提示。
      options.onChanged()
      if (current.state === 'completed') await end(translate('exports.historyPublished'))
    })
  const canControlTask = computed(
    () =>
      !!session.me?.personalActions.includes('task.read') &&
      !!session.me?.personalActions.includes('task.control')
  )
  const canCancel = computed(
    () =>
      canControlTask.value &&
      !!run.value?.taskId &&
      ['waiting_browser', 'verifying'].includes(run.value.state)
  )
  /** 取消进行中的导出任务并刷新导出状态。 */
  const cancel = () =>
    act(async () => {
      if (!canCancel.value || !run.value?.taskId) return
      const currentTask = await api.request<Task>(`/tasks/${run.value.taskId}`, {
        schema: 'Task',
      })
      if (!valid()) return
      if (!currentTask.etag) throw new Error(translate('exports.missingTaskRevision'))
      await api.request(`/tasks/${run.value.taskId}/controls`, {
        method: 'POST',
        etag: currentTask.etag,
        body: { action: 'cancel', commandId: crypto.randomUUID() },
        schema: 'TaskCommand',
      })
      if (!valid()) return
      const snapshot = await runner(state.value!).snapshot()
      if (!valid()) return
      run.value = snapshot
      options.onChanged()
      notice.value = translate('exports.exportCanceled')
    })
  /** 结束一次已经无法继续的导出：清除本地记录，回到选择版本。 */
  const reset = () =>
    act(async () => {
      if (finished.value) await end()
    })
  async function start() {
    if (busy.value || !valid() || state.value) return
    const version = versions.items.value.find((item) => item.id === selected.value)
    if (!version) return
    // 先定下原请求的身份：受理响应丢失或中途关闭页面，之后都只能接着这一个请求走。
    state.value = {
      ownerId,
      deckId: deckId(),
      versionId: version.id,
      versionSha256: version.sha256,
      createKey: crypto.randomUUID(),
      completionKey: crypto.randomUUID(),
    }
    await resume(false)
  }
  async function reloadVersions() {
    if (busy.value) return
    error.value = ''
    await versions.reload()
  }
  async function moreVersions() {
    if (busy.value) return
    error.value = ''
    await versions.more()
  }

  onMounted(async () => {
    try {
      const recovered = await readExportRecovery(ownerId, deckId())
      if (valid()) state.value = recovered
    } catch (failure) {
      await failed(failure)
    } finally {
      if (active) working.value = false
    }
    // 有原请求先核对它；没有（或本地记录已不能用）就读版本，等用户选择。
    if (state.value) await refresh()
    else if (valid()) await versions.reload()
  })
  onBeforeUnmount(() => {
    active = false
  })

  return reactive({
    allowed,
    canSaveVersion,
    state,
    run,
    stage,
    status,
    finished,
    publishReason,
    versions: versionOptions,
    hasMoreVersions: computed(() => !!versions.nextCursor.value),
    selected,
    busy,
    error,
    notice,
    reloadVersions,
    moreVersions,
    canCancel,
    start,
    resume,
    refresh,
    cancel,
    reset,
  })
}

export type BrowserExportModel = ReturnType<typeof useBrowserExport>
