import { translate } from './messages'
import { isUuid } from '../shared/identity'
import type {
  DocumentModel,
  DocumentOperationReceipt,
  ManualDocumentOperationInput,
  WorkspaceSnapshot,
  DeckVersion,
  SaveInput,
  DocumentBasis,
  DocumentPatch,
} from '@aippt/protocol/types'
import { publicValidator } from '@aippt/protocol/validate'
import { cloneJson, canonicalJson } from '@aippt/protocol/json'
import { applyDocumentChanges } from '@aippt/protocol/operations'
import { api, ApiError } from '../shared/api'

export interface QueuedEdit {
  command: ManualDocumentOperationInput
  sent: boolean
  receipt?: DocumentOperationReceipt
}
export interface EditorRecovery {
  version: 1
  ownerId: string
  deckId: string
  clientInstanceId: string
  nextSequence: number
  baseline: DocumentModel
  projected: DocumentModel
  edits: QueuedEdit[]
  saveRequest?: { key: string; body: SaveInput }
}
export interface EditorRecoveryStore {
  save(state: EditorRecovery): Promise<void>
}
export interface EditorConflict {
  local: DocumentModel
  server: DocumentModel
}
interface SaveTransport {
  snapshot(): Promise<WorkspaceSnapshot>
  receipt(id: string): Promise<DocumentOperationReceipt>
  submit(command: ManualDocumentOperationInput): Promise<DocumentOperationReceipt>
  saveVersion(key: string, body: SaveInput): Promise<DeckVersion>
}

export function editorTransport(
  deckId: string,
  scope: { workspaceId?: string } = {}
): SaveTransport {
  return {
    snapshot: async () =>
      (
        await api.request<WorkspaceSnapshot>(`/decks/${deckId}/workspace`, {
          ...scope,
          schema: 'WorkspaceSnapshot',
        })
      ).data,
    receipt: async (id) =>
      (
        await api.request<DocumentOperationReceipt>(`/document-operations/${id}`, {
          ...scope,
          schema: 'DocumentOperationReceipt',
        })
      ).data,
    submit: async (body) =>
      (
        await api.request<DocumentOperationReceipt>(`/decks/${deckId}/operations`, {
          method: 'POST',
          body,
          idempotencyKey: body.operationId,
          ...scope,
          schema: 'DocumentOperationReceipt',
        })
      ).data,
    saveVersion: async (key, body) =>
      (
        await api.request<DeckVersion>(`/decks/${deckId}/versions`, {
          method: 'POST',
          body,
          idempotencyKey: key,
          ...scope,
          schema: 'DeckVersion',
        })
      ).data,
  }
}

export function createEditorRecovery(ownerId: string, model: DocumentModel): EditorRecovery {
  return {
    version: 1,
    ownerId,
    deckId: model.deckId,
    clientInstanceId: crypto.randomUUID(),
    nextSequence: 1,
    baseline: cloneJson(model),
    projected: cloneJson(model),
    edits: [],
  }
}

export function validateEditorRecovery(
  value: EditorRecovery,
  ownerId: string,
  deckId: string
): void {
  if (
    value.version !== 1 ||
    value.ownerId !== ownerId ||
    value.deckId !== deckId ||
    !Number.isSafeInteger(value.nextSequence) ||
    value.nextSequence < 1 ||
    !isUuid(value.clientInstanceId) ||
    value.baseline.deckId !== deckId ||
    value.projected.deckId !== deckId ||
    publicValidator.check('DocumentModel', value.baseline).length ||
    publicValidator.check('DocumentModel', value.projected).length ||
    !Array.isArray(value.edits)
  )
    throw new Error(translate('本地编辑草稿身份或模型无效，不能自动提交。'))
  const operations = new Set<string>()
  for (const [index, edit] of value.edits.entries()) {
    const command = edit.command
    if (
      publicValidator.check('ManualDocumentOperationInput', command).length ||
      command.manualContext.clientInstanceId !== value.clientInstanceId ||
      command.manualContext.clientSequence !== value.nextSequence + index ||
      operations.has(command.operationId) ||
      typeof edit.sent !== 'boolean' ||
      (index > 0 && (edit.sent || edit.receipt))
    )
      throw new Error(translate('本地编辑操作序列无效，不能更换身份后重发。'))
    operations.add(command.operationId)
    if (edit.receipt) checkReceipt(edit.receipt, command, deckId)
  }
  canonicalJson(value)
  if (
    value.saveRequest &&
    (!isUuid(value.saveRequest.key) ||
      publicValidator.check('SaveInput', value.saveRequest.body).length)
  )
    throw new Error(translate('原历史版本保存身份无效，不能自动换键。'))
}

