# AI_PPT 前端

独立 Vue／Vite／Pinia／PPTist 前端，按 AGPL-3.0-only 发行。固定上游版本及第三方许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。本仓库独立维护源码、依赖、配置和 CI；公开协议从本仓库 vendor 产物安装。

创作工作台承载文稿、知识库、模板和任务，管理中心承载模型、身份与平台设置。在线编辑、放映和 PPTX 生成复用固定 PPTist；AI、模板和图片检索通过业务模块接入，使用授权资源、固定版本及原请求核对。上游演示服务、Mock 模板、移动端页面和闲置字体不进入产品；两个实际字体回归夹具继续保留。

## 通用对话

从主导航「通用对话」或 `#/chat` 进入。登录后选择自动或指定模型，支持工具调用的语言模型需绑定到对话功能。可读图标记来自服务端的 `image_input` 能力。模型菜单和工具组由 `GET /agent/capabilities` 提供，`toolIds: []` 表示纯文字对话。工具可逐项关闭，记忆读取范围在记忆面板单独设置。

- Enter 发送，Shift + Enter 换行，Esc 停止。支持拖放文件和粘贴图片，图片在浏览器重绘为 PNG。文档与 CSV 回执可预览和下载。
- 创建项目后可以让多个会话使用同一组项目记忆。打开记忆面板可以编辑、停用或删除记忆。模型提出的记忆建议需用户确认保存。
- 新对话默认启用通用工具。制作幻灯片时点「制作 PPT」或从「选择工具」的「专项任务」中开启演示文稿，再发送要求。仅提及 PPT 不会开启工具。联网搜索单独授权，每条提问结束后关闭。
- 编辑器与通用入口共用 `AgentConversation`。编辑器默认增加演示文稿工具和 `ppt-master`。原会话转入编辑器时保留历史与草稿，以画布写入回执确认制作完成。
- 正文和工具状态由 AG-UI 的 `HttpAgent` 归并。重连只订阅原任务，终态从消息列表核对。停止后可继续回答，排队、续写和跨标签页同步都保留各自的草稿。
- `pnpm exec playwright test tests/chat-studio.spec.ts` 检查通用对话，`pnpm test:e2e` 同时覆盖编辑器与提交重试。测试使用协议夹具。

## 开发与检查

产品与界面规则见 [PRODUCT.md](PRODUCT.md) 和 [AGENTS.md](AGENTS.md)，现行样式令牌见 [app.css](src/styles/app.css)，共享控件见 [UI 基础组件](src/modules/ui/README.md)。应用仅适配桌面 Google Chrome，检查 1440／1920／2560×1000 和关键 1440×800 视图。

使用 Node 24、pnpm 11.5.2。依赖由开发者手动执行 `pnpm install --frozen-lockfile`；开发与检查命令为 `pnpm dev`、`pnpm check`、`pnpm build` 和 `pnpm test:e2e`。需要复用现有依赖且禁止 pnpm 11 自动安装时，先在 PowerShell 设置 `$env:pnpm_config_verify_deps_before_run='false'`。

当前依赖组合使用Vue 3.5.46、Pinia 4.1.0、Vite 8.3.8、Vitest 5.1.2和ESLint 10.15.0，TypeScript固定6.0.3以满足Lint工具约束。PPTX导入／导出固定pptxtojson 3.0.2／PptxGenJS 4.0.1；编辑器剪贴板使用带格式标识的JSON，加密PPTIST文件读取已退出。具体版本和许可见锁文件及第三方说明。

默认开发入口为 `http://localhost:5173/`，API 代理到 `127.0.0.1:18080`。`VITE_APP_ORIGIN` 必须与 API 的 `APP_ORIGIN` 及身份服务精确回调一致，配置示例见 [.env.example](.env.example)。开发服务归一化 HTML 导航来源，端口占用时不自动切换；API、写请求与 CSRF 校验保持原来源。生产使用同源反向代理和 Cookie／CSRF。

公开协议固定为 `vendor/aippt-protocol-0.6.0.tgz`，包括请求预算、运行环境握手、累计执行时长和文稿／导出规范化规则。前端与配套后端同步升级或回滚。

端到端测试使用已安装的 Google Chrome，自定义路径通过 `PLAYWRIGHT_CHROME_EXECUTABLE` 指定。契约回归启动独立服务，默认使用 45173 端口，可通过 `PLAYWRIGHT_PORT` 修改。未被测试夹具接管的 API 请求返回 404。Playwright 的默认输出位于 `test-results/playwright/`，桌面截图和真实业务联验证据可保存在 `test-results/` 下的其他目录。
