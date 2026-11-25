/** 本地恢复也要求完整UUID结构，不能把长度正确的损坏身份交给业务请求。 */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
}
