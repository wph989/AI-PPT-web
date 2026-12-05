import { afterEach, describe, expect, it } from 'vitest'
import { computed } from 'vue'
import { currentLocale, setLocale, translate } from './index'

afterEach(() => setLocale('zh-CN', false))

describe('界面语言', () => {
  it('切换后同步更新翻译和依赖翻译的计算值', () => {
    const homeLabel = computed(() => translate('navigation.home'))

    expect(homeLabel.value).toBe('工作台')
    setLocale('en-US', false)

    expect(currentLocale()).toBe('en-US')
    expect(homeLabel.value).toBe('Workspace')
  })

  it('提供两种完整且稳定的界面语言标识', () => {
    setLocale('en-US', false)
    expect(translate('language.english')).toBe('English')
    setLocale('zh-CN', false)
    expect(translate('language.english')).toBe('English')
    expect(translate('language.chinese')).toBe('简体中文')
  })
})