function checkReceipt(
  receipt: DocumentOperationReceipt,
  command: ManualDocumentOperationInput,
  deckId: string
) {
  if (
    publicValidator.check('DocumentOperationReceipt', receipt).length ||
    receipt.operationId !== command.operationId ||
    receipt.deckId !== deckId ||
    receipt.origin !== 'manual' ||
    receipt.inputRevision !== command.basis.contentRevision ||
    canonicalJson(receipt.manualContext) !== canonicalJson(command.manualContext) ||
    (receipt.status === 'committed' &&
      (canonicalJson(receipt.normalizedChanges) !== canonicalJson(command.changes) ||
        canonicalJson(receipt.undoRelation ?? null) !==
          canonicalJson(command.undoRelation ?? null)))
  )
    throw new Error(translate('保存回执与原操作不一致，已保留草稿。'))
}

/** PPTist动作和整稿比较共用一个串行出口；任何外发前先保存原身份，未知结果先查回执。 */
export class DocumentSaveQueue {
  private state: EditorRecovery
  private mutations: Promise<unknown> = Promise.resolve()
  private flight: Promise<DocumentModel> | null = null
  private versionFlight: Promise<DeckVersion> | null = null
  private conflictSnapshot: DocumentModel | null = null
  private currentHistory: WorkspaceSnapshot['operationHistory'] | null = null
  constructor(
    initial: EditorRecovery,
    private readonly storage: EditorRecoveryStore,
    private readonly transport: SaveTransport,
    private readonly eligible: () => boolean
  ) {
    validateEditorRecovery(initial, initial.ownerId, initial.deckId)
    this.state = cloneJson(initial)
  }
  get snapshot(): EditorRecovery {
    return cloneJson(this.state)
  }
  // 界面每次编辑后都要读下面几项；它们不复制草稿，snapshot 则会整份深拷贝。
  /** 待服务器确认的编辑笔数。 */
  get pendingEdits(): number {
    return this.state.edits.length
  }
  /** 排在最前的是撤销或重做请求。 */
  get historyPending(): boolean {
    return !!this.state.edits[0]?.command.undoRelation
  }
  /** 历史版本保存的原请求尚待核对。 */
  get versionPending(): boolean {
    return !!this.state.saveRequest
  }
  /** 服务器已确认的正文。队列每次变更都换成新对象、不会原地修改；调用方只读，不得改动。 */
  get baseline(): Readonly<DocumentModel> {
    return this.state.baseline
  }
  get history(): WorkspaceSnapshot['operationHistory'] | null {
    return this.currentHistory ? cloneJson(this.currentHistory) : null
  }
  get conflict(): EditorConflict | null {
    return this.conflictSnapshot
      ? { local: cloneJson(this.state.projected), server: cloneJson(this.conflictSnapshot) }
      : null
  }
  async discardConflict(comparedLocal: DocumentModel): Promise<DocumentModel> {
    await this.mutations
    this.requireAccess()
    const canDiscard = () =>
      this.conflictSnapshot &&
      !this.flight &&
      !this.versionFlight &&
      !this.state.saveRequest &&
      this.state.edits.every((edit) => !edit.sent || edit.receipt?.status === 'rejected')
    if (!canDiscard())
      throw new Error(translate('请先核对原保存结果，不能放弃受理结果未知的请求。'))
    const current = await this.current()
    await this.mutate((state) => {
      if (!canDiscard()) throw new Error(translate('原保存状态已变化，请先重新核对。'))
      if (canonicalJson(state.projected) !== canonicalJson(comparedLocal))
        throw new Error(translate('本地草稿已变化，请重新保存并比较冲突内容。'))
      // 明确放弃后使用新客户端序列；旧拒绝回执可能已消耗序号，不能复用其身份。
      Object.assign(state, createEditorRecovery(state.ownerId, current.documentModel))
    })
    this.conflictSnapshot = null
    return cloneJson(current.documentModel)
  }
  private requireAccess() {
    if (!this.eligible()) throw new Error(translate('编辑资格已变化，请重新读取权限与文稿状态。'))
  }
  private mutate<T>(work: (state: EditorRecovery) => T): Promise<T> {
    const task = this.mutations.then(async () => {
      this.requireAccess()
      const next = cloneJson(this.state),
        result = work(next)
      await this.storage.save(next)
      this.requireAccess()
      this.state = next
      return result
    })
    this.mutations = task.catch(() => undefined)
    return task
  }
  async enqueueChanges(delta: { basis: DocumentBasis; changes: DocumentPatch[] }): Promise<void> {
    // 入队前冻结增量，后续编辑不能改变等待落盘的同一操作。
    const frozen = cloneJson(delta)
    await this.mutate((state) => {
      if (state.edits.some((edit) => edit.receipt?.status === 'rejected'))
        throw new Error(translate('前一保存操作已被拒绝，请保留草稿并比较服务器内容。'))
      if (frozen.changes.length) this.append(state, frozen)
    })
  }
  private append(
    state: EditorRecovery,
    delta: { basis: DocumentBasis; changes: DocumentPatch[] }
  ): void {
    const command: ManualDocumentOperationInput = {
      operationId: crypto.randomUUID(),
      schemaVersion: 1,
      ...delta,
      manualContext: {
        clientInstanceId: state.clientInstanceId,
        clientSequence: state.nextSequence + state.edits.length,
        undoGroupId: crypto.randomUUID(),
      },
    }
    state.projected = applyDocumentChanges(state.projected, delta.basis, delta.changes).model
    state.edits.push({ command, sent: false })
  }
  flush(): Promise<DocumentModel> {
    if (this.flight) return this.flight
    this.flight = this.drain().finally(() => {
      this.flight = null
    })
    return this.flight
  }
  async enqueueHistory(kind: 'undo' | 'redo', operationId: string): Promise<void> {
    await this.mutations
    if (this.flight || this.versionFlight || this.state.edits.length || this.state.saveRequest)
      throw new Error(translate('请先核对原保存结果，再撤销或重做。'))
    const current = await this.current()
    if (current.writeControl.mode !== 'editable')
      throw new Error(translate('生成或恢复期间正文只读。'))
    if (current.operationHistory?.[kind] !== operationId)
      throw new Error(translate('编辑历史已变化，请重新读取当前撤销或重做操作。'))
    await this.mutate((state) => {
      if (state.edits.length || state.saveRequest)
        throw new Error(translate('编辑状态已变化，请先保存当前草稿。'))
      state.baseline = cloneJson(current.documentModel)
      state.projected = cloneJson(current.documentModel)
      // 只持久化原身份和撤销意图；可信逆操作由服务器核对后执行，不在客户端回放旧整稿。
      state.edits.push({
        sent: false,
        command: {
          operationId: crypto.randomUUID(),
          schemaVersion: 1,
          changes: [],
          basis: {
            contentRevision: current.documentModel.contentRevision,
            structureRevision: current.documentModel.structureRevision,
            environmentRevision: current.documentModel.environmentRevision,
            elementRevisions: [],
          },
          manualContext: {
            clientInstanceId: state.clientInstanceId,
            clientSequence: state.nextSequence,
            undoGroupId: crypto.randomUUID(),
          },
          undoRelation: { kind, operationId },
        },
      })
    })
  }
  saveVersion(reason: SaveInput['reason'] = 'manual'): Promise<DeckVersion> {
    if (this.versionFlight) return this.versionFlight
    this.versionFlight = this.persistVersion(reason).finally(() => {
      this.versionFlight = null
    })
    return this.versionFlight
  }
  private async persistVersion(reason: SaveInput['reason']): Promise<DeckVersion> {
    this.requireAccess()
    // 未知版本写入优先核对原请求；不能先保存新稿、再把原键绑定到不同内容修订。
    if (!this.state.saveRequest) {
      const model = await this.flush()
      await this.mutate((state) => {
        state.saveRequest = {
          key: crypto.randomUUID(),
          body: { expectedContentRevision: model.contentRevision, reason },
        }
      })
    }
    const request = cloneJson(this.state.saveRequest!)
    let result: DeckVersion
    try {
      result = await this.transport.saveVersion(request.key, request.body)
    } catch (failure) {
      // 此错误只会在原键没有成功版本时返回；解除过期基准，下一次保存重新读取最新稿。
      // 断连、5xx及其他不能证明未写入的响应仍保留原身份，不能盲目换键。
      if (
        failure instanceof ApiError &&
        failure.status === 409 &&
        failure.code === 'SAVE_REVISION_CONFLICT'
      )
        await this.mutate((state) => {
          delete state.saveRequest
        })
      throw failure
    }
    this.requireAccess()
    if (
      publicValidator.check('DeckVersion', result).length ||
      result.deckId !== this.state.deckId ||
      result.snapshot.model.deckId !== this.state.deckId ||
      result.contentRevision !== request.body.expectedContentRevision ||
      result.snapshot.model.contentRevision !== result.contentRevision ||
      result.reason !== request.body.reason
    )
      throw new Error(translate('历史版本回执与原保存请求不一致，请核对原请求。'))
    await this.mutate((state) => {
      delete state.saveRequest
    })
    return result
  }
  private async current(): Promise<WorkspaceSnapshot> {
    this.requireAccess()
    const current = await this.transport.snapshot()
    this.requireAccess()
    if (
      publicValidator.check('WorkspaceSnapshot', current).length ||
      current.deck.id !== this.state.deckId ||
      current.deck.ownerId !== this.state.ownerId ||
      current.documentModel.deckId !== this.state.deckId ||
      current.documentModel.contentRevision < this.state.baseline.contentRevision
    )
      throw new Error(translate('服务器文稿快照身份或修订不一致，请保留草稿。'))
    this.currentHistory = cloneJson(current.operationHistory ?? { undo: null, redo: null })
    return current
  }
  private async drain(): Promise<DocumentModel> {
    await this.mutations
    let current = await this.current()
    while (this.state.edits.length) {
      this.requireAccess()
      const edit = cloneJson(this.state.edits[0])
      let receipt = edit.receipt
      if (receipt?.status === 'rejected') {
        if (edit.command.undoRelation) {
          await this.settleHistoryRejection(current)
          throw new Error(receipt.error.message)
        }
        this.conflictSnapshot = cloneJson(current.documentModel)
        throw new Error(receipt.error.message)
      }
      if (!receipt && edit.sent) {
        try {
          receipt = await this.transport.receipt(edit.command.operationId)
        } catch (failure) {
          if (!(failure instanceof ApiError) || failure.status !== 404) throw failure
          // 未找到不代表原请求不会晚到；只允许复用相同身份及载荷，服务端负责幂等串行化。
        }
        this.requireAccess()
      }
      if (!receipt) {
        if (current.writeControl.mode !== 'editable')
          throw new Error(translate('生成或恢复期间正文只读，本地草稿已保留。'))
        // 重连先用最新权威稿检查对象基准，冲突时不把离线整稿覆盖到服务器。
        try {
          if (!edit.command.undoRelation)
            applyDocumentChanges(current.documentModel, edit.command.basis, edit.command.changes)
        } catch (failure) {
          // 只有未发送的本地拒绝才能放弃；404后的旧请求仍可能晚到，必须保留原身份。
          if (!edit.sent) this.conflictSnapshot = cloneJson(current.documentModel)
          throw failure
        }
        await this.mutate((state) => {
          state.edits[0].sent = true
        })
        this.requireAccess()
        try {
          receipt = await this.transport.submit(edit.command)
        } catch (failure) {
          // 本地预检证明本次未外发；已外发过的旧请求仍保留未知状态，不能据此抹掉历史。
          if (!edit.sent && failure instanceof ApiError && failure.requestNotSent)
            await this.mutate((state) => {
              state.edits[0].sent = false
            })
          throw failure
        }
        this.requireAccess()
      }
      checkReceipt(receipt, edit.command, this.state.deckId)
      const confirmed = receipt
      await this.mutate((state) => {
        state.edits[0].receipt = cloneJson(confirmed)
      })
      if (confirmed.status === 'rejected') {
        if (edit.command.undoRelation) {
          await this.settleHistoryRejection(current)
          throw new Error(confirmed.error.message)
        }
        this.conflictSnapshot = cloneJson(current.documentModel)
        throw new Error(confirmed.error.message)
      }
      current = await this.current()
      if (current.documentModel.contentRevision < confirmed.resultRevision)
        throw new Error(translate('服务器快照尚未包含已确认操作，请核对原回执。'))
      await this.mutate((state) => {
        state.baseline = cloneJson(current.documentModel)
        state.edits.shift()
        state.nextSequence++
        // 最后一笔确认后才能用最新权威稿替换投影；排队意图尚未提交时继续保留。
        if (!state.edits.length) state.projected = cloneJson(current.documentModel)
      })
    }
    this.conflictSnapshot = null
    return cloneJson(current.documentModel)
  }
  private async settleHistoryRejection(current: WorkspaceSnapshot) {
    await this.mutate((state) => {
      if (state.edits.length !== 1 || !state.edits[0].command.undoRelation)
        throw new Error(translate('原撤销请求仍需核对。'))
      state.edits.shift()
      state.nextSequence++
      state.baseline = cloneJson(current.documentModel)
      state.projected = cloneJson(current.documentModel)
    })
    this.conflictSnapshot = null
  }
}
