import { fileURLToPath, URL } from 'node:url'
import { readFileSync } from 'node:fs'
import { editorDependencies } from './editor-resolution.ts'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import Icons from 'unplugin-icons/vite'
import { FileSystemIconLoader } from 'unplugin-icons/loaders'
import IconsResolver from 'unplugin-icons/resolver'
import Components from 'unplugin-vue-components/vite'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const browserFixtures = mode === 'e2e'
  const appOrigin = new URL(
    loadEnv(mode, process.cwd(), 'VITE_').VITE_APP_ORIGIN ?? 'http://localhost:5173'
  )
  return {
    // 开发服务和浏览器夹具会并行预构建，分离缓存可避免 Windows 上互相替换 Vue 运行时。
    cacheDir: browserFixtures ? 'node_modules/.vite-e2e' : 'node_modules/.vite',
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
    base: '',
    plugins: [
      {
        name: 'canonical-development-origin',
        apply: 'serve',
        configureServer(server) {
          server.middlewares.use((request, response, next) => {
            // 夹具应接管接口请求。拦截未匹配和关页时迟到的请求，避免触及本机联调数据。
            if (browserFixtures && request.url?.startsWith('/api/')) {
              response.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
              response.end(JSON.stringify({ code: 'FIXTURE_MISSING', message: '未匹配浏览器夹具' }))
              return
            }
            // localhost与127.0.0.1的Cookie和Origin不同，页面需在创建登录上下文前统一来源。
            // API及写请求不能重定向或改写Origin，否则会掩盖CSRF拒绝或破坏OIDC回调。
            if (
              !['GET', 'HEAD'].includes(request.method ?? '') ||
              !request.headers.accept?.includes('text/html') ||
              request.url?.startsWith('/api/') ||
              request.headers.host === appOrigin.host
            ) {
              next()
              return
            }
            response.writeHead(307, {
              Location: appOrigin.origin + (request.url ?? '/'),
              'Cache-Control': 'no-store',
            })
            response.end()
          })
        },
      },
      vue(),
      tailwindcss(),
      Components({
        dirs: [],
        resolvers: [
          IconsResolver({
            prefix: 'i',
            customCollections: ['custom'],
          }),
        ],
      }),
      Icons({
        compiler: 'vue3',
        autoInstall: false,
        customCollections: {
          custom: FileSystemIconLoader('src/assets/icons'),
        },
        scale: 1,
        defaultClass: 'i-icon',
      }),
    ],
    server: {
      host: '127.0.0.1',
      warmup: {
        clientFiles: [
          './src/App.vue',
          './src/studio/shell/StudioShell.vue',
          './src/studio/home/StudioHomeView.vue',
          './src/studio/settings/SettingsModal.vue',
          './src/studio/knowledge/KnowledgeStudioView.vue',
          './src/PptistWorkbench.vue',
        ],
      },
      // 截图、测试产物及损坏目录占位符不参与模块更新，防止 Windows EBUSY / 坏目录 scandir 报错。
      watch: {
        ignored: [
          '**/.impeccable/**',
          '**/test-results/**',
          '**/test-results-*/**',
          '**/.broken-test-results-tmp/**',
        ],
      },
      port: Number(appOrigin.port || (appOrigin.protocol === 'https:' ? 443 : 80)),
      // 自动换端口会与已注册的来源和精确登录回调不一致，必须明确配置后再启动。
      strictPort: true,
      proxy: browserFixtures
        ? undefined
        : {
            '/api': {
              target: 'http://127.0.0.1:18080',
              changeOrigin: false,
            },
          },
    },
    css: {
      preprocessorOptions: {
        scss: {
          additionalData: `
          @use '@/assets/styles/variable.scss' as *;
          @use '@/assets/styles/mixin.scss' as *;
        `,
        },
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vue-runtime',
                test: /node_modules[\\/](?:\.pnpm[\\/])?(?:vue|@vue)[\\/]/,
                priority: 10,
              },
            ],
          },
        },
      },
    },
    resolve: {
      dedupe: editorDependencies,
      alias: [
        { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
        // vuedraggable只有UMD构建，其require('vue')会选中带模板编译器的完整版；
        // 项目不在运行时编译模板，统一指向运行时构建，避免编辑器多带一份编译器。
        { find: /^vue$/, replacement: 'vue/dist/vue.runtime.esm-bundler.js' },
      ],
    },
  }
})
