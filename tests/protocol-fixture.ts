import type { Page, Route, TestInfo } from '@playwright/test'

// 关闭标签会同时解除请求拦截。先在夹具生效期间卸载应用，停止封面加载和任务轮询。
export async function unloadFixturePage({ page }: { page: Page }, info: TestInfo) {
  if (info.status === 'passed' && !page.isClosed()) await page.goto('about:blank')
}

const fixtureProtocolVersion = '0.5.4'
const fixtureDocumentRulesVersion = 'document-rules.v1'
export const fixtureDataset = '00000000-0000-4000-8000-000000000099'
export const fixtureProtocolHeaders = {
  'x-aippt-protocol': fixtureProtocolVersion,
  'x-aippt-document-rules': fixtureDocumentRulesVersion,
  'x-aippt-dataset': fixtureDataset,
}

// 响应头可以在测试中改写来模拟切换，预置的恢复数据仍归初始夹具身份。
export function fixtureRecoveryKey(suffix: string): string {
  return `aippt:${fixtureProtocolVersion}:${fixtureDocumentRulesVersion}:${fixtureDataset}:${suffix}`
}

/** 契约响应与正式API携带同一握手字段；专项可以显式覆盖来模拟部署切换。 */
export function protocolResponse(options: Parameters<Route['fulfill']>[0]) {
  return { ...options, headers: { ...fixtureProtocolHeaders, ...options?.headers } }
}
