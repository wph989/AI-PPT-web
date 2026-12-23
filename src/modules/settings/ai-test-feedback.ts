import type { AiTest, Task } from '@aippt/protocol/types'
import type { AlertTone } from '@/components/ui/Alert.vue'
import { settledTaskStates } from '@/modules/tasks/task-labels'

export function aiTestResult(task: Task): AiTest | null {
  const result = task.result
  if (
    !['ai.provider.test', 'ai.model.test'].includes(task.capability) ||
    !result ||
    !('validity' in result) ||
    !('providerId' in result) ||
    result.id !== task.id
  ) {
    return null
  }
  return result
}

export function aiTestFeedback(task: Task, isEn: boolean): { text: string; tone: AlertTone } {
  // 队列成功只说明取到了测试结果，是否通过由能力测试自身判定。
  const result = aiTestResult(task)
  if (task.state === 'cancelled') {
    return { text: isEn ? 'Test cancelled.' : '测试已取消', tone: 'warning' }
  }
  if (task.state === 'failed') {
    return { text: task.error?.message || (isEn ? 'Test failed.' : '测试执行失败'), tone: 'error' }
  }
  if (result?.validity.state === 'expired') {
    return {
      text: isEn ? 'Test expired. Run it again.' : '测试已过期，请重新测试',
      tone: 'warning',
    }
  }
  if (result?.stale || result?.validity.state === 'invalidated') {
    return {
      text: isEn ? 'Configuration changed. Run the test again.' : '配置已变更，请重新测试',
      tone: 'warning',
    }
  }
  if (result?.status === 'failed') {
    return { text: result.error?.message || (isEn ? 'Test failed.' : '测试失败'), tone: 'error' }
  }
  if (result?.status === 'unsupported') {
    return {
      text: result.error?.message || (isEn ? 'Test not supported.' : '不支持此项测试'),
      tone: 'warning',
    }
  }
  if (result?.status === 'succeeded') {
    return { text: isEn ? 'Test passed.' : '测试通过', tone: 'success' }
  }
  if (settledTaskStates.includes(task.state)) {
    return { text: isEn ? 'No test result was produced.' : '本次测试未取得结果', tone: 'warning' }
  }
  if (task.waitReason === 'external_reconciliation') {
    return {
      text: isEn
        ? 'Waiting for the provider result to be verified.'
        : '等待核对服务商响应，可到任务列表查看',
      tone: 'warning',
    }
  }
  return {
    text: isEn
      ? 'Test pending. Check the task list for updates.'
      : '测试尚未结束，可到任务列表查看进度',
    tone: 'info',
  }
}
