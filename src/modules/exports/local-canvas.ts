import type { PptistDocument } from '../editor/pptist-adapter'

const key = 'aippt.local-canvas.v1'

// 画布独立于协议握手，组织登录跳转回来时仍要能在原标签页恢复。
export function saveLocalCanvas(document: PptistDocument, title: string, ownerId?: string) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ document, title, ownerId, savedAt: Date.now() }))
    return true
  } catch {
    return false
  }
}

export function readLocalCanvas(
  ownerId?: string
): { document: PptistDocument; title: string } | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (
      !draft ||
      (draft.ownerId && draft.ownerId !== ownerId) ||
      !Number.isFinite(draft.savedAt) ||
      draft.savedAt > Date.now() + 60000 ||
      Date.now() - draft.savedAt >= 86400000 ||
      typeof draft.title !== 'string' ||
      !Array.isArray(draft.document?.slides) ||
      !draft.document.slides.length ||
      !draft.document.theme ||
      !(draft.document.width > 0 && draft.document.height > 0)
    )
      return null
    return { document: draft.document, title: draft.title }
  } catch {
    return null
  }
}

export function clearLocalCanvas() {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // 禁用站点存储时没有可删除的本地副本。
  }
}
