import { defineConfig, devices } from '@playwright/test'
// Windows可能临时把默认端口用于其他连接；仅替换测试服务端口，不终止无关进程。
const port = Number(process.env.PLAYWRIGHT_PORT ?? 5173)
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error('测试端口必须为1024—65535')
const baseURL = `http://127.0.0.1:${port}`
export default defineConfig({
  testDir: './tests',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    // 本地复用已安装的受控浏览器，CI仍默认安装Playwright固定浏览器版本。
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {},
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } },
    },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: `pnpm dev --port ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
})
