import { translate } from './messages'
import type { Dexie, Table } from 'dexie'
import { recoveryDatabase, recoverySession } from '../shared/recovery-storage'
import type { PageCandidateReceipt, SubmitPageCandidate } from '@aippt/protocol/types'
import type { PreviewUpload } from '../shared/preview-upload'
import { canonicalPageJson, previewSha256 } from './page-preview'

export interface PendingPreview extends PreviewUpload {
  candidateKey: string
  candidate: Omit<SubmitPageCandidate, 'previewUploadId'>
}

interface PreviewRecovery {
  ownerId: string
  deckId: string
  taskId: string
  draftHash: string
  candidateKey: string
  candidateSha256: string
  command: PendingPreview
  blob: Blob
}

// 不能复用PPTist随页面卸载丢弃的撤销库：这里保存的是尚未确认的真实上传字节。
const getDatabase = recoveryDatabase<
  Dexie & {
    previews: Table<PreviewRecovery, [string, string]>
  }
>('aippt-page-preview-recovery', (database) => {
  database.version(1).stores({
    previews: '[ownerId+candidateKey], ownerId, [ownerId+deckId+taskId+draftHash]',
  })
})

function candidateHash(command: PendingPreview): Promise<string> {
  const binding = command.input.pagePreview!
  return previewSha256(
    new TextEncoder().encode(
      canonicalPageJson({
        taskId: binding.taskId,
        stepId: binding.stepId,
        stepGeneration: command.candidate.stepGeneration,
        draftHash: command.candidate.draftHash,
        page: command.candidate.page,
        renderManifest: command.candidate.renderManifest,
      })
    )
  )
}

async function verifyBytes(command: PendingPreview, blob: Blob): Promise<void> {
  const binding = command.input.pagePreview
  if (
    !binding ||
    binding.draftHash !== command.candidate.draftHash ||
    binding.stepGeneration !== command.candidate.stepGeneration ||
    binding.pageSha256 !== command.candidate.renderManifest.pageSha256 ||
    (await previewSha256(new TextEncoder().encode(canonicalPageJson(command.candidate.page)))) !==
      binding.pageSha256 ||
    blob.type !== 'image/png' ||
    blob.size !== command.input.sizeBytes ||
    command.input.sha256 !== command.candidate.renderManifest.previewSha256 ||
    (await previewSha256(await blob.arrayBuffer())) !== command.input.sha256
  )
    throw new Error(translate('本地原预览与上传请求不一致，已停止提交，请重新核对草稿。'))
}

export async function savePreviewRecovery(
  ownerId: string,
  deckId: string,
  taskId: string,
  command: PendingPreview,
  blob: Blob,
  valid: () => boolean
): Promise<void> {
  await verifyBytes(command, blob)
  if (command.input.pagePreview!.taskId !== taskId)
    throw new Error(translate('本地预览任务不一致。'))
  const candidateSha256 = await candidateHash(command)
  try {
    await getDatabase().transaction('rw', getDatabase().previews, async () => {
      if (!valid()) throw new Error(translate('页面或权限已变化'))
      await getDatabase().previews.put({
        ownerId,
        deckId,
        taskId,
        candidateKey: command.candidateKey,
        draftHash: command.candidate.draftHash,
        candidateSha256,
        command: structuredClone(command),
        blob,
      })
      // 与登出清理串行，禁止已失去身份的迟到写入重新留下私密PNG。
      if (!valid()) throw new Error(translate('页面或权限已变化'))
    })
  } catch {
    throw new Error(translate('本地预览恢复数据保存失败，已停止后续提交，请检查浏览器存储空间。'))
  }
}

export async function restorePreviewRecovery(
  ownerId: string,
  deckId: string,
  taskId: string,
  receipt: PageCandidateReceipt,
  expected?: PendingPreview | null
): Promise<PreviewRecovery | null> {
  let rows: PreviewRecovery[]
  try {
    rows = await getDatabase()
      .previews.where('[ownerId+deckId+taskId+draftHash]')
      .equals([ownerId, deckId, taskId, receipt.draftHash])
      .toArray()
  } catch {
    if (expected)
      throw new Error(translate('原页面预览的本地恢复存储不可用，请检查浏览器存储后重试。'))
    return null
  }
  const row = expected
    ? rows.find((item) => item.candidateKey === expected.candidateKey)
    : receipt.candidateSha256
      ? rows.find((item) => item.candidateSha256 === receipt.candidateSha256)
      : rows.length === 1
        ? rows[0]
        : undefined
  if (!row) {
    if (expected && expected.candidate.draftHash === receipt.draftHash)
      throw new Error(
        translate('原页面预览字节未能恢复，不能用重新截图覆盖原上传，请检查浏览器存储。')
      )
    return null
  }
  if (
    (await candidateHash(row.command)) !== row.candidateSha256 ||
    (receipt.candidateSha256 && receipt.candidateSha256 !== row.candidateSha256) ||
    (expected &&
      (canonicalPageJson(expected.input) !== canonicalPageJson(row.command.input) ||
        canonicalPageJson(expected.candidate) !== canonicalPageJson(row.command.candidate) ||
        expected.createKey !== row.command.createKey ||
        expected.completeKey !== row.command.completeKey))
  )
    throw new Error(translate('本地恢复记录与当前候选不一致，不能复用旧预览。'))
  await verifyBytes(row.command, row.blob)
  return row
}

export async function removePreviewRecovery(ownerId: string, candidateKey: string): Promise<void> {
  await getDatabase().previews.delete([ownerId, candidateKey])
}

export async function clearPreviewRecovery(ownerId: string): Promise<void> {
  // 登出时仅清理当前主体，不能清掉其他账号或PPTist自身的数据库。
  for (const key of recoverySession.keys()) {
    if (key?.startsWith(`aippt:page-feedback:${ownerId}:`)) recoverySession.removeItem(key)
  }
  await getDatabase().previews.where('ownerId').equals(ownerId).delete()
}
