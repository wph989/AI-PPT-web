import { debounce, throttle} from 'lodash'
import { useSnapshotStore } from '@/store'
import { inject, onBeforeUnmount } from 'vue'
import { cloudHistoryKey } from '@/modules/editor/pptist-context'

export default () => {
  const snapshotStore = useSnapshotStore()
  const cloudHistory = inject(cloudHistoryKey, null)

  // 添加历史快照(历史记录)
  const addHistorySnapshot = debounce(function() {
    snapshotStore.addSnapshot()
  }, 300, { trailing: true })

  // 重做
  const redo = throttle(function() {
    if (cloudHistory) cloudHistory.redo()
    else snapshotStore.reDo()
  }, 100, { leading: true, trailing: false })

  // 撤销
  const undo = throttle(function() {
    if (cloudHistory) cloudHistory.undo()
    else snapshotStore.unDo()
  }, 100, { leading: true, trailing: false })

  // 上游动作栈只属于本次工作台；卸载后不能由迟到防抖回调写入下一份文稿。
  onBeforeUnmount(() => {
    addHistorySnapshot.cancel()
    redo.cancel()
    undo.cancel()
  })

  return {
    addHistorySnapshot,
    redo,
    undo,
  }
}
