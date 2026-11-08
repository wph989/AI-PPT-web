import { expect, it } from 'vitest'
import { readLocation } from './page-location'
it('恢复页面与稳定文稿身份，缺少文稿时回到目录', () => {
  expect(readLocation('#/authoring?deck=abc-123')).toEqual({ view: 'authoring', deckId: 'abc-123' })
  expect(readLocation('#/authoring?deck=%3Cscript%3E').view).toBe('library')
  expect(readLocation('#/library?q=test&cursor=opaque').view).toBe('library')
  expect(readLocation('#/unknown').view).toBe('home')
})
