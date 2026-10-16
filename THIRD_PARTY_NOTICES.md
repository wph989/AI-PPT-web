# 第三方许可

PPTist源自固定提交 `82ecf10040ca8da67832f173b58d3baf5da59887`，上游 <https://github.com/pipipi-pikachu/PPTist>，采用AGPL-3.0，完整许可见LICENSE。本仓库整体前端按相同许可发行。禁止将PPTist实现复制进闭源后端。上游归档SHA256：`b0db98f082b1845b0c76ee4f57626209a2cd5c40899318ba6bab6065428eb8c9`。

Vitest 2.1.9、Vue Test Utils 2.4.6、Prettier 3.9.9：MIT；Playwright Test 1.58.2：Apache-2.0。用途分别为单元/组件测试、格式检查和浏览器验收。既有上游依赖沿官方锁文件固定；完整传递许可与字体清单仍待验收。

`@aippt/protocol` 0.3.3：MIT，本地固定产物`vendor/aippt-protocol-0.3.3.tgz`。仅含公开契约与确定性文稿规则，不包含后端实现或内部Skill；运行依赖Ajv 8.20.0、ajv-formats 3.0.1（MIT），用于输入/响应验证。本版本包含候选独立采用、可选视觉检查及文稿预计清理时间契约，保持单处理器任务协议，无DAG依赖字段；不增加网络访问或凭证权限。
