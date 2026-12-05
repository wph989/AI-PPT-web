import { translate } from './messages'
import { advanceUpload, type AssetUpload } from './asset-upload'

export interface PreviewUpload extends AssetUpload {
  workspaceId?: string
  assetId?: string
}

/** 接续一次页面预览的上传，返回已验证的资产身份；仍在后台验证时抛出，原请求保留，稍后可再核对。 */
export async function resumePreviewUpload(
  command: PreviewUpload,
  blob: Blob | null,
  persist: () => void | Promise<void>,
  valid: () => boolean
): Promise<string> {
  const upload = await advanceUpload(command, blob, {
    persist,
    check() {
      if (!valid()) throw new Error(translate('页面或权限已变化，请重新读取当前预览。'))
    },
    workspaceId: command.workspaceId,
    changedText: translate('当前预览与原上传不同，不能覆盖原请求；请重新读取原草稿预览。'),
    missingText: translate('需要重新准备原页面预览后继续上传。'),
    errorMessage: () => translate('页面预览上传失败或存储未返回ETag。'),
  })
  if (upload.status === 'ready') return upload.assetId
  if (upload.status === 'failed' || upload.status === 'expired')
    throw new Error(upload.failure?.message ?? translate('页面预览验证失败。'))
  // 后台验证不是前端超时失败；保留完成请求，用户可核对且无需重复PUT文件。
  throw new Error(translate('页面预览仍在后台验证，请稍后核对原上传。'))
}
