import { translate } from './messages'
import { computed, nextTick, onBeforeUnmount, provide, reactive, ref, shallowRef, watch } from 'vue'
import type { DocumentModel } from '@aippt/protocol/types'
import { useSnapshotStore } from '@/store'
import { cloudHistoryKey } from './pptist-context'
import type { EditorConflict } from './save-queue'
import type { EditorDocument } from './use-editor-document'
import type { EditorSync } from './use-editor-sync'

/**
 * 把本地草稿变成服务器确认的正文：自动保存、保存正文、保存历史版本、撤销重做，以及冲突后的放弃。
 * 这几条路共用同一个保存队列，同一时间只走一条；每条路结束后都核对一次服务器状态。
 * onChanged 在服务器上的正文确实变了之后调用。须在组件 setup 中调用。
 */
export function useEditorSaving(doc: EditorDocument, sync: EditorSync, onChanged: () => void) {
  const nativeHistory = useSnapshotStore()
  /** 上一次保存没有成功：本地草稿留着，自动保存停下，等用户手动保存核对。 */
  const saveFailed = ref(false)
  /** 保存被服务器拒绝后，供比较的服务器内容和本地草稿。 */
  const conflict = shallowRef<EditorConflict | null>(null)
  /** 换进权威画面的条件：这期间没有出现新的未确认编辑。 */
  const undisturbed = () => doc.eligible() && !doc.pending && !doc.unsavedView

  let idleTimer: ReturnType<typeof setTimeout> | undefined,
    deadlineTimer: ReturnType<typeof setTimeout> | undefined
  function cancelAutosave() {
    clearTimeout(idleTimer)
    clearTimeout(deadlineTimer)
    idleTimer = undefined
    deadlineTimer = undefined
  }
  /** 画布有了新的编辑：短时间内的连续编辑合并成一次，持续输入也在 10 秒内提交一次。 */
  function scheduleAutosave() {
    if (!doc.eligible() || !doc.editable || saveFailed.value) return
    clearTimeout(idleTimer)
    idleTimer = setTimeout(() => void autosave(), 3000)
    deadlineTimer ??= setTimeout(() => void autosave(), 10000)
  }
  async function autosave() {
    cancelAutosave()
    const queue = doc.queue
    if (
      !doc.eligible() ||
      !doc.editable ||
      !queue ||
      saveFailed.value ||
      doc.historyPending ||
      doc.historyViewPending
    )
      return
    if (doc.busy || doc.loading || sync.checking() || doc.autoSaving) {
      idleTimer = setTimeout(() => void autosave(), 500)
      return
    }
    doc.autoSaving = true
    try {
      await doc.capture()
      if (doc.unsavedView)
        throw new Error(doc.error || translate('当前编辑尚未完成安全映射，请保留本地视图。'))
      if (!queue.pendingEdits) return
      await queue.flush()
      if (!doc.eligible()) return
      doc.syncState()
      conflict.value = null
      doc.error = ''
      doc.notice = ''
      onChanged()
    } catch (failure) {
      if (!(await doc.revoke(failure)) && doc.eligible()) {
        doc.syncState()
        saveFailed.value = true
        conflict.value = queue.conflict
        doc.error =
          failure instanceof Error ? failure.message : translate('自动保存失败，请核对原保存请求。')
      }
    } finally {
      doc.autoSaving = false
    }
    await sync.check()
  }

  /** 保存正文；history 为真时在正文确认之后再保存一份完整的历史版本。 */
  async function save(history: boolean) {
    if (
      doc.busy ||
      doc.autoSaving ||
      doc.historyViewPending ||
      !doc.queue ||
      !doc.eligible() ||
      !doc.editable ||
      (history && !doc.canSave)
    )
      return
    cancelAutosave()
    doc.busy = true
    doc.error = ''
    doc.notice = ''
    try {
      // 结束富文本动作后捕获完整视图；手工保存与自动落盘只共用一个队列，不重复提交。
      await doc.settleInput()
      if (doc.unsavedView) throw new Error(translate('当前编辑尚未完成安全映射，请保留本地视图。'))
      const queue = doc.queue
      if (!queue) return
      const recoveringHistory = doc.historyPending
      let confirmed: DocumentModel
      if (history) {
        const version = await queue.saveVersion()
        if (!doc.eligible()) return
        confirmed = version.snapshot.model
        doc.notice = translate('已保存完整历史版本，可用于正式导出与恢复。')
      } else {
        confirmed = await queue.flush()
        if (!doc.eligible()) return
        doc.notice = translate('正文已由服务器确认。')
      }
      doc.syncState()
      if (recoveringHistory) {
        // 丢回执后从保存入口恢复历史动作，也必须完成权威画布同步再交还编辑资格。
        doc.historyViewPending = true
        await doc.replaceCleanView(confirmed, undisturbed)
      }
      saveFailed.value = false
      conflict.value = null
      onChanged()
    } catch (failure) {
      if (!(await doc.revoke(failure)) && doc.eligible()) {
        doc.syncState()
        saveFailed.value = true
        conflict.value = doc.queue?.conflict ?? null
        doc.error =
          failure instanceof Error ? failure.message : translate('保存结果尚未确认，请核对原请求。')
      }
    } finally {
      doc.busy = false
    }
    await sync.check()
  }

  /** 撤销重做走画布自己的动作栈，还是走服务器上已确认的操作。 */
  const localHistory = computed(
    () => !doc.serverHistory || doc.unsavedView || (!!doc.pending && !doc.historyPending)
  )
  const historyReady = computed(
    () =>
      !doc.busy &&
      !doc.autoSaving &&
      !doc.historyViewPending &&
      doc.editable &&
      doc.canEdit &&
      !doc.historyPending
  )
  const canUndo = computed(
    () =>
      historyReady.value && (localHistory.value ? nativeHistory.canUndo : !!doc.serverHistory?.undo)
  )
  const canRedo = computed(
    () =>
      historyReady.value && (localHistory.value ? nativeHistory.canRedo : !!doc.serverHistory?.redo)
  )
  async function applyHistory(kind: 'undo' | 'redo') {
    if (!(kind === 'undo' ? canUndo.value : canRedo.value) || !doc.queue) return
    await doc.settleInput()
    const queue = doc.queue
    if (!queue || !doc.eligible() || doc.busy || !doc.editable) return
    if (localHistory.value) {
      // 尚未确认的本地动作仍使用PPTist历史；同步新后台正文时已重建栈，不能混入旧后台结果。
      if (kind === 'undo') await nativeHistory.unDo()
      else await nativeHistory.reDo()
      await nextTick()
      await doc.capture()
      return
    }
    const operationId = doc.serverHistory?.[kind]
    if (!operationId) return
    doc.busy = true
    doc.error = ''
    doc.notice = ''
    try {
      await doc.settled()
      await queue.enqueueHistory(kind, operationId)
      doc.syncState()
      const model = await queue.flush()
      if (!doc.eligible()) return
      doc.syncState()
      // 历史回执会改变对象修订，必须在重新显示权威画布后才允许下一次编辑。
      doc.historyViewPending = true
      await doc.replaceCleanView(model, undisturbed)
      doc.notice =
        kind === 'undo' ? translate('已撤销原操作，范围外内容保持。') : translate('已重做原操作。')
      onChanged()
    } catch (failure) {
      if (!(await doc.revoke(failure)) && doc.eligible()) {
        doc.syncState()
        doc.error =
          failure instanceof Error
            ? failure.message
            : translate('操作结果尚未确认，请核对原保存请求。')
      }
    } finally {
      doc.busy = false
    }
    await sync.check()
  }
  // 功能区按钮和画布快捷键共用这一个出口：已确认的云端动作只能由服务器上的逆操作恢复。
  provide(cloudHistoryKey, {
    canUndo,
    canRedo,
    undo: () => void applyHistory('undo'),
    redo: () => void applyHistory('redo'),
  })

  /** 比较过冲突内容后放弃本地草稿，改用服务器上的正文。comparedLocal 是用户比较时看到的那份草稿。 */
  async function discardConflict(comparedLocal: DocumentModel) {
    const queue = doc.queue
    if (!queue || !conflict.value || doc.busy || !doc.eligible()) return
    doc.busy = true
    doc.error = ''
    try {
      await doc.settled()
      // 比较后又发生的输入须重新比较；队列只允许放弃明确未发送或已拒绝的操作。
      if (doc.unsavedView) throw new Error(translate('草稿已变化，请重新保存并比较冲突内容。'))
      await queue.discardConflict(comparedLocal)
      if (!doc.eligible()) return
      conflict.value = null
      saveFailed.value = false
      doc.dropView()
      doc.syncState()
      doc.notice = translate('本地未保存修改已放弃，正在读取服务器内容。')
    } catch (failure) {
      if (!(await doc.revoke(failure)) && doc.eligible())
        doc.error =
          failure instanceof Error ? failure.message : translate('冲突恢复失败，原草稿已保留。')
    } finally {
      doc.busy = false
    }
    await nextTick()
    if (doc.eligible() && !conflict.value) await sync.check()
  }

  // 访问被拒绝后草稿已经清除：不再自动保存，也没有可比较的冲突。
  watch(
    () => doc.denied,
    (denied) => {
      if (!denied) return
      cancelAutosave()
      conflict.value = null
      saveFailed.value = false
    },
    { flush: 'sync' }
  )
  onBeforeUnmount(cancelAutosave)

  return reactive({
    saveFailed,
    conflict,
    save,
    discardConflict,
    scheduleAutosave,
    cancelAutosave,
  })
}

export type EditorSaving = ReturnType<typeof useEditorSaving>
