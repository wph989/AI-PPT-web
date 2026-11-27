// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { documentFromPptistImport, type PptistDocument } from '../editor/pptist-adapter'
import { PPTIST_IMPORT_PARSER, PPTIST_IMPORT_WARNINGS } from '../editor/pptist-import-contract'
import { fileSha256 } from '../shared/asset-upload'
import { deckImportMime, type DeckImportState } from './deck-import'
import { validateDeckImportState } from './deck-import-recovery'

function fixture(): PptistDocument {
  return {
    width: 1280,
    height: 720,
    theme: {
      themeColors: ['#4472C4', '#ED7D31', '#A5A5A5', '#FFC000', '#5B9BD5', '#70AD47'],
      fontColor: '#333333',
      fontName: 'Microsoft YaHei',
      backgroundColor: '#FFFFFF',
      shadow: { h: 3, v: 3, blur: 2, color: '#808080' },
      outline: { width: 2, color: '#525252', style: 'solid' },
    },
    slides: [
      {
        id: 'slide-one',
        elements: [],
        background: { type: 'solid', color: '#F7F9FD' },
        remark: '<p>恢复记录备注</p>',
      },
    ],
  }
}

async function state(): Promise<DeckImportState> {
  const ownerId = crypto.randomUUID()
  const blob = new Blob(['office-pptx'])
  Object.defineProperty(blob, 'arrayBuffer', {
    value: () => Promise.resolve(new TextEncoder().encode('office-pptx').buffer),
  })
  return {
    ownerId,
    blob,
    title: '恢复记录',
    input: {
      purpose: 'deck_import',
      filename: '恢复记录.pptx',
      mimeType: deckImportMime,
      sizeBytes: blob.size,
      sha256: await fileSha256(blob),
      visibility: 'private',
    },
    normalizedModel: documentFromPptistImport(fixture(), crypto.randomUUID()),
    normalization: {
      parserId: PPTIST_IMPORT_PARSER.id,
      parserVersion: PPTIST_IMPORT_PARSER.version,
      warnings: [...PPTIST_IMPORT_WARNINGS],
    },
    createKey: 'create-key',
    completeKey: 'complete-key',
    importKey: 'import-key',
  }
}

describe('云端导入恢复记录', () => {
  it('只接受与固定PPTist解析器及权威文稿模型绑定的记录', async () => {
    const valid = await state()
    await expect(validateDeckImportState(valid, valid.ownerId)).resolves.toBeUndefined()
  })

  it('缺少冻结模型或解析器版本不匹配时明确拒绝恢复', async () => {
    const missing = await state()
    ;(missing as { normalizedModel?: unknown }).normalizedModel = undefined
    await expect(validateDeckImportState(missing, missing.ownerId)).rejects.toThrow(
      '规范化文稿信息无效'
    )

    const mismatched = await state()
    mismatched.normalization.parserVersion = 'other-parser'
    await expect(validateDeckImportState(mismatched, mismatched.ownerId)).rejects.toThrow(
      '规范化文稿信息无效'
    )
  })

  it('模型未通过权威校验时不能静默提交旧恢复记录', async () => {
    const invalid = await state()
    invalid.normalizedModel.pages = []
    invalid.normalizedModel.slideOrder = []
    await expect(validateDeckImportState(invalid, invalid.ownerId)).rejects.toThrow(
      '规范化文稿信息无效'
    )
  })
})
