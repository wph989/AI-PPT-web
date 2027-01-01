import { translate } from './messages'
import { RequestBudgetError, serializeRequestBody } from '@aippt/protocol/request-budget'
import { clientRuntime, type ClientRuntime } from './runtime-protocol'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId: string | null,
    readonly requestNotSent = false
  ) {
    super(message)
    this.name = 'ApiError'
  }
}
/**
 * 服务器明确拒绝了这次写入：请求已送达且没有执行，按原样重发也不会成功。
 * 网络失败、5xx、超时与限流（408/429）、会话或权限变化（401/403）都不算；协议不符的响应
 * 可能来自已经执行的请求，同样不算。这些情况须保留原请求身份，先核对结果。
 */
export function isDefinitiveRejection(failure: unknown): failure is ApiError {
  return (
    failure instanceof ApiError &&
    !failure.requestNotSent &&
    failure.code !== 'PROTOCOL_VERSION_MISMATCH' &&
    failure.status >= 400 &&
    failure.status < 500 &&
    ![401, 403, 408, 429].includes(failure.status)
  )
}
/**
 * 已经发出的写入有没有执行无法确定：网络失败、5xx（含响应不符合协议）、超时与限流（408/429），
 * 以及版本不符的响应。此时须保留原请求身份并先核对结果；其余失败都是服务器没有执行这次请求。
 */
export function isOutcomeUnknown(failure: unknown): boolean {
  if (!(failure instanceof ApiError)) return true
  if (failure.requestNotSent) return false
  return (
    failure.status >= 500 ||
    [408, 429].includes(failure.status) ||
    failure.code === 'PROTOCOL_VERSION_MISMATCH'
  )
}
/**
 * 当前账号已经读不到这项资源：会话失效、权限被收回，或资源对它不再可见（401/403/404）。
 * 页面据此收起已经显示的内容，不把它当成可以原地重试的临时失败。
 */
export function isAccessDenied(failure: unknown): failure is ApiError {
  return failure instanceof ApiError && [401, 403, 404].includes(failure.status)
}
/**
 * 服务器明确表示当前账号不能访问这项资源，或它已不可见（403/404）。
 * 会话失效（401）不算：重新登录后可以原样再读，不能据此认定资源已经收回。
 */
export function isForbidden(failure: unknown): failure is ApiError {
  return failure instanceof ApiError && [403, 404].includes(failure.status)
}
export interface ApiOptions {
  signal?: AbortSignal
  fullAccess?: boolean
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  etag?: string
  idempotencyKey?: string
  retryOf?: string
  afterMessageId?: string
  continueFrom?: string
  workspaceId?: string
  schema?: string
}
export class ApiClient {
  constructor(private readonly runtime: ClientRuntime = clientRuntime) {}
  csrfToken = ''
  // SSE 和 JSON 共享同源限制、CSRF、请求预算和版本握手。
  private async send(path: string, options: ApiOptions, stream?: RequestInit): Promise<Response> {
    if (!path.startsWith('/') || path.startsWith('//'))
      throw new Error(translate('API必须使用本站相对路径'))
    const method = options.method ?? 'GET'
    if (this.runtime.state.blocked)
      throw new ApiError(
        409,
        'PROTOCOL_VERSION_MISMATCH',
        translate('页面版本或数据环境已变化，请保存本地编辑后刷新。'),
        null,
        true
      )
    const headers = new Headers({
      accept: stream ? 'text/event-stream' : 'application/json',
      ...this.runtime.headers(),
    })
    if (options.body !== undefined) headers.set('content-type', 'application/json')
    if (method !== 'GET' && this.csrfToken) headers.set('x-csrf-token', this.csrfToken)
    if (options.etag) headers.set('if-match', options.etag)
    if (options.idempotencyKey) headers.set('idempotency-key', options.idempotencyKey)
    if (options.retryOf) headers.set('x-aippt-retry-of', options.retryOf)
    if (options.afterMessageId) headers.set('x-aippt-after-message', options.afterMessageId)
    if (options.continueFrom) headers.set('x-aippt-continue-from', options.continueFrom)
    if (options.workspaceId) headers.set('x-workspace-id', options.workspaceId)
    if (options.fullAccess) headers.set('x-aippt-authoring-mode', 'full')
    let serialized: string | undefined
    try {
      if (options.body !== undefined) serialized = serializeRequestBody(method, path, options.body)
    } catch (error) {
      if (error instanceof RequestBudgetError)
        throw new ApiError(413, error.code, error.message, null, true)
      throw error
    }
    // 写入网络失败不自动重试，调用方保留请求键/操作ID后先读取回执。
    const response = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers,
      ...(stream
        ? { signal: stream.signal, redirect: 'error' as const }
        : { signal: options.signal }),
      ...(serialized !== undefined ? { body: serialized } : {}),
    })
    const error = response.ok
      ? null
      : ((await response.json().catch(() => null)) as {
          code?: string
          message?: string
          requestId?: string
        } | null)
    const handshake =
      path === '/me' ||
      path === '/auth/login-context' ||
      path === '/public/showcase' ||
      path.startsWith('/public/templates')
    if (
      (response.ok || response.headers.has('x-aippt-protocol')) &&
      !this.runtime.observe(response.headers, handshake)
    )
      throw new ApiError(
        409,
        'PROTOCOL_VERSION_MISMATCH',
        translate('页面版本或数据环境已变化，请保存本地编辑后刷新。'),
        response.headers.get('x-request-id'),
        error?.code === 'PROTOCOL_VERSION_MISMATCH'
      )
    if (!response.ok) {
      if (error?.code === 'PROTOCOL_VERSION_MISMATCH') this.runtime.block()
      throw new ApiError(
        response.status,
        error?.code ?? 'HTTP_ERROR',
        error?.message ?? translate('服务暂时无法处理请求'),
        error?.requestId ?? response.headers.get('x-request-id'),
        error?.code === 'PROTOCOL_VERSION_MISMATCH'
      )
    }
    return response
  }
  eventStream(
    path: string,
    init: RequestInit,
    options: Pick<ApiOptions, 'idempotencyKey' | 'workspaceId'>
  ) {
    if (init.method !== 'POST' || typeof init.body !== 'string') throw new Error('无效的事件流请求')
    return this.send(path, { ...options, method: 'POST', body: JSON.parse(init.body) }, init)
  }
  async request<T>(
    path: string,
    options: ApiOptions = {}
  ): Promise<{ data: T; etag: string | null; link?: string }> {
    const response = await this.send(path, options)
    const data = response.status === 204 ? undefined : await response.json()
    // 未登录的401和无响应体请求不需要整套业务校验器；成功响应仍须完成校验才能交给页面。
    const validator = options.schema
      ? (await import('@aippt/protocol/validate')).publicValidator
      : null
    if (options.schema && validator?.check(options.schema, data).length)
      throw new ApiError(
        502,
        'RESPONSE_INVALID',
        translate('服务器响应不符合协议，请保留当前内容后重试'),
        response.headers.get('x-request-id')
      )
    const link = response.headers.get('link')
    return { data: data as T, etag: response.headers.get('etag'), ...(link ? { link } : {}) }
  }
}
export const api = new ApiClient()
