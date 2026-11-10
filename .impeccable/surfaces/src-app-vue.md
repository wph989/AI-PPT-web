---
version: 1
slug: "src-app-vue"
primary_target: "src/App.vue"
related_targets: ["src/modules"]
---

# 完整前端重构

模式：Operate。范围：正式前端全部业务入口及共享界面，桌面 1440、1920、2560。

## Direction contract

THESIS：任务优先的创作工作区。以明确分区、固定操作位置和渐进展示替代装饰预览、重复标题和连续堆叠的表单。

OWN-WORLD：保留页序品牌、蓝白配色、216px 侧栏、70px 页眉与流动留白。统一可读字号、控件高度、分隔线、圆角和状态语言；蓝色用于主要动作与当前选择。

STORY：用户从主题或已有文稿直接进入固定 PPTist 工作区，在右侧 AI 助手梳理内容，保存后导出；对话与资料可显式展开。模板、资料和管理按任务就近出现。

FIRST VIEWPORT：首页为短标题、通栏创作输入及最近文稿。侧栏分组；打开文稿以画布为主，AI 对话与固定输入在右侧，完整对话与资料按需展开。列表先显示操作与筛选；管理以清晰导航切换分区。

FORM：用户明确要求直接完成完整重构，采用专注创作台，保留既有视觉身份；seed:b3e498537534cca2。标志性交互：会话输入固定可达，资料按分区定位，编辑在原生 PPTist 中连续完成。

FINISH：unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
