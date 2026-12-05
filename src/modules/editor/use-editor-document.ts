import { translate } from './messages'
import { computed, nextTick, onBeforeUnmount, provide, reactive, ref, shallowRef } from 'vue'
import type { DocWriteElement, DocumentModel, WorkspaceSnapshot } from '@aippt/protocol/types'
import { diffDocumentModels } from '@aippt/protocol/diff'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import { useSlidesStore } from '@/store'
import { useSession } from '../identity/session'
import { api, ApiError } from '../shared/api'
import { loadDocumentResources } from './document-resources'
import { editorRecoveryStore, readEditorRecovery, removeEditorRecovery } from './editor-recovery'
import {
  createPptistIdentityMap,
  fromPptistDocument,
  toPptistDocument,
  type PptistDocument,
} from './pptist-adapter'
import { cloudBrandProtectionKey, cloudLinkedConnectorKey } from './pptist-context'
import {
  createEditorRecovery,
  DocumentSaveQueue,
  editorTransport,
  type EditorRecovery,
} from './save-queue'

interface EditorDocumentOptions {
  deckId: string
  /** 取画布当前的画面；画布没有挂载（读取中、只读或无权限）时没有。 */
  capture(): PptistDocument | undefined
}

/**
 * 一次在线编辑的文档会话：读到的是哪份正文、画布显示的是什么、现在能不能改。
 * 画布上的改动先在这里收成本地草稿（落进保存队列），再由保存流程交给服务器；
 * 服务器上的新结果只在没有未确认编辑时才换进画布。须在组件 setup 中调用。
 */
