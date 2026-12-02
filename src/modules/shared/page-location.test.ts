import { expect, it } from 'vitest'
import { primaryWorkspaceOf, readLocation } from './page-location'

it('恢复页面与稳定文稿身份，缺少文稿时回到工作台首页', () => {
  expect(readLocation('#/authoring?deck=abc-123')).toEqual({ view: 'authoring', deckId: 'abc-123' })
  expect(readLocation('#/authoring?deck=%3Cscript%3E').view).toBe('home')
  expect(readLocation('#/templates').view).toBe('templates')
  expect(readLocation('#/knowledge').view).toBe('knowledge')
  expect(readLocation('#/library?q=test&cursor=opaque').view).toBe('library')
  expect(readLocation('#/downloads').view).toBe('downloads')
  expect(readLocation('#/settings-security').view).toBe('settings-security')
  expect(readLocation('#/unknown').view).toBe('home')
  expect(primaryWorkspaceOf('templates')).toBe('templates')
  expect(primaryWorkspaceOf('knowledge')).toBe('knowledge')
  expect(primaryWorkspaceOf('assets')).toBe('knowledge')
  expect(primaryWorkspaceOf('downloads')).toBe('console')
  expect(primaryWorkspaceOf('ai-models')).toBe('console')
  expect(primaryWorkspaceOf('settings-security')).toBe('console')
  expect(primaryWorkspaceOf('library')).toBe('home')
})
