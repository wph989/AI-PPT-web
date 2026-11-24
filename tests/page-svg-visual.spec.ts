import { protocolResponse } from './protocol-fixture'
import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { GeneratedPageDraft } from '@aippt/protocol/types'

test('真实固定中文字体反向SVG与PPTist保留完整逻辑文字、换行和几何', async ({ page }, info) => {
  const draft: GeneratedPageDraft = JSON.parse(
    await readFile(new URL('./fixtures/page-edit-native.json', import.meta.url), 'utf8')
  )
  const font = await readFile(new URL('../src/assets/fonts/WenDingPLSongTi.woff2', import.meta.url))
  const resource = draft.environment.resourceManifest[0]
  await page.route('**/api/v1/**', (route) => {
    if (route.request().url().includes(`/assets/${resource.assetId}/download`))
      return route.fulfill(
        protocolResponse({
          json: {
            assetId: resource.assetId,
            filename: 'verification.woff2',
            sha256: resource.sha256,
            url: new URL('/svg-proof-font', page.url()).href,
            expiresAt: new Date(Date.now() + 60000).toISOString(),
          },
        })
      )
    return route.fulfill(
      protocolResponse({
        status: 401,
        json: { code: 'UNAUTHORIZED', message: '仅验证固定字体与公共页面产物' },
      })
    )
  })
  await page.route('**/svg-proof-font', (route) =>
    route.fulfill(protocolResponse({ body: font, contentType: 'font/woff2' }))
  )
  await page.goto('/')
  await page.evaluate(async (draft) => {
    const path = '/tests/page-svg-visual-harness.ts'
    const { mountPageSvgProof } = await import(path)
    await mountPageSvgProof(draft)
    await document.fonts.ready
  }, draft)
  await expect(page.getByRole('img', { name: '真实字体原生预览' })).toBeVisible()
  const lines = await page.evaluate(() => {
    const svg = [...document.querySelectorAll('#svg-proof-source text')].map(
      (node) => node.textContent
    )
    const native = document.querySelector('#svg-proof-native .ProseMirror-static')!
    const text = [...native.querySelectorAll('span')].map((node) => node.textContent).join('')
    const walker = document.createTreeWalker(native, NodeFilter.SHOW_TEXT),
      rows = new Map<number, string>()
    while (walker.nextNode()) {
      const node = walker.currentNode
      for (let i = 0; i < (node.textContent ?? '').length; i++) {
        const range = document.createRange()
        range.setStart(node, i)
        range.setEnd(node, i + 1)
        const top = Math.round(range.getBoundingClientRect().top)
        rows.set(top, (rows.get(top) ?? '') + node.textContent![i])
      }
    }
    return { svg, native: [...rows.values()], text }
  })
  expect(lines.text).toBe(lines.svg.join(''))
  expect(lines.native).toEqual(lines.svg)
  await page.locator('#svg-proof-source').screenshot({ path: info.outputPath('source-svg.png') })
  await page.locator('#svg-proof-native').screenshot({ path: info.outputPath('pptist-native.png') })
})
