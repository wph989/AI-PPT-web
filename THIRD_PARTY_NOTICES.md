# 第三方许可

当前`@aippt/protocol` 0.5.1采用MIT许可，固定产物为`vendor/aippt-protocol-0.5.1.tgz`。包内包含公开契约、请求预算、运行协议与确定性文稿/导出规范化规则，不含后端模块或内部Skill；运行依赖仍为Ajv 8.20.0和ajv-formats 3.0.1（MIT）。冻结PPTX继续使用既有PptxGenJS 3.12.0（MIT），本轮未增加第三方依赖。

Element Plus 2.14.8：MIT，来自 <https://github.com/element-plus/element-plus>，用于统一导航、表格、页签、抽屉、表单和弹层。版本与传递依赖由 pnpm-lock.yaml 固定，许可原文随包内 LICENSE 分发；MIT 与本前端 AGPL-3.0-only 发行方式兼容。该组件库在浏览器内运行，不增加模型服务、凭证或网络代理权限。

PPTist源自固定提交 `82ecf10040ca8da67832f173b58d3baf5da59887`，上游 <https://github.com/pipipi-pikachu/PPTist>，采用AGPL-3.0，完整许可见LICENSE。本仓库整体前端按相同许可发行。禁止将PPTist实现复制进闭源后端。上游归档SHA256：`b0db98f082b1845b0c76ee4f57626209a2cd5c40899318ba6bab6065428eb8c9`。

Vitest 2.1.9、Vue Test Utils 2.4.6、Prettier 3.9.9：MIT；Playwright Test 1.58.2：Apache-2.0；jsdom 26.1.0：MIT。用途分别为单元/组件测试、格式检查、浏览器验收及PPTist导入转换器的DOM环境测试。既有上游依赖沿官方锁文件固定；完整传递许可与字体清单仍待验收。

剪贴板使用桌面Chrome的标准Clipboard API；Clipboard.js及其专属good-listener、delegate、select和tiny-emitter依赖已移除。
