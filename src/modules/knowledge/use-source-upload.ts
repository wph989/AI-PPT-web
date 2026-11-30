import { onBeforeUnmount, reactive } from 'vue'
import type { KnowledgeBase, SourceDocument } from '@aippt/protocol/types'
import { isDefinitiveRejection } from '../shared/api'
import { fileSha256 } from '../shared/asset-upload'
import { useSession } from '../identity/session'
import { resumeSourceUpload, type SourceUpload } from './source-upload'
import {
  readSourceUpload,
  removeSourceUpload,
  saveSourceUpload,
  SourceUploadConflictError,
} from './source-upload-recovery'

export interface UploadEntry {
  id: string
  file: File
  title: string
  status: 'pending' | 'uploading' | 'accepted' | 'failed' | 'unknown'
  message: string
  taskId?: string
}
interface SourceUploadOptions {
  knowledge(): KnowledgeBase
  /** 当前账号能否添加或替换原件。 */
  canManage(): boolean
  /** 有资料被受理：由工作区重读列表并通知外层。 */
  accepted(): Promise<unknown>
  /** 失败交给工作区判断是否属于撤权并做相应清理；说明文字由这里呈现。 */
  failed(failure: unknown): void
}

const mimeTypes: Record<string, string> = {
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  pdf: 'application/pdf',
}
const baseName = (name: string) => name.replace(/\.[^.]+$/, '')

/**
 * 资料原件的上传流程：选择文件、逐份上传、结果未知时保留原请求核对、从本地记录恢复。
 * 每份原件的落盘、原键和登记判定在 source-upload.ts 与 source-upload-recovery.ts，这里只编排界面状态。
 * 须在组件 setup 中调用。
 */
