import type { UploadInput, UploadPart, UploadSession } from '@aippt/protocol/types'

export interface AssetUpload {
  input: UploadInput
  createKey: string
  completeKey: string
  uploadId?: string
  parts?: { partNumber: number; etag: string }[]
}

export async function fileSha256(file: Blob): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function verifyUploadSession(
  upload: UploadSession,
  original: Pick<AssetUpload, 'input' | 'uploadId'>,
  purpose: UploadInput['purpose'] = original.input.purpose
): asserts upload is UploadSession &
  ({ status: 'ready'; assetId: string } | { status: Exclude<UploadSession['status'], 'ready'> }) {
  // Schema只校验单份回执的形状，接续还要核对原请求的身份和内容。
  if (
    original.input.purpose !== purpose ||
    upload.purpose !== purpose ||
    (original.uploadId && upload.id !== original.uploadId)
  )
    throw new Error('上传回执与原请求不一致。')
  if (
    upload.status === 'ready' &&
    (!upload.assetId || upload.actualSha256 !== original.input.sha256)
  )
    throw new Error('已验证文件的摘要或资产身份与原上传不一致。')
}

export async function putUploadParts(
  file: Blob,
  parts: UploadPart[],
  check: () => void,
  {
    onPart,
    errorMessage,
  }: {
    onPart?: (partNumber: number, uploadedBytes: number) => void
    /** null表示HTTP成功但无法读取ETag，业务可提供对应的恢复提示。 */
    errorMessage?: (status: number | null) => string | undefined
  } = {}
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
      throw new Error('上传分片范围不完整，请核对原上传。')
    offset += part.lengthBytes
  }
  if (offset !== file.size) throw new Error('上传分片范围不完整，请核对原上传。')

  const receipts: NonNullable<AssetUpload['parts']> = []
  for (const part of parts) {
    check()
    onPart?.(part.partNumber, part.offsetBytes)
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
          `文件分片上传失败（HTTP ${response.status}），请核对原上传后重试。`
      )
    const etag = response.headers.get('etag')
    if (!etag)
      throw new Error(
        errorMessage?.(null) ?? '文件已上传，但无法读取ETag，请核对存储跨域响应头后重试。'
      )
    receipts.push({ partNumber: part.partNumber, etag })
  }
  return receipts
}
