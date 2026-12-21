import type {
  Accepted,
  DeckCreated,
  DeckImportInput,
  DeckImportRun,
  DocumentOperationReceipt,
  ManualDocumentOperationInput,
  OutlinePage,
  WorkspaceSnapshot,
} from '@aippt/protocol/types'
import { diffDocumentModels } from '@aippt/protocol/diff'
import { uploadCanvasImages } from './cloud-images'
import { normalizePptistImportForCloud, type PptistDocument } from '@/modules/editor/pptist-adapter'
import { PPTIST_IMPORT_PARSER } from '@/modules/editor/pptist-import-contract'
import { deckImportMime } from '@/modules/exports/deck-import'
import { api } from '@/modules/shared/api'
import { advanceUpload, fileSha256, type AssetUpload } from '@/modules/shared/asset-upload'
import { pollWhile } from '@/modules/shared/wait-until'

export interface PromoteLocalDeckOptions {
  capturedView: PptistDocument
  title: string
  file?: File
  workspaceId: string | null
  isEn: boolean
  onStatus: (message: string) => void
}

export interface PromoteLocalDeckResult {
  deckId: string
  skippedTypes: string[]
}

function scopeParam(workspaceId: string | null) {
  return workspaceId ? { workspaceId } : {}
}

/**
 * 兜底云端建稿：当本地画布无原始 PPTX 文件，或原始 PPTX 含未验证外部链接导致包图导入被拒时，
 * 复用已上传的素材和同一份规范化结果，避免重建后页面内容发生变化。
 */
export async function createCloudDeckFromViewFallback(
  normalized: ReturnType<typeof normalizePptistImportForCloud>,
  title: string,
  workspaceId: string | null
): Promise<string> {
  const safeTitle = Array.from(title.trim() || '导入演示文稿')
    .slice(0, 160)
    .join('')
  const created = await api.request<DeckCreated>('/decks', {
    method: 'POST',
    idempotencyKey: crypto.randomUUID(),
    schema: 'DeckCreated',
    ...scopeParam(workspaceId),
    body: {
      title: safeTitle,
      origin: 'blank',
    },
  })
  const newDeckId = created.data.deck.id
  const blankWs = (
    await api.request<WorkspaceSnapshot>(`/decks/${newDeckId}/workspace`, {
      schema: 'WorkspaceSnapshot',
      ...scopeParam(workspaceId),
    })
  ).data
  const baseModel = blankWs.documentModel
  // 服务端依据插入页面内的图片身份独立登记资产，预演时使用相同的清单。
  const baseline = { ...baseModel, resourceManifest: normalized.model.resourceManifest }
  const targetModel = {
    ...normalized.model,
    deckId: newDeckId,
    contentRevision: baseModel.contentRevision,
    structureRevision: baseModel.structureRevision,
    environmentRevision: baseModel.environmentRevision,
  }
  const delta = diffDocumentModels(baseline, targetModel, {
    completeSlideIds: baseModel.slideOrder,
  })
  if (delta.changes.length) {
    const opId = crypto.randomUUID()
    const receipt = await api.request<DocumentOperationReceipt>(`/decks/${newDeckId}/operations`, {
      method: 'POST',
      idempotencyKey: opId,
      schema: 'DocumentOperationReceipt',
      ...scopeParam(workspaceId),
      body: {
        operationId: opId,
        schemaVersion: 1,
        basis: delta.basis,
        changes: delta.changes,
        manualContext: {
          clientInstanceId: crypto.randomUUID(),
          clientSequence: 1,
          undoGroupId: crypto.randomUUID(),
        },
      } satisfies ManualDocumentOperationInput,
    })
    if (receipt.data.status !== 'committed') throw new Error('云端未确认保存，已保留本地画布。')
  }
  return newDeckId
}

/**
 * 将本地导入的 PPTX 或自由画布升级为云端权威文稿，保留页面结构并解锁 AI 协作编辑。
 */
