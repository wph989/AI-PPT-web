import { describe, expect, it } from 'vitest'
import ts from 'typescript'

const sources = import.meta.glob<string>(
  ['../**/messages.ts', '../**/quality-messages.ts', './index.ts', '../settings/locales/*.ts'],
  { eager: true, query: '?raw', import: 'default' }
)

// 在对象求值前检查重复键，避免后一个词条静默覆盖前一个；不同语言可拥有相同键。
function entries(node: ts.ObjectLiteralExpression, file: string) {
  const result: Record<string, string> = {}
  for (const property of node.properties) {
    if (!ts.isPropertyAssignment(property)) throw new Error(`${file}: 词条必须为静态属性`)
    const name = property.name
    if (!ts.isStringLiteral(name) && !ts.isIdentifier(name)) throw new Error(`${file}: 无效词条键`)
    expect(Object.hasOwn(result, name.text), `${file}: 重复词条 ${name.text}`).toBe(false)
    const value = property.initializer
    if (!ts.isStringLiteral(value)) throw new Error(`${file}: ${name.text} 必须为静态字符串`)
    expect(value.text.trim(), `${file}: 空词条 ${name.text}`).not.toBe('')
    result[name.text] = value.text
  }
  return result
}

function catalogs(file: string, source: string) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  const result: Record<string, Record<string, string>> = {}
  function visit(node: ts.Node) {
    if (
      ts.isPropertyAssignment(node) &&
      ts.isStringLiteral(node.name) &&
      ['zh-CN', 'en-US'].includes(node.name.text) &&
      ts.isObjectLiteralExpression(node.initializer)
    )
      result[node.name.text] = entries(node.initializer, file)
    ts.forEachChild(node, visit)
  }
  visit(ast)
  return result
}

const placeholders = (value: string) =>
  [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()

describe('业务词典完整性', () => {
  for (const [file, source] of Object.entries(sources).filter(
    ([path]) => !path.includes('/locales/')
  )) {
    it(`${file} 中英键、插值一一对应且英文不残留业务中文`, () => {
      let pair = catalogs(file, source)
      if (file === '../settings/messages.ts') {
        pair = {}
        for (const locale of ['zh-CN', 'en-US']) {
          const path = `../settings/locales/${locale}.ts`
          const ast = ts.createSourceFile(path, sources[path], ts.ScriptTarget.Latest, true)
          const declaration = ast.statements.find(ts.isExportAssignment)
          if (!declaration || !ts.isObjectLiteralExpression(declaration.expression))
            throw new Error(path)
          pair[locale] = entries(declaration.expression, path)
        }
      }
      expect(Object.keys(pair).sort()).toEqual(['en-US', 'zh-CN'])
      const chinese = pair['zh-CN'],
        english = pair['en-US']
      expect(Object.keys(english).sort()).toEqual(Object.keys(chinese).sort())
      for (const [key, value] of Object.entries(chinese)) {
        expect(placeholders(english[key]), `${file}: ${key}`).toEqual(placeholders(value))
        if (!['language.chinese', 'login.brand', 'brand.name'].includes(key))
          expect(english[key], `${file}: ${key}`).not.toMatch(/\p{Script=Han}/u)
      }
    })
  }
})
