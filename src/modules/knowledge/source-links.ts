import { translate } from './messages'
import type { SearchHit } from '@aippt/protocol/types'

/** 检索结果的许可状态：资料检索与配图检索用同一套说法，前面统一写“许可：”。 */
export const licenseNames: Record<SearchHit['licenseStatus'], string> = {
  get unknown() {
    return translate('knowledge.detail.unknown')
  },
  get declared() {
    return translate('knowledge.detail.sourceDeclared')
  },
  get verified() {
    return translate('knowledge.detail.verified')
  },
}

/**
 * 可以放进链接的外部来源地址：只接受不带账号口令的 https 地址；allowHttp 为真时也接受 http。
 * 不符合时返回 undefined，界面改为说明没有可用地址。
 */
export function externalLink(value: string | undefined, allowHttp = false) {
  if (!value) return undefined
  try {
    const url = new URL(value)
    const protocols = allowHttp ? ['https:', 'http:'] : ['https:']
    return protocols.includes(url.protocol) && !url.username && !url.password ? url.href : undefined
  } catch {
    return undefined
  }
}
