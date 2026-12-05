import { translate } from './messages'
import { onBeforeUnmount, watch } from 'vue'
import { useBackgroundPolling } from '../shared/background-polling'
import { eventSourceUrl } from '../shared/runtime-protocol'
import type { EditorDocument } from './use-editor-document'

/** 没有事件通知时，隔多久核对一次服务器上的正文状态。 */
const interval = 5000

/**
 * 让画布跟上服务器：正文能不能写、有没有别处的新修改。
 * 事件流只负责通知，每次通知、重连以及定时都重新读取权威快照；标签页不可见时停表，回来立即补一次。
 * 须在组件 setup 中调用。
 */
export function useEditorSync(doc: EditorDocument, deckId: string) {
  let stream: EventSource | undefined,
    checking = false,
    started = false
  const polling = useBackgroundPolling({
    nextDelay: () =>
      started && doc.eligible() && !doc.loading && !doc.loadError ? interval : null,
    read: check,
  })

  /** 读取服务器上的正文状态：写入资格变了就切换只读，没有未确认编辑时把新的正文换进画布。 */
  async function check() {
    if (!doc.eligible() || doc.loading || doc.loadError) return
    if (doc.busy || doc.autoSaving || checking) {
      // 保存途中让出这一轮，周期核对照常继续：不指望占用方结束时一定会补查。
      polling.schedule()
      return
    }
    checking = true
    polling.stop()
    try {
      const snapshot = await doc.readWorkspace()
      if (!doc.eligible()) return
      if (snapshot.deck.ownerId !== doc.ownerId || snapshot.deck.id !== deckId)
        throw new Error(translate('文稿归属发生变化'))
      // 读取途中可能完成了一次本地保存，旧快照不能把已确认的新修订退回去。
      if (snapshot.documentModel.contentRevision < (doc.revision ?? 0)) return
      const writable = snapshot.writeControl.mode === 'editable'
      doc.serverHistory = snapshot.operationHistory
      if (!writable && doc.editable) {
        await doc.settleInput()
        doc.editable = false
        doc.notice = translate('服务器已将正文设为只读，本地未确认编辑保留为草稿。')
      }
      await doc.capture()
      await doc.settled()
      const clean = () =>
        doc.eligible() &&
        !doc.busy &&
        !doc.autoSaving &&
        !doc.pending &&
        !doc.versionPending &&
        !doc.unsavedView
      // 保存回执可能已合并其他窗口的修改：队列的修订更新了，不代表画布已经显示这些内容。
      const differs = snapshot.documentModel.contentRevision !== doc.shownRevision()
      if (clean() && (differs || (!doc.editable && writable)))
        await doc.replaceCleanView(snapshot.documentModel, clean)
      if (clean()) doc.editable = writable
    } catch (failure) {
      if (!(await doc.revoke(failure)) && doc.eligible())
        doc.error =
          failure instanceof Error
            ? failure.message
            : translate('正文状态核对失败，本地草稿已保留。')
    } finally {
      checking = false
      polling.schedule()
    }
  }

  function stop() {
    started = false
    polling.stop()
    stream?.close()
    stream = undefined
  }
  /** 正文读取成功后开始跟进。 */
  function start() {
    stop()
    started = true
    // 事件只通知；订阅、重置和重连都重新读取权威快照，断线期间仍有周期核对。
    stream = new EventSource(eventSourceUrl(`/api/v1/decks/${deckId}/events`))
    for (const type of ['resource.changed', 'stream.reset', 'open', 'error'])
      stream.addEventListener(type, () => void check())
    polling.schedule()
  }

  // 访问被拒绝后立刻停下，不再向服务器发请求。
  watch(
    () => doc.denied,
    (denied) => {
      if (denied) stop()
    },
    { flush: 'sync' }
  )
  onBeforeUnmount(stop)

  return {
    check,
    start,
    stop,
    /** 正在核对：自动保存据此让出，等这一轮结束。 */
    checking: () => checking,
  }
}

export type EditorSync = ReturnType<typeof useEditorSync>
