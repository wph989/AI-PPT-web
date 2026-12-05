import { translate } from './messages'
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import type { Task, TaskAction, TaskCommand } from '@aippt/protocol/types'
import { api, isOutcomeUnknown } from '../shared/api'
import { holdFocus } from '../shared/focus'
import {
  readTaskControls,
  removeTaskControl,
  saveTaskControl,
  type PendingTaskControl,
} from './task-command-recovery'
import type { TaskDetail } from './use-task-detail'

/**
 * 本机留存的、结果还没有确认的任务控制命令，每项任务至多一条。
 * 命令发出前先落盘：断线、离开页面或刷新之后只能按原命令核对，不能另发一条。
 * 须在组件 setup 中调用。
 */
export function useTaskControlRecords(ownerId: string | undefined, canRead: () => boolean) {
  const items = shallowRef<PendingTaskControl[]>([]),
    error = ref('')
  function sync() {
    error.value = ''
    try {
      items.value = ownerId && canRead() ? readTaskControls(ownerId) : []
    } catch {
      // 读不到旧命令时不能另发新命令，否则可能重复执行已经成功但丢失回执的控制。
      items.value = []
      error.value = translate('task.message.controlStoreReadError')
    }
  }
  // 撤权只清内存里的记录；重新授权后先接回原命令，不用新的命令标识盖掉结果未知的控制。
  watch(canRead, sync, { flush: 'sync', immediate: true })
  return reactive({
    ownerId,
    items,
    /** 记录读不出来的原因；非空时不能发送新控制。 */
    error,
    sync,
    find: (taskId: string) => items.value.find((command) => command.taskId === taskId) ?? null,
    /** 写入失败会抛出：命令没有落盘就不能发出。 */
    save(command: PendingTaskControl) {
      saveTaskControl(command)
      sync()
    },
    remove(command: PendingTaskControl) {
      removeTaskControl(command)
      sync()
    },
  })
}
export type TaskControlRecords = ReturnType<typeof useTaskControlRecords>

interface TaskControlsOptions {
  taskId: string
  detail: TaskDetail
  records: TaskControlRecords
  canControl(): boolean
  /** 控制结束后原来的按钮已经不在时，焦点落到这里。 */
  focusFallback(): HTMLElement | null | undefined
}

/**
 * 对一项任务发出暂停、恢复、重试或取消。
 * 受理不等于完成：发出后重读任务，以服务端状态为准。结果未知时保留原命令，只能核对后原样重发。
 * 须在组件 setup 中调用。
 */
export function useTaskControls(options: TaskControlsOptions) {
  const { taskId, detail, records } = options
  const sending = ref(false),
    /** 正在等用户确认取消。 */
    confirming = ref(false),
    error = ref(''),
    notice = ref('')
  let alive = true

  const record = computed(() => records.find(taskId))
  /** 上一次控制的结果还没有确认。首次发送途中不算：那时只是在等回应。 */
  const unsettled = computed(() => (sending.value ? null : record.value))
  /** 现在不能发控制的原因；可以发时为空。 */
  const blocked = computed(() => {
    if (!options.canControl()) return translate('task.message.taskReadDenied')
    if (detail.error) return translate('task.message.reloadTask')
    if (records.error) return translate('task.message.reloadControlRecords')
    return sending.value || detail.loading ? translate('task.scheduleForm.busy') : ''
  })

  /** 新快照里已有这条命令的回执：服务端确认收到了它，本机记录可以放下。 */
  function reconcile(task: Task) {
    const command = record.value
    if (
      !command ||
      !task.controlReceipts.some(
        (receipt) =>
          receipt.id === command.body.commandId &&
          receipt.taskId === taskId &&
          receipt.action === command.body.action
      )
    )
      return
    records.remove(command)
    notice.value = translate('task.message.receiptConfirmed')
    error.value = ''
  }

  async function send(action: TaskAction) {
    const task = detail.task
    if (!task || sending.value || !alive || !options.canControl() || records.error) return
    let command = record.value
    const replaying = !!command
    if (!command && !task.allowedActions.includes(action)) return
    confirming.value = false
    error.value = ''
    notice.value = ''
    if (!command) {
      if (!records.ownerId) return
      // 版本和命令标识在发出前定下来并落盘：之后无论断线还是刷新，核对的都是这一条。
      command = {
        ownerId: records.ownerId,
        taskId,
        etag: `"${task.revision}"`,
        body: { commandId: crypto.randomUUID(), action },
      }
      try {
        records.save(command)
      } catch {
        error.value = translate('task.message.controlStoreWriteError')
        return
      }
    }
    sending.value = true
    // 发送和随后的重读期间按钮都是置灰的：结束后把焦点交还给键盘用户。
    const releaseFocus = holdFocus(options.focusFallback)
    try {
      const result = await api.request<TaskCommand>(`/tasks/${taskId}/controls`, {
        method: 'POST',
        body: command.body,
        etag: command.etag,
        idempotencyKey: command.body.commandId,
        schema: 'TaskCommand',
      })
      if (!alive) return
      if (
        result.data.taskId !== taskId ||
        result.data.id !== command.body.commandId ||
        result.data.action !== command.body.action
      )
        throw new Error(translate('task.message.receiptMismatch'))
      records.remove(command)
      notice.value = translate('task.message.controlAccepted')
    } catch (failure) {
      if (!alive) return
      error.value =
        failure instanceof Error ? failure.message : translate('task.message.controlUnknown')
      // 只有第一次发送就被服务器明确拒绝，才能放下本机记录。
      // 重发遇到的拒绝不能证明上一次没有成功，仍按原命令核对。
      if (!replaying && !isOutcomeUnknown(failure)) records.remove(command)
      else records.sync()
    } finally {
      sending.value = false
      if (alive) {
        await detail.refresh()
        void releaseFocus()
      }
    }
  }
  /** 发起一次控制；取消先请用户确认。 */
  function request(action: TaskAction) {
    if (blocked.value || unsettled.value || !detail.task?.allowedActions.includes(action)) return
    if (action === 'cancel') confirming.value = true
    else void send(action)
  }
  /** 核对上一次控制：先读当前任务，回执已经在快照里就此确认，否则按原命令重发。 */
  async function retry() {
    if (blocked.value) return
    await detail.refresh(false)
    const command = record.value
    if (command && !detail.error) await send(command.body.action)
  }

  // 控制权限被收回时收起确认窗口，不留一个确认不了的询问。
  watch(options.canControl, (allowed) => {
    if (!allowed) confirming.value = false
  })
  onBeforeUnmount(() => {
    alive = false
  })

  return reactive({
    sending,
    confirming,
    error,
    notice,
    unsettled,
    blocked,
    reconcile,
    request,
    retry,
    confirmCancel: () => send('cancel'),
    dismissCancel: () => {
      confirming.value = false
    },
  })
}
export type TaskControls = ReturnType<typeof useTaskControls>
