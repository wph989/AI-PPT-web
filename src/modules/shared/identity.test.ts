import { expect, test } from 'vitest'
import { isUuid } from './identity'

test('恢复身份接受完整UUID，拒绝长度正确但结构损坏的值', () => {
  expect(isUuid('00000000-0000-4000-8000-000000000099')).toBe(true)
  expect(isUuid('ABCDEF00-1234-5678-9ABC-ABCDEF123456')).toBe(true)
  for (const value of ['-'.repeat(36), 'a'.repeat(36), null, undefined, 123, ' uuid ', {}])
    expect(isUuid(value)).toBe(false)
})
