// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { clearGuestDraft, consumeGuestDraft, readGuestDraft, saveGuestDraft } from './guest-draft'

describe('guest-draft', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
  })

  it('saves and reads valid guest prompt draft within TTL', () => {
    const saved = saveGuestDraft({
      topic: '  2026 Q3 智能制造转型汇报  ',
      scenarioId: 'mfg',
      templateLabel: '商务战略深蓝母版',
      returnView: 'home',
    })
    expect(saved).toBe(true)

    const loaded = readGuestDraft()
    expect(loaded).not.toBeNull()
    expect(loaded?.topic).toBe('2026 Q3 智能制造转型汇报')
    expect(loaded?.scenarioId).toBe('mfg')
    expect(loaded?.templateLabel).toBe('商务战略深蓝母版')
    expect(loaded?.returnView).toBe('home')
  })

  it('ignores completely empty drafts and clears existing storage', () => {
    saveGuestDraft({ topic: '现有草稿' })
    expect(readGuestDraft()).not.toBeNull()

    const savedEmpty = saveGuestDraft({ topic: '   ' })
    expect(savedEmpty).toBe(false)
    expect(readGuestDraft()).toBeNull()
  })

  it('consumes draft once and removes it from sessionStorage', () => {
    saveGuestDraft({ topic: 'Series B 融资路演' })
    const first = consumeGuestDraft()
    expect(first?.topic).toBe('Series B 融资路演')
    expect(readGuestDraft()).toBeNull()
    expect(consumeGuestDraft()).toBeNull()
  })

  it('drops expired or corrupted drafts safely', () => {
    saveGuestDraft({ topic: '即将过期的草稿' })
    const saved = readGuestDraft()!
    const expiredNow = saved.savedAt + 24 * 60 * 60 * 1000 + 1000
    expect(readGuestDraft(expiredNow)).toBeNull()
    expect(window.sessionStorage.getItem('aippt.guest.draft')).toBeNull()

    window.sessionStorage.setItem('aippt.guest.draft', '{not-valid-json')
    expect(readGuestDraft()).toBeNull()
    expect(window.sessionStorage.getItem('aippt.guest.draft')).toBeNull()
  })

  it('clears draft on explicit reset', () => {
    saveGuestDraft({ topic: 'AI Agent 架构评审' })
    clearGuestDraft()
    expect(readGuestDraft()).toBeNull()
  })
})
