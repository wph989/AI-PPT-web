import type { Route } from '@playwright/test'

export const fixtureDataset = '00000000-0000-4000-8000-000000000099'
export const fixtureProtocolHeaders = {
  'x-aippt-protocol': '0.5.0',
  'x-aippt-document-rules': 'document-rules.v1',
  'x-aippt-dataset': fixtureDataset,
}

/** 契约响应与正式API携带同一握手字段；专项可以显式覆盖来模拟部署切换。 */
export function protocolResponse(options: Parameters<Route['fulfill']>[0]) {
  return { ...options, headers: { ...fixtureProtocolHeaders, ...options?.headers } }
}