export function useSourceUpload(options: SourceUploadOptions) {
  const session = useSession()
  const ownerId = session.me?.user.id ?? ''
  const state = reactive({
    /** 上传窗口是否打开。 */
    open: false,
    /** 有上传、核对或结束本地记录正在进行。 */
    busy: false,
    /** 正在读取本地保留的上传记录；期间不能开始新的上传。 */
    recovering: false,
    /** 上次请求的结果还没有确认，须先核对。 */
    unknown: false,
    /** 待核对的请求可以直接结束：资料登记还没有发出，或已被明确拒绝。 */
    canDiscard: false,
    /** 本地上传记录没有读出来：不清楚上次上传是否还要核对，先不允许开始新的上传。 */
    recoveryError: '',
    error: '',
    notice: '',
    phase: '',
    title: '',
    file: null as File | null,
    queue: [] as UploadEntry[],
    replacing: null as SourceDocument | null,
    uploaded: 0,
    total: 0,
  })
  let active = true
  let record: SourceUpload | null = null
  let queueEntry: UploadEntry | null = null
  // 多文件队列进行中：受理的资料等队列停下来再一起通知。
  let queueRunning = false,
    listStale = false
  // 上一次按文件名自动填入的标题；用户改过以后，换文件不再覆盖。
  let autoTitle = ''
  const valid = () => active && session.me?.user.id === ownerId && options.canManage()
  onBeforeUnmount(() => {
    active = false
  })

  function fail(failure: unknown) {
    options.failed(failure)
    state.error = failure instanceof Error ? failure.message : '资料操作失败'
  }
  function reset() {
    state.file = null
    state.title = ''
    autoTitle = ''
    state.replacing = null
    state.phase = ''
    state.uploaded = 0
    state.total = 0
    record = null
    state.canDiscard = false
  }
  function restore(saved: SourceUpload | null) {
    reset()
    record = saved
    state.unknown = !!saved
    if (saved) {
      state.open = true
      state.title = saved.title
      state.canDiscard = !saved.source || !!saved.sourceRejected
      state.phase = '已恢复原件与原请求，请核对上次请求继续。'
    }
  }
  async function handleFailure(failure: unknown) {
    const knowledge = options.knowledge()
    if (failure instanceof SourceUploadConflictError && valid()) {
      try {
        const saved = await readSourceUpload(ownerId, knowledge.id, knowledge.workspaceId)
        if (!valid()) return
        // 冲突后只展示最新请求，不自动接续其他页面的上传，也不再次覆盖它。
        restore(saved)
        state.notice = saved
          ? '其他页面已有上传或更新了进度。已恢复该请求，请先核对，再重新选择本次原件。'
          : '原上传记录已结束，请刷新资料核对结果。'
      } catch (readFailure) {
        if (active) fail(readFailure)
      }
      return
    }
    if (active) fail(failure)
  }
  async function resume() {
    const current = record
    if (!current || !valid()) return
    state.unknown = true
    try {
      const result = await resumeSourceUpload(
        current,
        () => saveSourceUpload(current, valid),
        valid,
        (message, count) => {
          state.phase = message
          state.total = current.blob.size
          state.uploaded = count ?? state.uploaded
        }
      )
      if (!valid()) return
      if (!result) {
        if (queueEntry) {
          queueEntry.status = 'unknown'
          queueEntry.message = '后台验证中，请核对原请求'
        }
        return
      }
      if (queueEntry) {
        queueEntry.status = 'accepted'
        queueEntry.message = '解析已受理'
        queueEntry.taskId = result.taskId
      }
      await removeSourceUpload(current, valid)
      if (!valid()) return
      state.unknown = false
      reset()
      // 多文件需继续展示逐项结果及关联任务，不能在首份受理后收起整个上传窗口。
      if (state.queue.length <= 1) {
        state.open = false
        state.queue = []
      }
      state.notice = '资料解析已受理，刷新列表查看处理结果。'
      if (queueRunning) listStale = true
      else await options.accepted()
    } finally {
      // 已发出的资料登记可能成功，任何重放错误都不能释放其原请求身份。
      state.canDiscard = !!record && (!record.source || !!record.sourceRejected)
    }
  }
  async function uploadFile() {
    if (
      !state.file ||
      !valid() ||
      state.unknown ||
      state.busy ||
      state.recovering ||
      state.recoveryError
    )
      return
    state.busy = true
    state.error = ''
    state.notice = ''
    try {
      const original = state.file,
        knowledge = options.knowledge()
      if (!original.size || original.size > 268435456)
        throw new Error('请选择非空且不超过256MiB的原件。')
      const mimeType = mimeTypes[original.name.split('.').pop()?.toLowerCase() ?? '']
      if (!mimeType) throw new Error('不支持的原件格式。')
      state.phase = '计算原件摘要…'
      const digest = await fileSha256(original)
      if (!valid()) return
      record = {
        ownerId,
        knowledgeId: knowledge.id,
        workspaceId: knowledge.workspaceId,
        blob: original,
        title: state.title.trim(),
        replacing: state.replacing
          ? { id: state.replacing.id, revision: state.replacing.revision }
          : null,
        input: {
          purpose: 'source',
          filename: original.name,
          mimeType,
          sizeBytes: original.size,
          sha256: digest,
          visibility: knowledge.visibility,
          ...(knowledge.workspaceId ? { workspaceId: knowledge.workspaceId } : {}),
        },
        createKey: crypto.randomUUID(),
        completeKey: crypto.randomUUID(),
        sourceKey: crypto.randomUUID(),
      }
      await resume()
    } catch (failure) {
      await handleFailure(failure)
      // 资料登记还没有发出或已被明确拒绝时，服务器的明确拒绝可以直接结束这次上传。
      if (record && state.canDiscard && isDefinitiveRejection(failure) && valid()) {
        await removeSourceUpload(record, valid)
        state.unknown = false
        reset()
      }
      if (queueEntry) {
        queueEntry.status = state.unknown ? 'unknown' : 'failed'
        queueEntry.message = state.unknown ? '结果待核对，保留原请求' : state.error
      }
    } finally {
      state.busy = false
    }
  }
  /** 选定待上传的原件。超过上限时不接受并返回 false，由文件框自己清空。 */
  function select(selected: File[]) {
    if (selected.length > 100) {
      state.error = '一次最多选择100份资料，请减少文件数量。'
      state.file = null
      state.queue = []
      return false
    }
    state.queue = selected.map((original) => ({
      id: crypto.randomUUID(),
      file: original,
      title: baseName(original.name),
      status: 'pending',
      message: '等待上传',
    }))
    state.file = selected[0] ?? null
    const name = state.file ? baseName(state.file.name) : ''
    if (name && (!state.title || state.title === autoTitle)) {
      state.title = name
      autoTitle = name
    }
    return true
  }
  function setTitle(value: string) {
    state.title = value
  }
  async function submit() {
    if (state.busy || state.unknown || !valid()) return
    if (state.queue.length <= 1) {
      queueEntry = state.queue[0] ?? null
      if (queueEntry) queueEntry.title = state.title.trim()
      await uploadFile()
      queueEntry = null
      return
    }
    // 每份原件仍走已有落盘/原键流程；未确认登记暂停队列，明确拒绝的文件不阻塞其他文件。
    queueRunning = true
    try {
      for (const entry of state.queue.filter((value) => value.status === 'pending')) {
        queueEntry = entry
        state.file = entry.file
        state.title = entry.title
        entry.status = 'uploading'
        entry.message = '正在上传'
        await uploadFile()
        if (state.unknown || !valid()) break
      }
    } finally {
      queueEntry = null
      queueRunning = false
      // 上传窗口盖着列表，队列停下来（全部处理完或需要核对）再通知一次即可。
      if (listStale && active) {
        listStale = false
        await options.accepted()
      }
    }
  }
  async function retry(entry: UploadEntry) {
    entry.status = 'pending'
    state.file = entry.file
    state.title = entry.title
    queueEntry = entry
    await uploadFile()
    queueEntry = null
  }
  /** 未知结果解除后，队列里还没传的文件接着传。 */
  async function continueQueue() {
    if (!state.unknown && state.queue.some((value) => value.status === 'pending')) await submit()
  }
  async function reconcile() {
    if (state.busy || !valid()) return
    state.busy = true
    state.error = ''
    try {
      queueEntry = state.queue.find((value) => value.status === 'unknown') ?? null
      await resume()
    } catch (failure) {
      await handleFailure(failure)
    } finally {
      state.busy = false
      queueEntry = null
    }
    await continueQueue()
  }
  async function discard() {
    if (state.busy || !state.canDiscard || !record || !valid()) return
    // 删除本地记录期间互斥核对操作，避免已结束上传又被并发接续登记成资料。
    state.busy = true
    try {
      await removeSourceUpload(record, valid)
      if (!active) return
      state.unknown = false
      const entry = state.queue.find((value) => value.status === 'unknown')
      if (entry) {
        entry.status = 'failed'
        entry.message = '本次上传已结束，可重新准备'
      }
      reset()
      state.error = ''
    } catch (failure) {
      await handleFailure(failure)
    } finally {
      state.busy = false
    }
    await continueQueue()
  }
  /** 不能开始新的上传时的原因；空串表示可以。 */
  function startBlock() {
    if (state.recoveryError) return '本地上传记录读取成功后才能添加或替换原件'
    if (state.recovering) return '正在读取本地保留的上传记录'
    return state.busy ? '当前上传处理完成后才能开始新的上传' : ''
  }
  function show() {
    if (!options.canManage() || (startBlock() && !state.unknown)) return
    state.open = true
  }
  function replace(item: SourceDocument) {
    if (!options.canManage() || state.unknown || startBlock()) return
    state.open = true
    state.queue = []
    state.replacing = item
    state.title = item.title
    autoTitle = ''
    state.file = null
    state.notice = ''
  }
  /** 回到添加模式，放弃对某份资料的替换。 */
  function cancelReplace() {
    if (!state.busy && !state.unknown) reset()
  }
  function close() {
    if (state.busy) return
    state.open = false
    // 没有待核对的请求时，关闭就是放弃这次选择：下次打开是一张新表单，不会停留在上一次的替换对象上。
    if (!state.unknown) {
      reset()
      state.queue = []
      state.error = ''
    }
  }
  /** 读取本地保留的上传记录；期间不允许开始新的上传，以免与待核对的原请求撞车。 */
  async function recover() {
    if (state.busy || state.recovering || !options.canManage()) return
    const knowledge = options.knowledge()
    state.recovering = true
    state.recoveryError = ''
    try {
      const saved = await readSourceUpload(ownerId, knowledge.id, knowledge.workspaceId)
      if (active && saved && valid()) restore(saved)
    } catch (failure) {
      if (active) {
        const reason = failure instanceof Error ? `（${failure.message}）` : ''
        state.recoveryError = `本地上传记录没有读取成功${reason}。为避免重复登记，暂时不能在这个知识库上传或替换原件；资料列表和其他操作不受影响。`
      }
    } finally {
      state.recovering = false
    }
  }
  /** 失去读取资格：收起界面上的上传状态；本地记录不动。 */
  function revoke() {
    reset()
    state.queue = []
    state.open = false
    state.unknown = false
  }
  return Object.assign(state, {
    select,
    setTitle,
    submit,
    retry,
    reconcile,
    discard,
    startBlock,
    show,
    replace,
    cancelReplace,
    close,
    recover,
    revoke,
  })
}
export type SourceUploadModel = ReturnType<typeof useSourceUpload>