export function useEditorDocument(options: EditorDocumentOptions) {
  const { deckId } = options
  const session = useSession(),
    ownerId = session.me!.user.id
  const slides = useSlidesStore()
  let active = true

  /** 服务器已拒绝访问：此后不再显示正文，也不再发请求。 */
  const denied = ref(false)
  const canEdit = computed(
    () =>
      !denied.value &&
      session.me?.user.id === ownerId &&
      ['deck.read', 'deck.edit'].every((action) => session.me!.personalActions.includes(action))
  )
  const canSave = computed(
    () => canEdit.value && !!session.me?.personalActions.includes('deck.save')
  )
  /** 仍然挂载且仍有编辑权限；每一步等待之后都要重新确认。 */
  const eligible = () => active && canEdit.value

  const title = ref(''),
    loading = ref(true),
    /** 正文读取失败的原因：与无权限、只读分开呈现，并可重新读取。 */
    loadError = ref(''),
    /** 服务器允许写入正文；生成、暂停或恢复期间为否。 */
    editable = ref(false),
    error = ref(''),
    notice = ref('')
  /** 正在执行一次由用户发起的写入（保存、撤销重做、放弃冲突），或一次自动保存。 */
  const busy = ref(false),
    autoSaving = ref(false)
  const queue = shallowRef<DocumentSaveQueue | null>(null)
  /** 画布显示的正文；每换进一份权威正文，epoch 加一，画布随之重建。 */
  const view = shallowRef<PptistDocument | null>(null),
    viewEpoch = ref(0),
    initialSlideId = ref<string>()
  const serverHistory = shallowRef<WorkspaceSnapshot['operationHistory']>()
  // 队列是隔离的非响应式对象：下面几项在队列每次变化后由 syncState 抄出来给界面用。
  const pending = ref(0),
    versionPending = ref(false),
    historyPending = ref(false),
    revision = ref<number | null>(null)
  /** 画布上有还没收成本地草稿的改动。 */
  const unsavedView = ref(false),
    /** 撤销或重做已经确认、画布还没换成它的结果：这期间的画面不能当成新的编辑。 */
    historyViewPending = ref(false)

  // 画布每次变化递增脏序号；序号与上次捕获一致时画面没有变化，不必再整稿序列化并比较。
  let dirtySequence = 0,
    capturedSequence = 0
  /** 本地落盘的队尾：每次捕获按先后顺序落进保存队列。 */
  let localWork: Promise<unknown> = Promise.resolve()
  /** 画布内容对应的正文，以及上一次从画布取到的画面：下一次捕获只需找出两者之间的差别。 */
  let viewBasis: DocumentModel | null = null,
    viewProjection: PptistDocument | undefined
  const identities = createPptistIdentityMap()
  /** 画布正在使用的字体和图片：每一批记下它的交还动作，换下一份正文或离开时执行。 */
  const heldResources = new Set<() => void>()

  function releaseResources() {
    for (const release of heldResources) release()
    heldResources.clear()
  }
  /** 读取一份正文用到的字体和图片；画布接管之前归这一次读取持有。 */
  async function loadResources(model: DocumentModel, valid: () => boolean) {
    const resources = await loadDocumentResources(model, valid)
    let adopted = false
    return {
      images: resources.images,
      /** 没有被画布接管的资源交还给浏览器；接管之后再调用没有效果。 */
      release() {
        if (!adopted) resources.release()
      },
      /** 画布开始使用这批资源：改由会话持有，换下一份正文或离开时释放。 */
      adopt() {
        adopted = true
        heldResources.add(resources.release)
      },
    }
  }

  const openQueue = (recovery: EditorRecovery) =>
    new DocumentSaveQueue(
      recovery,
      editorRecoveryStore(ownerId, deckId, eligible),
      editorTransport(deckId),
      eligible
    )
  function syncState() {
    const current = queue.value
    if (!current) return
    pending.value = current.pendingEdits
    versionPending.value = current.versionPending
    historyPending.value = current.historyPending
    revision.value = current.baseline.contentRevision
    if (current.history) serverHistory.value = current.history
  }
  function dropView() {
    view.value = null
    viewBasis = null
    viewProjection = undefined
  }

  // 业务保护取自服务器已确认的正文。队列不是响应式的：确认修订变化时重新读取，不沿用已失效的资格。
  const confirmedElements = (matches: (element: DocWriteElement) => boolean) =>
    computed(() => {
      void revision.value
      return new Set(
        queue.value?.baseline.pages.flatMap((page) =>
          page.elements.filter(matches).map((element) => element.elementId)
        ) ?? []
      )
    })
  provide(
    cloudBrandProtectionKey,
    confirmedElements((element) => !!element.protection.brandPolicyRef)
  )
  provide(
    cloudLinkedConnectorKey,
    confirmedElements(
      (element) =>
        element.kind === 'connector' &&
        [element.content.start, element.content.end].some(
          (endpoint) => endpoint.kind === 'elementAnchor'
        )
    )
  )

  /** 画布内容变了。返回 false 表示这次变化是撤销重做的结果正在换进画布，不算新的编辑。 */
  function markDirty() {
    dirtySequence++
    if (historyViewPending.value) return false
    unsavedView.value = true
    return true
  }
  /** 把画布当前的画面收成本地草稿：与上一次的画面比较，差别落进保存队列。 */
  async function capture() {
    if (historyViewPending.value) return
    if (capturedSequence === dirtySequence) {
      // 没有新的画布变化，只等待在途的本地落盘，调用方看到的顺序与重新捕获时相同。
      await localWork
      return
    }
    const sequence = dirtySequence
    const captured = options.capture()
    if (!captured || !queue.value || !eligible() || !editable.value) return
    capturedSequence = sequence
    unsavedView.value = true
    const saving = queue.value
    const task = localWork.then(async () => {
      if (!eligible() || !viewBasis) return
      const normalized = fromPptistDocument(viewBasis, captured, identities, viewProjection)
      const delta = diffDocumentModels(viewBasis, normalized, {
        completeSlideIds: viewBasis.slideOrder,
      })
      if (delta.changes.length) {
        // 回执读取可能包含其他窗口的无关手改；只将可见编辑意图合并到最新投影，不能用旧整稿反向覆盖。
        await saving.enqueueChanges(delta)
        viewBasis = applyDocumentChanges(viewBasis, delta.basis, delta.changes).model
      }
      viewProjection = captured
      if (!eligible()) return
      unsavedView.value = false
      syncState()
    })
    localWork = task.catch((failure: unknown) => {
      // 这次捕获没有落成草稿，下次核对须重新捕获。
      capturedSequence = -1
      if (eligible())
        error.value = failure instanceof Error ? failure.message : translate('本地草稿保存失败')
    })
    await localWork
  }
  /** 结束正在进行的输入并收成草稿：富文本在失焦时才提交内容，先让它失焦再捕获。 */
  async function settleInput() {
    ;(document.activeElement as HTMLElement | null)?.blur()
    await nextTick()
    await capture()
  }

  /**
   * 把一份没有未确认编辑的权威正文换进画布：撤销重做的结果、别处的修改都走这里。
   * valid 在每一步等待之后重新确认，期间出现了新的编辑就放弃这次替换。
   */
  async function replaceCleanView(model: DocumentModel, valid: () => boolean) {
    const resources = await loadResources(model, valid)
    try {
      await capture()
      if (!valid() || model.contentRevision < (revision.value ?? 0)) return
      const nextView = toPptistDocument(model, resources.images)
      // 换画面时留在正在看的那一页；它已不存在就留在原来的位置上。
      const selectedId = slides.currentSlide?.id
      initialSlideId.value = nextView.slides.some((slide) => slide.id === selectedId)
        ? selectedId
        : nextView.slides[Math.min(slides.slideIndex, Math.max(0, nextView.slides.length - 1))]?.id
      releaseResources()
      resources.adopt()
      queue.value = openQueue(createEditorRecovery(ownerId, model))
      viewBasis = model
      viewProjection = nextView
      view.value = nextView
      viewEpoch.value++
      syncState()
      await nextTick()
      historyViewPending.value = false
    } finally {
      resources.release()
    }
  }

  const readWorkspace = async () =>
    (
      await api.request<WorkspaceSnapshot>(`/decks/${deckId}/workspace`, {
        schema: 'WorkspaceSnapshot',
      })
    ).data

  /**
   * 服务器拒绝了访问（会话失效或权限被收回）：不能当成断网继续显示私密正文。
   * 先让资格失效，迟到的落盘事务随之回滚，再清掉画布和本地草稿。返回这次失败是不是拒绝访问。
   */
  async function revoke(failure: unknown): Promise<boolean> {
    if (!(failure instanceof ApiError) || ![401, 403].includes(failure.status)) return false
    denied.value = true
    editable.value = false
    dropView()
    releaseResources()
    queue.value = null
    title.value = ''
    pending.value = 0
    versionPending.value = false
    historyPending.value = false
    revision.value = null
    unsavedView.value = false
    historyViewPending.value = false
    serverHistory.value = undefined
    notice.value = ''
    error.value = failure.message
    await removeEditorRecovery(ownerId, deckId).catch(() => {
      error.value += translate('；本地缓存清理失败，请清除本站浏览器数据。')
    })
    return true
  }

  /**
   * 读取正文并接上本地草稿；首次进入和失败后的重新读取共用。
   * initial 是入口已经读到的快照，传入则不再请求一次。返回是否读取成功。
   */
  async function load(initial?: WorkspaceSnapshot): Promise<boolean> {
    loading.value = true
    loadError.value = ''
    try {
      const snapshot = initial ?? (await readWorkspace())
      if (!eligible()) return false
      if (snapshot.deck.id !== deckId || snapshot.deck.ownerId !== ownerId)
        throw new Error(translate('文稿归属不一致'))
      title.value = snapshot.deck.title
      serverHistory.value = snapshot.operationHistory
      editable.value = snapshot.writeControl.mode === 'editable'
      const recovery = await readEditorRecovery(ownerId, deckId)
      if (!eligible()) return false
      const draft =
        recovery?.edits.length || recovery?.saveRequest
          ? recovery
          : createEditorRecovery(ownerId, snapshot.documentModel)
      queue.value = openQueue(draft)
      viewBasis = draft.projected
      const resources = await loadResources(draft.projected, eligible)
      if (!eligible()) {
        resources.release()
        return false
      }
      resources.adopt()
      view.value = toPptistDocument(draft.projected, resources.images)
      viewProjection = view.value
      syncState()
      if (draft.edits.length) notice.value = translate('已恢复未确认编辑，保存时先核对原回执。')
      return true
    } catch (failure) {
      if (!(await revoke(failure)) && active) {
        // 半途建立的队列与资源一并收回：失败状态下不留可保存的入口，本地草稿仍在恢复记录中。
        releaseResources()
        queue.value = null
        dropView()
        editable.value = false
        loadError.value = failure instanceof Error ? failure.message : translate('文稿编辑恢复失败')
      }
      return false
    } finally {
      loading.value = false
    }
  }

  /** 离开编辑器之前：保存途中不能走；还没收成草稿的画面离开就丢了，也先留下。 */
  async function prepareClose() {
    if (busy.value || autoSaving.value) return false
    // Esc 关闭同样可能发生在富文本输入中，先让它提交再落本地草稿。
    await settleInput()
    if (unsavedView.value) {
      // 落盘失败的具体原因比这句提示更有用：已有说明时不覆盖。
      error.value ||= translate('当前编辑尚未保存为本地草稿，请先撤销不支持的动作后返回。')
      return false
    }
    return true
  }

  onBeforeUnmount(() => {
    active = false
    releaseResources()
  })

  return reactive({
    ownerId,
    denied,
    canEdit,
    canSave,
    title,
    loading,
    loadError,
    editable,
    error,
    notice,
    busy,
    autoSaving,
    queue,
    view,
    viewEpoch,
    initialSlideId,
    serverHistory,
    pending,
    versionPending,
    historyPending,
    revision,
    unsavedView,
    historyViewPending,
    eligible,
    /** 把队列的最新状态抄给界面；队列每次变化之后调用。 */
    syncState,
    markDirty,
    capture,
    settleInput,
    /** 等在途的本地落盘结束。 */
    settled: () => localWork,
    replaceCleanView,
    /** 收起画布：下一次核对会把服务器上的正文重新换进来。 */
    dropView,
    /** 画布已经显示到的正文修订；没有画面时为 -1。 */
    shownRevision: () => viewBasis?.contentRevision ?? -1,
    readWorkspace,
    revoke,
    load,
    prepareClose,
  })
}

export type EditorDocument = ReturnType<typeof useEditorDocument>
