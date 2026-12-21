import { translate } from './messages'
import type { DeckVersion, ExportRun } from '@aippt/protocol/types'
import { pollWhile } from '../shared/wait-until'
import { BrowserExport, exportWaitLimit } from './browser-export'
import { downloadExport } from './export-download'
import {
  readExportRecovery,
  removeExportRecovery,
  saveExportRecovery,
  type ExportRecovery,
} from './export-recovery'

const freezing = (run: ExportRun) => run.state === 'waiting_browser' && run.phase === 'freeze'

interface BrowserExportOptions {
  ownerId: string
  deckId: string
  workspaceId?: string
  title: string
  valid(): boolean
  snapshot(): Promise<DeckVersion>
  status(text: string): void
}

// 未确认的发布必须沿用原版本、文件和幂等键，不能把后续编辑混进原请求。
export async function publishBrowserExport(options: BrowserExportOptions) {
  const { ownerId, deckId, workspaceId, valid, status } = options
  const check = () => {
    if (!valid()) throw new Error(translate('exports.exportAccessChanged'))
  }
  check()
  const recovered = await readExportRecovery(ownerId, deckId)
  check()
  if (recovered && recovered.resourceWorkspaceId !== workspaceId)
    throw new Error(translate('exports.scopeChanged'))
  let record: ExportRecovery
  if (recovered) {
    record = recovered
    status(translate('exports.processingOriginal'))
  } else {
    const version = await options.snapshot()
    check()
    if (version.deckId !== deckId) throw new Error(translate('exports.snapshotMismatch'))
    record = {
      ownerId,
      deckId,
      resourceWorkspaceId: workspaceId,
      versionId: version.id,
      versionSha256: version.sha256,
      createKey: crypto.randomUUID(),
      completionKey: crypto.randomUUID(),
    }
  }
  /** 用所选版本的副本生成 PPTX：只读固定版本，PPTist 的活动 store、当前页和用户手改都不参与。 */
  async function generate(version: DeckVersion): Promise<Blob> {
    const [{ toPptistDocument }, { loadDocumentResources }, { default: useExport }] =
      await Promise.all([
        import('../editor/pptist-adapter'),
        import('../editor/document-resources'),
        import('@/hooks/useExport'),
      ])
    const model = version.snapshot.model
    // 素材按原工作空间读取，deck_export 成品和任务按协议固定为个人私有。
    const resources = await loadDocumentResources(model, valid, { images: 'data-url', workspaceId })
    try {
      if (!valid()) throw new Error(translate('exports.exportAccessChanged'))
      const document = toPptistDocument(model, resources.images, (model.pageSize.width * 96) / 72)
      const exporter = useExport({
        kind: 'document',
        model,
        slides: document.slides,
        theme: document.theme,
        title: options.title,
        viewportSize: document.width,
        pageSizePt: model.pageSize,
        sourceSha256: version.sha256,
      })
      const blob = await exporter.exportPPTX(document.slides, false, true)
      if (!(blob instanceof Blob)) throw new Error(translate('exports.missingPptx'))
      return blob
    } finally {
      resources.release()
    }
  }

  const request = new BrowserExport(
    record,
    () => saveExportRecovery(record, valid),
    valid,
    generate
  )
  const read = () => request.snapshot()
  let run: ExportRun | undefined
  try {
    if (record.terminal) throw new Error(record.terminal.message)
    run = await read()
    if (freezing(run)) {
      status(translate('exports.preparingVersion'))
      run = await pollWhile(run, read, freezing, exportWaitLimit)
      if (freezing(run)) throw new Error(translate('exports.versionPreparing'))
    }
    status(translate('exports.uploadingVersion'))
    run = await request.publish(run)
    if (run.state === 'verifying') {
      status(translate('exports.publishingVersion'))
      run = await pollWhile(run, read, (item) => item.state === 'verifying', exportWaitLimit)
    }
    if (run.state === 'failed' || run.state === 'canceled')
      throw new Error(run.error?.message ?? translate('exports.terminated'))
    if (run.state !== 'completed' || !run.manifest)
      throw new Error(translate('exports.fileSubmitted'))
    check()
    if (
      run.manifest.input.sourceSha256 !== record.versionSha256 ||
      run.manifest.finalSha256 !== record.upload?.input.sha256 ||
      run.manifest.finalAssetId !== record.upload?.uploadId
    )
      throw new Error(translate('exports.downloadMismatch'))
    if (!run.downloadEligible) {
      await removeExportRecovery(ownerId, deckId)
      throw new Error(translate('exports.publishedNoDownload'))
    }
    await downloadExport(
      {
        exportId: run.id,
        assetId: run.manifest.finalAssetId,
        sha256: run.manifest.finalSha256,
        deckVersionId: record.versionId,
      },
      valid
    )
    check()
    await removeExportRecovery(ownerId, deckId)
  } catch (error) {
    if (valid() && (record.terminal || run?.state === 'failed' || run?.state === 'canceled'))
      await removeExportRecovery(ownerId, deckId)
    throw error
  }
  return { resumed: !!recovered, versionId: record.versionId }
}
