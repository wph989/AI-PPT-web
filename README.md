# AI_PPT 前端

独立Vue/Vite/Pinia/PPTist工程，遵循AGPL-3.0，固定上游提交及许可见THIRD_PARTY_NOTICES.md。源码、依赖、配置和CI均由本仓库独立维护；禁止导入父目录后端实现。公开协议通过本仓库vendor下版本化包安装，不依赖后端工作目录。

使用Node 24、pnpm 11.5.2。命令：`pnpm install --frozen-lockfile`、`pnpm dev`、`pnpm check`、`pnpm build`、`pnpm test`、`pnpm test:e2e`。本地API代理固定到127.0.0.1:18080；生产需同源反向代理。浏览器支持Chrome/Edge最近两个稳定大版本；移动端提供对话、预览、任务控制、管理列表及轻量文字修改。Firefox/Safari暂不列为正式支持。

当前工程正在实施，真实端到端业务、PPTist语义适配、导出及Office/WPS兼容尚未全部验收。上游演示远端API不作为产品提供方。

本轮审查修复与桌面/移动核验证据见[2026-10-08审查修复](docs/checks/2026-10-08-审查修复.md)。当前公开协议依赖为本仓库vendor产物0.3.0，任务执行记录不再包含DAG字段。

新增任务运行设置页面：按runtime.read/manage显示只读或管理状态，支持人工等待期限及已生效的执行/扫描配置。保存响应未知时先核对当前设置，修订冲突保留草稿并展示当前值。完整任务、模型及Agent功能仍在实施中。

运行设置新增平台/队列任务并发、当前有效占用及修改原因。列表刷新保留草稿，未知保存必须显式核对；供应商请求额度仍待模型网关接入。

新增定时任务页面：按个人schedule.read/manage展示单次/Cron规则、时区边界、漏跑/重叠策略、目标和触发记录；搜索分页保留筛选条件。新增模型运行策略页面：按ai.read或platform.ai.read读取，仅platform.ai.manage可修改，丢响应先核对、冲突保留草稿。供应商模型管理和实际调用网关继续实施，配置页面不代替真实调用验收。

本地默认5173端口被Windows占用时，可设置PLAYWRIGHT_PORT为空闲端口运行pnpm run test:e2e；不需要终止无关进程。浏览器固定路径覆盖方式保持PLAYWRIGHT_CHROMIUM_EXECUTABLE，CI默认使用Playwright受控浏览器。

并发刷新会同步未编辑输入，已有草稿遇到新修订须先核对；定时页在会话内导航切换时保留未确认命令和原幂等键。回归与截图见[2026-10-09并发刷新与定时导航修复](docs/checks/2026-10-09-并发刷新与定时导航修复.md)。
