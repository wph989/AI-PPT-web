# AI_PPT 前端

独立Vue/Vite/Pinia/PPTist工程，遵循AGPL-3.0，固定上游提交及许可见THIRD_PARTY_NOTICES.md。源码、依赖、配置和CI均由本仓库独立维护；禁止导入父目录后端实现。公开协议通过本仓库vendor下版本化包安装，不依赖后端工作目录。

使用Node 24、pnpm 11.5.2。命令：`pnpm install --frozen-lockfile`、`pnpm dev`、`pnpm check`、`pnpm build`、`pnpm test`、`pnpm test:e2e`。本地API代理固定到127.0.0.1:18080；生产需同源反向代理。浏览器支持Chrome/Edge最近两个稳定大版本；移动端提供对话、预览、任务控制、管理列表及轻量文字修改。Firefox/Safari暂不列为正式支持。

当前工程正在实施，真实端到端业务、PPTist语义适配、导出及Office/WPS兼容尚未全部验收。上游演示远端API不作为产品提供方。

本轮审查修复与桌面/移动核验证据见[2026-10-08审查修复](docs/checks/2026-10-08-审查修复.md)。当前公开协议依赖为本仓库vendor产物0.3.0，任务执行记录不再包含DAG字段。
