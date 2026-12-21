import { defineConfig } from 'vitest/config'
import { fileURLToPath, URL } from 'node:url'
import { readFileSync } from 'node:fs'
import { editorDependencies } from './editor-resolution.ts'
import vue from '@vitejs/plugin-vue'
import Icons from 'unplugin-icons/vite'
// 共享按钮引用既有图标组件，单元环境也需解析虚拟图标模块，避免与生产构建脱节。
export default defineConfig({
  define: {
    __AIPPT_PROTOCOL_VERSION__: JSON.stringify(
      JSON.parse(
        readFileSync(
          new URL('./node_modules/@aippt/protocol/package.json', import.meta.url),
          'utf8'
        )
      ).version
    ),
  },
  // 原生形状库沿用生产别名，单元测试直接读取同一套定义，避免复制形状与公式夹具。
  resolve: {
    dedupe: editorDependencies,
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [vue(), Icons({ compiler: 'vue3', autoInstall: false })],
  test: {
    include: [
      'src/modules/**/*.test.ts',
      'src/studio/**/*.test.ts',
      'src/components/**/*.test.ts',
      'src/lib/**/*.test.ts',
    ],
    testTimeout: 15000,
  },
})
