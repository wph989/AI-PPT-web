/** 计算字节的 SHA-256 并以小写十六进制返回；各模块摘要格式统一，避免多处各写一份。 */
export async function sha256Hex(bytes: BufferSource): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