export async function promoteLocalDeckToCloud(
  options: PromoteLocalDeckOptions
): Promise<PromoteLocalDeckResult> {
  const { capturedView, file, workspaceId, isEn, onStatus } = options
  const title = options.title.trim().slice(0, 160) || '导入演示文稿'
  let newDeckId: string | null = null
  onStatus(isEn ? 'Preparing slide images…' : '正在处理页面图片…')
  const images = await uploadCanvasImages(capturedView, workspaceId)
  const normalized = normalizePptistImportForCloud(capturedView, crypto.randomUUID(), images)
  const skippedTypes = normalized.skippedTypes
  if (file) {
    let importRequested = false
    try {
      const uploadRecord: AssetUpload = {
        input: {
          purpose: 'deck_import',
          filename: file.name,
          mimeType: deckImportMime,
          sizeBytes: file.size,
          sha256: await fileSha256(file),
          visibility: workspaceId ? 'workspace' : 'private',
          workspaceId,
        },
        createKey: crypto.randomUUID(),
        completeKey: crypto.randomUUID(),
      }
      onStatus(isEn ? 'Uploading PPTX…' : '正在同步原始 PPTX 到云端…')
      const advance = () =>
        advanceUpload(uploadRecord, file, {
          persist: () => Promise.resolve(),
          check: () => undefined,
          purpose: 'deck_import',
          changedText: '上传原件状态不一致',
          ...(workspaceId ? { workspaceId } : {}),
        })
      let uploaded = await advance()
      if (uploaded.status === 'verifying') {
        onStatus(isEn ? 'Verifying OOXML…' : '正在校验 PPTX 包结构…')
        uploaded = await pollWhile(uploaded, advance, (s) => s.status === 'verifying', 30000)
      }
      if (uploaded.status === 'ready' && uploaded.assetId) {
        onStatus(isEn ? 'Building cloud deck…' : '正在构建云端可编辑模型…')
        importRequested = true
        const accepted = await api.request<Accepted>('/deck-imports', {
          method: 'POST',
          idempotencyKey: crypto.randomUUID(),
          schema: 'Accepted',
          ...scopeParam(workspaceId),
          body: {
            assetId: uploaded.assetId,
            title,
            originExportId: null,
            normalizedModel: normalized.model,
            normalization: {
              parserId: PPTIST_IMPORT_PARSER.id,
              parserVersion: PPTIST_IMPORT_PARSER.version,
              warnings: normalized.warnings,
            },
          } satisfies DeckImportInput,
        })
        const importId = accepted.data.resourceId || accepted.data.taskId
        const readImportRun = async () =>
          (
            await api.request<DeckImportRun>(`/deck-imports/${importId}`, {
              schema: 'DeckImportRun',
              ...scopeParam(workspaceId),
            })
          ).data
        let run = await readImportRun()
        run = await pollWhile(
          run,
          readImportRun,
          (r) => ['queued', 'parsing', 'compiling'].includes(r.state),
          45000
        )
        if (run.state === 'completed' && run.resultDeckId) {
          newDeckId = run.resultDeckId
        } else if (run.state !== 'failed') {
          throw new Error(
            run.state === 'cancelled' ? '导入已取消。' : '云端仍在导入，请在任务列表查看进度。'
          )
        }
      }
    } catch (error) {
      // 受理结果不明时不能再建第二份文稿。
      if (importRequested) throw error
      newDeckId = null
    }
  }

  if (!newDeckId) {
    onStatus(isEn ? 'Creating cloud workspace…' : '正在建立云端 AI 创作空间…')
    newDeckId = await createCloudDeckFromViewFallback(normalized, title, workspaceId)
  }

  return { deckId: newDeckId, skippedTypes }
}

export function extractLocalOutlinePages(doc: PptistDocument, isEn: boolean): OutlinePage[] {
  return doc.slides.map((slide, idx) => {
    const plainText = slide.elements
      .map((el) => {
        if (el.type === 'text') return el.content.replace(/<[^>]+>/g, '').trim()
        if (el.type === 'shape' && el.text) return el.text.content.replace(/<[^>]+>/g, '').trim()
        return ''
      })
      .find((t) => t.length > 0)
    return {
      clientItemId: crypto.randomUUID(),
      title: plainText ? Array.from(plainText).slice(0, 60).join('') : `第 ${idx + 1} 页`,
      purpose: isEn ? 'Imported slide content' : '导入页面内容，可通过 AI 润色或改版',
      points: [],
    }
  })
}
