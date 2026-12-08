---
version: 3
slug: 'src-app-vue'
primary_target: 'src/App.vue'
related_targets: ['src/modules']
---

# 清爽浅色办公创作台与画布聚焦型工作室（2026-12-01 用户明确需求定稿）

模式：Operate。范围：正式前端全部业务入口及共享界面，桌面 Google Chrome 1440×1000 / 1920×1000 / 2560×1000 与关键 1440×800。

## Direction contract

THESIS：彻底取消后台拼装式固定侧栏、多行表单大盒子与 Word 双层大功能区，重构为「极简顶栏 → 首屏一句话直接开写 → 一体化画布聚焦工作室」，将任务队列、AI 模型管理、定时规则与权限人员下沉至右上角设置入口，平时零干扰。

OWN-WORLD：用户指定 **清爽浅色现代办公创作台**（纸白卡片 `#FFFFFF`、柔和浅灰页面底 `#F7F8FA`、细腻 `1px` 边框 `#E4E8F0`、深墨高对比文字 `#0F172A`、单一沉稳强调色 `#2563EB`）。幻灯片编辑舞台中心铺设柔和浅中性底衬 `#EFF2F7`，让原生 16:9 演示页面干净浮现。

STORY：打开「工作台」顶部即可直接输入主题或粘贴大纲、顺手挂载资料或选模板并一键直达画布工作室，下方仅陈列简洁的近期文稿；模板库与知识库保留在顶栏直观切换；编辑页保留同一54px项目顶栏，全局导航和退出沿保存保护；文稿操作位于顶栏下方，打开任意文稿进入三栏「画布聚焦工作室」——顶部单行高频工具栏、左侧页缩略图/大纲、中间大画布、右侧单一「AI 协作｜资料与引用｜对象属性」平级面板（取消双层嵌套页签与纯聊天中转页）。

FIRST VIEWPORT：54px 单行极简顶栏（页序品牌 + `工作台 ｜ 模板库 ｜ 知识库` + 右上角头像与管理设置菜单）；首页上半区为居中流畅创作输入台（不设模板推荐栏与灵感芯片墙），下半区为克制筛选条与 16:9 最近文稿网格。

FORM：遵循 `mode-operate` 与 Craft Floor 约束。业务界面使用基于 Reka UI 和 Tailwind CSS 的共享浅色控件及 Lucide 图标。保留 `@aippt/protocol`、RBAC 权限门禁、`412` 冲突对比、幂等核对、R05 生成只读、PPTist 原生编辑与 `.pptx` 导出规则。

FINISH：unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
