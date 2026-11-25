// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import useCopyAndPasteElement from '@/hooks/useCopyAndPasteElement'
import useSlideHandler from '@/hooks/useSlideHandler'
import useDeleteElement from '@/hooks/useDeleteElement'
import type { ContextmenuItem } from '@/components/Contextmenu/types'
import { copyText, readClipboard, pasteCustomClipboardString } from '@/utils/clipboard'
import type { PPTTextElement, Slide } from '@/types/slides'

const callbacks = vi.hoisted(() => ({ paste: vi.fn(), warning: vi.fn() }))
vi.mock('@/hooks/useHistorySnapshot', () => ({ default: () => ({ addHistorySnapshot: vi.fn() }) }))
vi.mock('@/hooks/usePasteTextClipboardData', () => ({
  default: () => ({ pasteTextClipboardData: callbacks.paste }),
}))
vi.mock('@/utils/message', () => ({ default: { warning: callbacks.warning } }))

const writeText = vi.fn(),
  readText = vi.fn()
beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  writeText.mockReset().mockResolvedValue(undefined)
  readText.mockReset().mockResolvedValue('text')
  vi.stubGlobal('navigator', { clipboard: { writeText, readText } })
  const element = (id: string) => ({ id, type: 'text', content: `<p>${id}</p>` }) as PPTTextElement
  useSlidesStore().setSlides([
    { id: 'slide-a', elements: [element('a')] },
    { id: 'slide-b', elements: [element('b')] },
  ] as Slide[])
  useMainStore().setActiveElementIdList(['a'])
})
afterEach(() => vi.unstubAllGlobals())

test('读取拒绝、空内容和缺少API均明确结束Promise', async () => {
  readText.mockRejectedValueOnce(new Error('denied'))
  await expect(readClipboard()).rejects.toThrow('无法读取剪贴板')
  readText.mockResolvedValueOnce('')
  await expect(readClipboard()).rejects.toThrow('剪贴板为空')
  vi.stubGlobal('navigator', {})
  await expect(copyText('data')).rejects.toThrow('无法写入剪贴板')
})

test('对象和页面复制能由统一协议读回，普通JSON和无效编辑数据保持文本', async () => {
  const elementText = await useCopyAndPasteElement().copyElement()
  expect(pasteCustomClipboardString(elementText!)).toMatchObject({
    type: 'elements',
    data: [{ id: 'a' }],
  })
  await useSlideHandler().copySlide()
  expect(pasteCustomClipboardString(writeText.mock.calls.at(-1)![0])).toMatchObject({
    type: 'slides',
    data: [{ id: 'slide-a' }],
  })
  for (const text of [
    '普通文本',
    '{"type":"elements","data":[]}',
    '{"format":"aippt-editor-clipboard","type":"elements","data":null}',
  ])
    expect(pasteCustomClipboardString(text)).toBe(text)
})

test('复制被拒绝时对象和页面都保留', async () => {
  writeText.mockRejectedValue(new Error('denied'))
  await useCopyAndPasteElement().cutElement()
  await useSlideHandler().cutSlide()
  expect(
    useSlidesStore().slides.map((slide) => slide.elements.map((element) => element.id))
  ).toEqual([['a'], ['b']])
  expect(callbacks.warning).toHaveBeenCalledTimes(2)
})

test('等待复制期间切换选区，只删除原页面的原对象', async () => {
  let finish!: () => void
  writeText.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      })
  )
  const pending = useCopyAndPasteElement().cutElement()
  expect(useSlidesStore().slides[0].elements).toHaveLength(1)
  useSlidesStore().updateSlideIndex(1)
  useMainStore().setActiveElementIdList(['b'])
  finish()
  await pending
  expect(useSlidesStore().slides[0].elements).toHaveLength(0)
  expect(useSlidesStore().slides[1].elements[0].id).toBe('b')
  expect(useMainStore().activeElementIdList).toEqual(['b'])
})

test('页面剪切等待成功，并按原页面身份删除', async () => {
  let finish!: () => void
  writeText.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      })
  )
  const pending = useSlideHandler().cutSlide()
  useSlidesStore().updateSlideIndex(1)
  finish()
  await pending
  expect(useSlidesStore().slides.map((slide) => slide.id)).toEqual(['slide-b'])
})

test('快速复制使用已确认写入的同一份数据，不再请求读取权限', async () => {
  readText.mockRejectedValue(new Error('read denied'))
  await useCopyAndPasteElement().quickCopyElement()
  expect(callbacks.paste).toHaveBeenCalledWith(writeText.mock.calls[0][0])
  expect(readText).not.toHaveBeenCalled()
})

test('复制期间原对象被修改，保留尚未复制的新内容', async () => {
  let finish!: () => void
  writeText.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      })
  )
  const pending = useCopyAndPasteElement().cutElement()
  useSlidesStore().updateSlide({
    elements: [
      { ...useSlidesStore().slides[0].elements[0], content: '<p>新内容</p>' } as PPTTextElement,
    ],
  })
  finish()
  await pending
  expect((useSlidesStore().slides[0].elements[0] as PPTTextElement).content).toBe('<p>新内容</p>')
  expect(callbacks.warning).toHaveBeenCalledWith('原对象已变化，已复制原内容并保留当前对象。')
})

test('复制期间重开相同页面身份，不删除新打开文稿的页面', async () => {
  let finish!: () => void
  writeText.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      })
  )
  const pending = useSlideHandler().cutSlide()
  useSlidesStore().setSlides(JSON.parse(JSON.stringify(useSlidesStore().slides)))
  finish()
  await pending
  expect(useSlidesStore().slides).toHaveLength(2)
})

test('原生菜单传入HTMLElement仍删除当前选区，回调保持菜单类型契约', () => {
  const menu: ContextmenuItem = { handler: useDeleteElement().deleteElement }
  menu.handler!(document.body)
  expect(useSlidesStore().slides[0].elements).toHaveLength(0)
  expect(useSlidesStore().slides[1].elements[0].id).toBe('b')
})

test.each(['element', 'slide', 'quick'] as const)(
  '剪贴板等待期间撤销编辑资格，%s不再写入画布或恢复焦点',
  async (action) => {
    let finish!: () => void
    writeText.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    const pending =
      action === 'slide'
        ? useSlideHandler().cutSlide()
        : action === 'quick'
          ? useCopyAndPasteElement().quickCopyElement()
          : useCopyAndPasteElement().cutElement()
    useMainStore().setDisableHotkeysState(true)
    useMainStore().setEditorareaFocus(false)
    useMainStore().setThumbnailsFocus(false)
    finish()
    await pending
    expect(
      useSlidesStore().slides.map((slide) => slide.elements.map((element) => element.id))
    ).toEqual([['a'], ['b']])
    expect(callbacks.paste).not.toHaveBeenCalled()
    expect(useMainStore().editorAreaFocus).toBe(false)
    expect(useMainStore().thumbnailsFocus).toBe(false)
  }
)

test.each(['element', 'slide'] as const)(
  '剪贴板读取期间变为只读，%s粘贴不修改画布',
  async (action) => {
    let finish!: (text: string) => void
    readText.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve
        })
    )
    if (action === 'slide') useSlideHandler().pasteSlide()
    else useCopyAndPasteElement().pasteElement()
    useMainStore().setDisableHotkeysState(true)
    finish('data')
    await Promise.resolve()
    await Promise.resolve()
    expect(callbacks.paste).not.toHaveBeenCalled()
  }
)
