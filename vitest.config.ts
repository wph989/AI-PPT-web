import { defineConfig } from 'vitest/config'
import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import Icons from 'unplugin-icons/vite'
// 共享按钮引用既有图标组件，单元环境也需解析虚拟图标模块，避免与生产构建脱节。
export default defineConfig({
  // 原生形状库沿用生产别名，单元测试直接读取同一套定义，避免复制形状与公式夹具。
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [vue(), Icons({ compiler: 'vue3', autoInstall: false })],
  test: { include: ['src/modules/**/*.test.ts'] },
})
