import type { DownloadTicket } from '@aippt/protocol/types'
import { ticketUrl } from '../shared/ticket-download'

/** 同时读取的资源文件数上限：图片和字体共用，既不逐个排队，也不一次占满浏览器的连接。 */
export const resourceConcurrency = 4

/** 文稿资源清单里登记的不可变文件。 */
interface PinnedResource {
  assetId: string
  sha256: string
  byteLength: number
}

/** 各校验步骤不通过时的说明；图片与字体各有说法，步骤本身是同一套。 */
export interface DownloadMessages {
  /** 票据不是这份文件的，或已过期。 */
  ticket: string
  address: string
  /** 响应不成功。 */
  response: string
  /** 响应声明的长度与登记不符。 */
  length: string
  /** 响应没有正文。 */
  body: string
  /** 读取途中资格变化，或正文超出登记大小。 */
  overflow: string
  /** 实际大小或摘要与登记不符。 */
  digest: string
}

async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')
}

/** 分块编码：一次展开整份字节会栈溢出；块长是3的倍数，拼接处不会出现padding。 */
export function bytesToBase64(bytes: Uint8Array): string {
  const encoded: string[] = []
  for (let offset = 0; offset < bytes.length; offset += 24576)
    encoded.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + 24576))))
  return encoded.join('')
}

/**
 * 按下载票据读取一份登记过的不可变文件，全部核对通过才交出字节。
 * 步骤一个都不能少：票据身份与时效、地址、响应、声明长度、限长读流、实际大小与SHA-256。
 * 请求不带凭证，也不跟随重定向。
 */
export async function readVerifiedBytes(
  ticket: DownloadTicket,
  resource: PinnedResource,
  valid: () => boolean,
  messages: DownloadMessages
) {
  if (
    ticket.assetId !== resource.assetId ||
    ticket.sha256 !== resource.sha256 ||
    Date.parse(ticket.expiresAt) <= Date.now()
  )
    throw new Error(messages.ticket)
  const response = await fetch(ticketUrl(ticket, messages.address), {
    credentials: 'omit',
    redirect: 'error',
  })
  if (!response.ok) throw new Error(messages.response)
  if (
    response.headers.has('content-length') &&
    Number(response.headers.get('content-length')) !== resource.byteLength
  )
    throw new Error(messages.length)
  // 流式限定到登记字节数，不能在核对前读取不受限的远端响应。
  const reader = response.body?.getReader()
  if (!reader) throw new Error(messages.body)
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const part = await reader.read()
      if (part.done) break
      size += part.value.byteLength
      if (!valid() || size > resource.byteLength) throw new Error(messages.overflow)
      chunks.push(part.value)
    }
  } finally {
    await reader.cancel()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  const sha256 = await sha256Hex(bytes)
  if (!valid() || size !== resource.byteLength || sha256 !== resource.sha256)
    throw new Error(messages.digest)
  return bytes
}
