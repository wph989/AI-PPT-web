import { afterEach, describe, expect, it } from 'vitest'
import { setLocale } from '../i18n'
import { formatDate } from './format'

afterEach(() => setLocale('zh-CN', false))

describe('本地化格式', () => {
  it('日期显示跟随当前界面语言', () => {
    const value = new Date(Date.UTC(2025, 3, 2, 12))
    setLocale('zh-CN', false)
    const chineseDate = formatDate(value)
    setLocale('en-US', false)

    expect(formatDate(value)).not.toBe(chineseDate)
  })
})
