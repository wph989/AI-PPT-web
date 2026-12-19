import { defineConfig, devices } from '@playwright/test'
// 契约测试使用独立开发服务，避免与正式联调争用默认端口。
const port = Number(process.env.PLAYWRIGHT_PORT ?? 45173)
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error('测试端口必须为1024—65535')
const baseURL = `http://127.0.0.1:${port}`
export default defineConfig({
  testDir: './tests',
  // Playwright 启动时会清空输出目录，单次回归不能删除同级的联验文件和截图。
  outputDir: './test-results/playwright',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    channel: 'chrome',
    // 自定义位置也须指向Google Chrome，验收沿唯一浏览器范围执行。
    launchOptions: process.env.PLAYWRIGHT_CHROME_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE }
      : {},
  },
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        locale: 'zh-CN',
        viewport: { width: 1440, height: 1000 },
      },
    },
  ],
  webServer: {
    command: `pnpm dev --mode e2e --port ${port} --bypass-lock`,
    env: { VITE_APP_ORIGIN: baseURL },
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
})
