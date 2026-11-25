import { readFileSync } from 'node:fs'

// 富文本的状态和节点包含类身份，构建与测试都必须选择项目声明的同一版本。
export const editorDependencies = Object.keys(
  JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).dependencies
).filter((name) => name.startsWith('prosemirror-'))
