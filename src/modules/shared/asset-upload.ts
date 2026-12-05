import { translate } from './messages'
import type { UploadInput, UploadPart, UploadSession } from '@aippt/protocol/types'
import { api } from './api'

export interface AssetUpload {
  input: UploadInput
  createKey: string
  completeKey: string
  uploadId?: string
  parts?: { partNumber: number; etag: string }[]
}

const digests = new WeakMap<Blob, Promise<string>>()
/** Blob内容不可变，同一对象只读取并计算一次；恢复记录每次落盘前的核对因此不再重读整份文件。 */
export function fileSha256(file: Blob): Promise<string> {
  let digest = digests.get(file)
  if (!digest) {
    digest = file
      .arrayBuffer()
      .then((buffer) => crypto.subtle.digest('SHA-256', buffer))
      .then((bytes) =>
        Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')
      )
    digests.set(file, digest)
    // 读取失败不缓存，下次核对重新读取。
    digest.catch(() => digests.delete(file))
  }
  return digest
}

/** 身份和内容都与原请求对得上的上传会话；已完成的必有资产身份。 */
export type VerifiedUpload = UploadSession &
  ({ status: 'ready'; assetId: string } | { status: Exclude<UploadSession['status'], 'ready'> })

export function verifyUploadSession(
  upload: UploadSession,
  original: Pick<AssetUpload, 'input' | 'uploadId'>,
  purpose: UploadInput['purpose'] = original.input.purpose
): asserts upload is VerifiedUpload {
  // Schema只校验单份回执的形状，接续还要核对原请求的身份和内容。
  if (
    original.input.purpose !== purpose ||
    upload.purpose !== purpose ||
    (original.uploadId && upload.id !== original.uploadId)
  )
    throw new Error(translate('上传回执与原请求不一致。'))
  if (
    upload.status === 'ready' &&
    (!upload.assetId || upload.actualSha256 !== original.input.sha256)
  )
    throw new Error(translate('已验证文件的摘要或资产身份与原上传不一致。'))
}

interface PartOptions {
  /** 即将发送第几片：此前已经传完的字节数，以及一共多少片。 */
  onPart?: (partNumber: number, uploadedBytes: number, partCount: number) => void
  /** null表示HTTP成功但无法读取ETag，业务可提供对应的恢复提示。 */
  errorMessage?: (status: number | null) => string | undefined
}

export async function putUploadParts(
  file: Blob,
  parts: UploadPart[],
  check: () => void,
  { onPart, errorMessage }: PartOptions = {}
): Promise<NonNullable<AssetUpload['parts']>> {
  let offset = 0
  // 整份计划通过后才发送第一个分片，避免错误的后续区间留下半份文件。
  for (const [index, part] of parts.entries()) {
    if (
      part.partNumber !== index + 1 ||
      part.offsetBytes !== offset ||
      !Number.isSafeInteger(part.lengthBytes) ||
      part.lengthBytes <= 0 ||
      offset + part.lengthBytes > file.size
    )
      throw new Error(translate('上传分片范围不完整，请核对原上传。'))
    offset += part.lengthBytes
  }
  if (offset !== file.size) throw new Error(translate('上传分片范围不完整，请核对原上传。'))

  const receipts: NonNullable<AssetUpload['parts']> = []
  for (const part of parts) {
    check()
    onPart?.(part.partNumber, part.offsetBytes, parts.length)
    const response = await fetch(part.url, {
      method: 'PUT',
      body: file.slice(part.offsetBytes, part.offsetBytes + part.lengthBytes),
      credentials: 'omit',
      redirect: 'error',
    })
    check()
    if (!response.ok)
      throw new Error(
        errorMessage?.(response.status) ??
          translate('文件分片上传失败（HTTP {value1}），请核对原上传后重试。', {
            value1: response.status,
          })
      )
    const etag = response.headers.get('etag')
    if (!etag)
      throw new Error(
        errorMessage?.(null) ??
          translate('文件已上传，但无法读取ETag，请核对存储跨域响应头后重试。')
      )
    receipts.push({ partNumber: part.partNumber, etag })
  }
  return receipts
}

export interface UploadAdvance extends PartOptions {
  /** 上传身份或分片回执有了变化时落盘。 */
  persist(): unknown
  /** 页面或权限已变化时抛出。 */
  check(): void
  /** 团队范围内的上传须带上团队。 */
  workspaceId?: string
  /** 会话须属于的用途；缺省取原请求登记的用途。 */
  purpose?: UploadInput['purpose']
  /** 本地文件与原上传登记的大小或摘要不同时的说明：不能拿另一份文件接着传。 */
  changedText: string
  /** 上传还需要本地文件、手里却没有时的说明；缺省同 changedText。 */
  missingText?: string
  /** 分片已经齐备，即将提交完成请求。 */
  onCompleting?(): void
}

/**
 * 把一次上传向前推进一步，返回服务器上最新的会话。各处接续上传都走这里，规则只写一遍：
 * - 没有会话时按原幂等键创建，已有会话只读取；身份和内容都要与原请求对得上。
 * - 仍在上传中才发送分片并提交完成，随后重读一次；分片回执已经落盘的不重发。
 * - 已在后台验证、已完成、已失败或过期的会话原样返回，不会再次发送文件或提交完成。
 * 失败、过期和仍在验证各自如何收场，由调用方按返回的状态决定。
 */
export async function advanceUpload(
  command: AssetUpload,
  blob: Blob | null,
  options: UploadAdvance
): Promise<VerifiedUpload> {
  const { check } = options
  const scope = options.workspaceId ? { workspaceId: options.workspaceId } : {}
  const save = async () => {
    check()
    await options.persist()
    check()
  }
  const verified = (upload: UploadSession): VerifiedUpload => {
    check()
    verifyUploadSession(upload, command, options.purpose)
    return upload
  }
  const read = async () =>
    verified(
      (
        await api.request<UploadSession>(`/uploads/${command.uploadId}`, {
          schema: 'UploadSession',
          ...scope,
        })
      ).data
    )
  check()
  let upload: VerifiedUpload
  if (command.uploadId) upload = await read()
  else {
    upload = verified(
      (
        await api.request<UploadSession>('/uploads', {
          method: 'POST',
          body: command.input,
          idempotencyKey: command.createKey,
          schema: 'UploadSession',
          ...scope,
        })
      ).data
    )
    command.uploadId = upload.id
    await save()
  }
  if (upload.status !== 'uploading') return upload
  if (!command.parts) {
    if (!blob) throw new Error(options.missingText ?? options.changedText)
    if (blob.size !== command.input.sizeBytes || (await fileSha256(blob)) !== command.input.sha256)
      throw new Error(options.changedText)
    check()
    command.parts = await putUploadParts(blob, upload.parts, check, options)
    await save()
  }
  options.onCompleting?.()
  check()
  await api.request(`/uploads/${upload.id}/completion`, {
    method: 'POST',
    body: { sha256: command.input.sha256, parts: command.parts },
    idempotencyKey: command.completeKey,
    schema: 'Accepted',
    ...scope,
  })
  // 只有本次提交了完成请求，状态才可能已经变化；后台验证中的上传刚读过，不必紧接着再读一次。
  return read()
}
