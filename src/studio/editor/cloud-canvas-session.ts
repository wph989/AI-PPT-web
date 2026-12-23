import { nextTick } from 'vue'
import { diffDocumentModels } from '@aippt/protocol/diff'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import type { DocumentModel } from '@aippt/protocol/types'
import { editorRecoveryStore } from '@/modules/editor/editor-recovery'
import {
  DocumentSaveQueue,
  editorTransport,
  type EditorRecovery,
} from '@/modules/editor/save-queue'
import {
  createPptistIdentityMap,
  fromPptistDocument,
  type PptistDocument,
} from '@/modules/editor/pptist-adapter'

interface CanvasSessionOptions {
  eligible(): boolean
  capture(): PptistDocument | undefined
  confirmed(model: DocumentModel): void
  saving(value: boolean): void
  error(message: string): void
  workspaceId?: string
}

// 每次挂载独立持有投影和队列，切换文稿后迟到的请求不能重置另一份画布的编辑状态。
export class CloudCanvasSession {
  private readonly queue: DocumentSaveQueue
  private readonly identities = createPptistIdentityMap()
  private basis: DocumentModel
  private edit = 0
  private captured = 0
  private timer?: number
  private pending?: Promise<void>
  private active = true

  constructor(
    draft: EditorRecovery,
    private projection: PptistDocument,
    private options: CanvasSessionOptions
  ) {
    const eligible = () => this.active && options.eligible()
    this.basis = draft.projected
    this.queue = new DocumentSaveQueue(
      draft,
      editorRecoveryStore(draft.ownerId, draft.deckId, eligible),
      editorTransport(draft.deckId, { workspaceId: options.workspaceId }),
      eligible
    )
  }

  get unsaved() {
    return this.edit !== this.captured || !!this.queue.pendingEdits || !!this.pending
  }

  // 新建或复制的页面在保存时才会分配云端 ID，页序变化不会改变这份映射。
  cloudSlideId(viewId: string) {
    return this.identities.slides.get(viewId) ?? viewId
  }

  markDirty() {
    this.edit++
  }

  schedule() {
    if (!this.unsaved) return
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => void this.flush().catch(() => undefined), 1800)
  }

  dispose() {
    this.active = false
    window.clearTimeout(this.timer)
  }

  // 手动快照、导出和 AI 操作等待同一个请求，期间产生的修改也须一并提交。
  async flush(): Promise<void> {
    await nextTick()
    while (this.active && this.options.eligible()) {
      if (this.pending) {
        await this.pending
        continue
      }
      if (!this.unsaved) return
      this.pending = this.save().finally(() => {
        this.pending = undefined
      })
      await this.pending
    }
    throw new Error('当前文稿已切换，请重新核对。')
  }

  private async save() {
    window.clearTimeout(this.timer)
    this.options.saving(true)
    this.options.error('')
    try {
      const sequence = this.edit
      if (sequence !== this.captured) {
        const view = this.options.capture()
        if (!view) throw new Error('画布尚未就绪，请稍后保存。')
        const model = fromPptistDocument(this.basis, view, this.identities, this.projection)
        const delta = diffDocumentModels(this.basis, model, {
          completeSlideIds: this.basis.slideOrder,
        })
        if (delta.changes.length) {
          // 队列可能读到其他窗口的修改，下一次比较仍以用户实际看到的正文为准。
          const next = applyDocumentChanges(this.basis, delta.basis, delta.changes).model
          await this.queue.enqueueChanges(delta)
          this.basis = next
        }
        this.projection = view
        this.captured = sequence
      }
      if (this.queue.pendingEdits) {
        const confirmed = await this.queue.flush()
        if (this.active) this.options.confirmed(confirmed)
      }
    } catch (error) {
      if (this.active)
        this.options.error(
          error instanceof Error ? error.message : '云端保存失败，请保留当前画布。'
        )
      throw error
    } finally {
      if (this.active) this.options.saving(false)
    }
  }
}
