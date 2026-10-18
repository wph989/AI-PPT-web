# 第三方许可

PPTist源自固定提交 `82ecf10040ca8da67832f173b58d3baf5da59887`，上游 <https://github.com/pipipi-pikachu/PPTist>，采用AGPL-3.0，完整许可见LICENSE。本仓库整体前端按相同许可发行。禁止将PPTist实现复制进闭源后端。上游归档SHA256：`b0db98f082b1845b0c76ee4f57626209a2cd5c40899318ba6bab6065428eb8c9`。

Vitest 2.1.9、Vue Test Utils 2.4.6、Prettier 3.9.9：MIT；Playwright Test 1.58.2：Apache-2.0。用途分别为单元/组件测试、格式检查和浏览器验收。既有上游依赖沿官方锁文件固定；完整传递许可与字体清单仍待验收。

`@aippt/protocol` 0.3.8：MIT，本地固定产物`vendor/aippt-protocol-0.3.8.tgz`。仅含公开契约与确定性文稿规则，不包含后端实现或内部Skill；运行依赖Ajv 8.20.0、ajv-formats 3.0.1（MIT），用于输入/响应验证。本版本保留完整加载模型到受限操作的差异转换与证据待复核规则，并包含手动选图的原子插入契约；保持候选独立采用、可选视觉检查和单处理器任务协议，无DAG依赖字段。不增加网络访问、凭证权限或第三方依赖。

0.3.7增加受限提案整组页面预览与确认摘要契约；沿用相同MIT许可与运行依赖，不携带内部Skill或服务端用例。

0.3.8增加固定模板原件/中文容量样本、PNG上传绑定及完整人工核验回执契约；沿用相同MIT许可与运行依赖，不包含字体排版或后端实现。预览和截图继续调用固定PPTist及既有html-to-image。
