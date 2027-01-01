# 第三方许可

当前`@aippt/protocol` 0.6.0采用MIT许可，固定产物为`vendor/aippt-protocol-0.6.0.tgz`。包内包含公开契约、请求预算、运行协议与确定性文稿/导出规范化规则，不含后端模块或内部Skill；运行依赖为Ajv 8.20.0和ajv-formats 3.0.1（MIT）。冻结PPTX使用PptxGenJS 4.0.1，浏览器PPTX解析使用pptxtojson 3.0.2，均为MIT许可。

## 业务界面

| 依赖与版本                     | 许可       | 用途                                      |
| ------------------------------ | ---------- | ----------------------------------------- |
| Reka UI 2.12.0                 | MIT        | 对话框、抽屉、选项、页签和折叠区的交互    |
| `@lucide/vue` 1.84.0           | ISC        | 业务图标，包内许可另保留上游 Feather 署名 |
| class-variance-authority 0.7.1 | Apache-2.0 | 共享控件的样式变体                        |
| clsx 2.1.1                     | MIT        | 组合条件样式类                            |
| tailwind-merge 3.7.1           | MIT        | 合并共享组件与调用方的 Tailwind 样式类    |
| Tailwind CSS 4.3.5             | MIT        | 构建业务样式和设计令牌                    |
| `@tailwindcss/vite` 4.3.5      | MIT        | 在 Vite 构建阶段生成 Tailwind 样式        |
| tw-animate-css 1.4.0           | MIT        | 构建弹层与过渡动画样式                    |

这些许可与本前端的 AGPL-3.0-only 发行方式兼容，分发时保留各包的许可原文、署名及适用的 NOTICE。浏览器端变更用于渲染和控件交互，构建依赖用于生成样式，API 权限、凭证与网络代理边界沿用现有配置。

## 编辑器与工具链

[@ag-ui/client 和 @ag-ui/core](https://github.com/ag-ui-protocol/ag-ui) 固定为 1.0.7，采用 MIT 许可。对话区按需加载官方客户端与事件类型，接收和合并回复正文、消息快照及工具活动，向原任务提交选择或自填回答。所有订阅和提交沿用站内同源会话、CSRF 校验和请求预算。

PPTist源自固定提交 `82ecf10040ca8da67832f173b58d3baf5da59887`，上游 <https://github.com/pipipi-pikachu/PPTist>，采用AGPL-3.0，完整许可见LICENSE。本仓库整体前端按相同许可发行。禁止将PPTist实现复制进闭源后端。上游归档SHA256：`b0db98f082b1845b0c76ee4f57626209a2cd5c40899318ba6bab6065428eb8c9`。

Vite 8.3.8、Vitest 5.1.2、Vue Test Utils 2.6.0、Prettier 3.10.1：MIT；Playwright Test 1.65.1：Apache-2.0；jsdom 31.0.1：MIT。用途分别为构建、单元/组件测试、格式检查、浏览器验收及PPTist导入转换器的DOM环境测试。

ESLint 10.15.0、@eslint/js 10.0.1、eslint-config-prettier 10.1.8、globals 17.14.0、@tsconfig/node24 24.0.6及@vue/eslint-config-typescript 14.9.0采用MIT许可，用于独立前端的扁平Lint规则、格式规则协调和Node 24类型配置。TypeScript固定6.0.3（Apache-2.0），满足当前TypeScript-ESLint的`<6.1.0`要求；vuedraggable固定Vue 3适用的4.1.0（MIT）。这些开发工具不参与生产授权或网络请求。

版本和传递依赖由本仓库pnpm-lock.yaml固定；PPTist源码基线保持上述提交，依赖组合按项目配置更新。新版本的完整构建、Chrome回归及传递许可材料在实际安装后核对。

剪贴板使用桌面Chrome的标准Clipboard API；Clipboard.js及其专属good-listener、delegate、select和tiny-emitter依赖已移除。

CryptoJS已经停止维护。编辑器复制／粘贴改用带明确格式标识的JSON，删除固定口令加密、旧密文读取和加密PPTIST文件导入；crypto-js及其专属类型依赖已移除。
