import { translate } from './messages'
import { reactive, readonly } from 'vue'
import { isUuid } from './identity'
import { DOCUMENT_RULE_VERSION } from '@aippt/protocol/operations'

export const protocolVersion = __AIPPT_PROTOCOL_VERSION__
export const documentRulesVersion = DOCUMENT_RULE_VERSION
export interface RuntimeIdentity {
  protocolVersion: string
  documentRulesVersion: string
  datasetId: string
}

/** 页面握手后冻结身份，部署切换不能把内存中的旧请求转投新数据集。 */
export class ClientRuntime {
  private identity: RuntimeIdentity | null = null
  private readonly mutable = reactive({ blocked: false, saving: false, saveError: '' })
  readonly state = readonly(this.mutable)
  private readonly preservers = new Set<() => Promise<void>>()
  private preservation: Promise<void> | undefined

  current(): RuntimeIdentity {
    if (!this.identity) throw new Error(translate('尚未核对服务版本与数据环境，请等待会话加载。'))
    return { ...this.identity }
  }

  headers(): Record<string, string> {
    return {
      'x-aippt-protocol': protocolVersion,
      'x-aippt-document-rules': documentRulesVersion,
      ...(this.identity ? { 'x-aippt-dataset': this.identity.datasetId } : {}),
    }
  }

  observe(headers: Headers, handshake: boolean): boolean {
    if (this.state.blocked) return false
    const incoming = {
      protocolVersion: headers.get('x-aippt-protocol') ?? '',
      documentRulesVersion: headers.get('x-aippt-document-rules') ?? '',
      datasetId: headers.get('x-aippt-dataset') ?? '',
    }
    if (
      incoming.protocolVersion !== protocolVersion ||
      incoming.documentRulesVersion !== documentRulesVersion ||
      !isUuid(incoming.datasetId) ||
      (this.identity && this.identity.datasetId !== incoming.datasetId) ||
      (!this.identity && !handshake)
    ) {
      this.block()
      return false
    }
    this.identity ??= incoming
    return true
  }

  preserve(callback: () => Promise<void>): () => void {
    this.preservers.add(callback)
    return () => this.preservers.delete(callback)
  }

  block(): void {
    if (this.state.blocked) return
    this.mutable.blocked = true
    void this.saveLocal()
  }

  saveLocal(): Promise<void> {
    if (this.preservation) return this.preservation
    this.mutable.saving = true
    this.mutable.saveError = ''
    this.preservation = Promise.allSettled(
      [...this.preservers].map((save) => Promise.resolve().then(save))
    )
      .then((results) => {
        if (results.some((result) => result.status === 'rejected'))
          this.mutable.saveError = translate(
            '本地草稿保存失败，请保留当前页面并释放浏览器存储空间后重试。'
          )
      })
      .finally(() => {
        this.mutable.saving = false
        this.preservation = undefined
      })
    return this.preservation
  }
}

export const clientRuntime = new ClientRuntime()
export function recoveryScope(identity = clientRuntime.current()): string {
  return `aippt:${identity.protocolVersion}:${identity.documentRulesVersion}:${identity.datasetId}:`
}

export function eventSourceUrl(path: string): string {
  if (clientRuntime.state.blocked)
    throw new Error(translate('页面版本或数据环境已变化，请保存本地编辑后刷新。'))
  const identity = clientRuntime.current()
  return `${path}?${new URLSearchParams({ ...identity })}`
}
