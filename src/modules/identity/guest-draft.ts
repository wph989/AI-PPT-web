export interface GuestCreationDraft {
  topic: string
  scenarioId?: string
  templateLabel?: string
  returnView?: 'home' | 'templates' | 'knowledge'
  savedAt: number
}

const GUEST_DRAFT_KEY = 'aippt.guest.draft'
const GUEST_DRAFT_TTL_MS = 24 * 60 * 60 * 1000

/** 将未登录访客的起稿输入暂存在当前浏览器会话内，登录后自动回填。 */
export function saveGuestDraft(draft: Omit<GuestCreationDraft, 'savedAt'>): boolean {
  const topic = draft.topic.trim()
  const scenarioId = draft.scenarioId?.trim() || undefined
  const templateLabel = draft.templateLabel?.trim() || undefined

  if (!topic && !scenarioId && !templateLabel) {
    clearGuestDraft()
    return false
  }

  const payload: GuestCreationDraft = {
    topic,
    ...(scenarioId ? { scenarioId } : {}),
    ...(templateLabel ? { templateLabel } : {}),
    ...(draft.returnView ? { returnView: draft.returnView } : {}),
    savedAt: Date.now(),
  }

  try {
    if (typeof window === 'undefined') return false
    window.sessionStorage.setItem(GUEST_DRAFT_KEY, JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

/** 读取仍在有效期内的访客草稿；损坏或过期内容会自动清理。 */
export function readGuestDraft(now = Date.now()): GuestCreationDraft | null {
  try {
    if (typeof window === 'undefined') return null
    const raw = window.sessionStorage.getItem(GUEST_DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<GuestCreationDraft>
    if (
      !parsed ||
      typeof parsed.savedAt !== 'number' ||
      !Number.isFinite(parsed.savedAt) ||
      now - parsed.savedAt > GUEST_DRAFT_TTL_MS ||
      now < parsed.savedAt - 60_000
    ) {
      clearGuestDraft()
      return null
    }
    const topic = typeof parsed.topic === 'string' ? parsed.topic.trim() : ''
    const scenarioId =
      typeof parsed.scenarioId === 'string' && parsed.scenarioId.trim()
        ? parsed.scenarioId.trim()
        : undefined
    const templateLabel =
      typeof parsed.templateLabel === 'string' && parsed.templateLabel.trim()
        ? parsed.templateLabel.trim()
        : undefined
    if (!topic && !scenarioId && !templateLabel) {
      clearGuestDraft()
      return null
    }
    return {
      topic,
      ...(scenarioId ? { scenarioId } : {}),
      ...(templateLabel ? { templateLabel } : {}),
      ...(parsed.returnView === 'home' ||
      parsed.returnView === 'templates' ||
      parsed.returnView === 'knowledge'
        ? { returnView: parsed.returnView }
        : {}),
      savedAt: parsed.savedAt,
    }
  } catch {
    clearGuestDraft()
    return null
  }
}

/** 一次性消费访客草稿并立即清理缓存，防止重复回填。 */
export function consumeGuestDraft(now = Date.now()): GuestCreationDraft | null {
  const draft = readGuestDraft(now)
  if (draft) clearGuestDraft()
  return draft
}

export function clearGuestDraft(): void {
  try {
    if (typeof window === 'undefined') return
    window.sessionStorage.removeItem(GUEST_DRAFT_KEY)
  } catch {
    // 忽略受限存储环境异常
  }
}
