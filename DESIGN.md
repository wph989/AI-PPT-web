---
name: 页序 PAGECRAFT
description: 桌面级知识溯源与原生矢量 AI 演示文稿 SaaS 设计系统（说服型开放前台 + 高密度创作工作室双模态架构）
---

# Design System: 页序 PAGECRAFT

## Overview

**Creative North Star: "Porcelain Daylight SaaS Front-Door & High-Density Authoring Studio"**

页序（Pagecraft）采用「说服型开放前台 + 高密度创作工作室」双模态 SaaS 架构。未登录态彻底摒弃把用户拒之门外的登录墙与传统双栏后台表单框，转而以呼吸感 `oklab` 昼光漫射背景、三入口创作中枢（AI 主题与大纲 / 文档与本地 PPTX 解析 / 精选 16:9 母版起步）、1200px 全宽自动实景演播室、多页叠卡扇形展开画廊以及四套企业汇报视觉体系的实时矢量切换舞台，让访客在 3 秒内看懂产品、免登录即刻进入本地 16:9 PPTX 画布试用。

已登录态收拢营销留白，切换为冷静高效的桌面生产力工作台与三栏协同演播室（左栏多轮对话与单页提案对比、中栏固定 PPTist 原生矢量 16:9 画布、右栏创作简报大纲与段落级资料溯源核验）。全站明确拒绝高饱和紫粉霓虹渐变、双轴网格背景壁纸、渐变标题字与层层套娃的圆角白盒。

**Key Characteristics:**

- 说服与操作分治：未登录前台以实景交互与动态版式说服转化；已登录空间以高信噪比工作区专注生产。
- 单点电光钴蓝行动色：以冷瓷灰白昼光阶梯衬托唯一的电光钴蓝强调色，所有文本与语义徽标均达到 WCAG 2.2 AA 对比度。
- 物理弹簧与实景编排：多模式滑块、叠卡扇形展开与演播室自动巡演均采用物理弹簧曲线与渐进增强视图过渡，悬停即停、全面兼容减少动效偏好。
- 实体灰阶语义区分：禁用按钮采用不透明实体灰底与清晰深灰字，严格区分权限不足、业务锁定与未实现状态。
- 作品即主角：无论在前台画廊还是工作台列表，始终以带立体纸张层次的 16:9 幻灯片画面作为绝对视觉中心。

## Colors

全站调色板以建筑级冷瓷中性灰阶为基底，搭配单一高可信电光钴蓝行动色，所有渐变与混色均在 `in oklab` 均匀感知空间插值。

### Primary

- **电光钴蓝** (`primary`): 核心行动按钮、顶部导航锚点激活下划线、分段滑块焦点以及 16:9 画布矢量选框控制柄。
- **深钴悬停蓝** (`primary-hover` / `primary-active`): 主按钮悬停与按压反馈色。
- **冰钴柔光衬底** (`primary-tint` / `primary-tint-border`): 创作模式胶囊滑块、知识溯源选中卡片（`S01 → P03`）与品牌语义徽标衬底。

### Neutral

- **纯瓷白纸面** (`surface-primary`): 悬浮创作舱、演播室主窗口、模态弹窗与默认幻灯片画布纸面。
- **冷瓷工作区底** (`surface-canvas`): 应用全局背景与公开示例画廊分带衬底，自然托出纯白卡片与幻灯片边界。
- **演播室灯箱灰** (`editor-stage` / `surface-secondary`): 16:9 幻灯片四周的中性装裱画框与工具坞底色。
- **曜石主墨黑** (`text-primary`): 一级大标题、核心经营指标与主导航激活文字。
- **石墨正文灰** (`text-secondary` / `text-muted`): 阅读正文、引用摘录、表格内容与快捷键提示。
- **发丝结构线** (`hairline` / `omnibox-border` / `studio-border`): `1px` 分区边界与悬浮窗口精细外框。

### Named Rules

**The One Cobalt Voice Rule.** 电光钴蓝仅用于可交互主决策、激活锚点与数据高亮，严禁大面积铺满常规背景或与紫粉霓虹混用。
**The Opaque Disabled Rule.** 禁用控件必须切换为实体灰底与高可读灰字，严禁对彩色主按钮施加整体半透明褪色。

## Typography

**Display Font:** Pagecraft Sans (with PingFang SC, Hiragino Sans GB, Microsoft YaHei UI, Segoe UI, sans-serif)
**Body Font:** Pagecraft Sans (with PingFang SC, Hiragino Sans GB, Microsoft YaHei UI, Segoe UI, sans-serif)
**Label/Mono Font:** JetBrains Mono, ui-monospace, SFMono-Regular, Consolas, monospace

**Character:** 现代几何无衬线与中文黑体紧凑搭配，大标题通过高字重与负字距建立干练的互联网旗舰气场，指标与修订号全程锁定等宽数字。

### Hierarchy

- **Display** (800, 48px–50px, 1.14): 未登录产品前台核心主标题，紧凑负字距（`-0.036em`）。
- **Headline** (700, 24px–30px, 1.24): 前台画廊、多风格版式舞台与产品工作流分屏标题。
- **Title** (700, 20px–24px, 1.28): 已登录工作区标题、对话演播室顶栏与模态框主标题。
- **Body** (400, 15px, 1.6): 创作主题输入域、表格单元格与 AI 对话正文（单行阅读宽度控制在 64–74ch）。
- **Label** (600, 13px–14px, 1.4): 顶部导航、按钮、分段页签与表格列头。

### Named Rules

**The Self-Standing Heading Rule.** 各级标题上方严禁堆砌全大写小号眉标（No Kickers / Eyebrows），纯靠字阶对比与留白立住层级。
**The Tabular Metric Rule.** 凡涉及页数、修订版本号、百分比、延迟毫秒与财务金额，一律开启 `tabular-nums`。

## Layout

本项目仅适配桌面 Google Chrome，不实现手机与跨端布局。核心验收矩阵覆盖 `1440×1000`（标准桌面）、`1920×1000`（高清宽屏）、`2560×1000`（超宽屏）与 `1440×800`（短窗笔记本），全视口严格保证零水平滚动溢出。

- **开放前台三带式节奏**：首屏昼光舞台居中限宽 `1220px`（内含 `850px` 三模式创作中枢与全宽三栏动态演播室）；第二屏冷瓷灰画廊展示 3 列 16:9 叠卡公开示例；第三屏纯白架构带承载左窄右宽（`310px + 1fr`）的四风格 16:9 实时版式舞台、脉冲连线三步闭环与双栏横线能力规格表。
- **已登录工作区框架**：统一采用最大宽度 `1680px` 与流体边距 `clamp(24px, 3vw, 48px)`；在 `1440×800` 短窗口自动收紧纵向间距，确保首屏同时看见创作入口与最近文稿卡片。

## Elevation & Depth

系统采用「常驻底面零阴影 + 悬浮交互舱与幻灯片纸张立体托举」的混合深度模型。工作区分栏、数据表格与规格列表依靠冷灰与纯白的明度差及 `1px` 发丝线分层；物理阴影只授予创作指令舱、实景演播室窗口、模态浮层与 16:9 幻灯片本身。

### Shadow Vocabulary

- **Prompt Omnibox Lift** (`box-shadow: 0 20px 48px -18px rgb(12 17 29 / 12%), 0 4px 12px -4px rgb(12 17 29 / 5%)`): 首屏多模式悬浮创作舱静止投影，聚焦时叠加 `4px` 电光钴蓝光环。
- **Live Studio Window** (`box-shadow: 0 32px 72px -24px rgb(12 17 29 / 16%), 0 6px 20px -6px rgb(12 17 29 / 6%)`): 1200px 全宽桌面级三栏演播室窗口。
- **Slide Paper Stage** (`box-shadow: 0 22px 48px -16px rgb(12 17 29 / 18%), 0 2px 6px -1px rgb(12 17 29 / 6%)`): 灯箱舞台中央的 16:9 演示文稿实体纸张。

### Named Rules

**The Earned Shadow Rule.** 静止列表与外层分组框严禁叠加弥散阴影；阴影只属于正在承载创作焦点或代表真实幻灯片纸张的层级。

## Shapes

几何体系遵循共轴圆角递进：胶囊级切换器与快捷入口使用全圆角（`999px`），悬浮创作舱、演播室窗口与画廊装裱框使用 `16px` 圆角，常规业务卡片与模态框使用 `12px` 圆角，按钮与输入框使用 `8px` 圆角，内部嵌套的 16:9 幻灯片纸张使用利落的 `6px–8px` 微圆角以还原真实演示画幅。

## Components

### Buttons

- **Shape:** 标准控件圆角（`8px`），前台免登录快捷直通条使用胶囊圆角（`999px`）。
- **Primary:** 电光钴蓝实心底配纯白文字（高度 `36px`），悬停平滑过渡至深钴蓝。
- **Hover / Focus:** 键盘聚焦呈现 `2px` 钴蓝轮廓环；带 `.spring-lift` 的轻量入口卡片在允许动效时悬停微抬 `-2px`。
- **Secondary / Ghost:** 纯白描边次按钮与透明幽灵按钮，用于模板浏览、导出与辅助工具栏。

### Cards / Containers

- **Corner Style:** 标准卡片 `12px` 圆角，前台创作中枢与装裱画框 `16px` 圆角。
- **Background:** 纯瓷白主卡面配冷瓷灰舞台装裱框。
- **Shadow Strategy:** 常规卡片仅保留极轻底边微影，指针移入 `.spotlight-surface` 时呈现柔和钴蓝径向追光。
- **Border:** `1px` 冷灰结构描边。
- **Internal Padding:** 紧凑工具坞 `12px–16px`，内容舱 `20px–28px`。

### Inputs / Fields

- **Style:** 独立表单框采用 `8px` 圆角与高对比描边；Omnibox 内嵌多行主题域去除内层冗余边框，将焦点光环统一收归外层创作舱，保持 `15px` 字号与 `1lh` 自适应行高。
- **Focus:** 边框转为电光钴蓝并扩散柔和聚焦环。

### Navigation

- **Topbar:** `54px` 粘性磨砂毛玻璃顶栏，当前激活导航项底部通过原生 CSS Anchor Positioning（`anchor-name: --topbar-active-nav`）驱动 `2px` 实线钴蓝底边平滑滑动，高对比强制色模式下依然保留边框指示。

### Multi-Mode Creation Hub & Live Product Stage

- **Multi-Mode Hub:** 集成「AI 主题与大纲生成 / 文档与 PPTX 导入解析 / 精选母版起步」三页签胶囊滑块，默认直接暴露 `#creation-topic` 与示例灵感胶囊，下方常驻免登录空白文稿与本地 `.pptx` 解析直通入口。
- **Live Product Stage:** 桌面三栏微缩演播室每 `3.6s` 自动演示段落溯源切源、单页版式三态变形与 8 点矢量选框检视；指针悬停或键盘聚焦时自动暂驻，右上角提供动态切换「暂停演示 / 播放演示」文案（不叠加 `aria-pressed`）的无障碍控制键。

## Do's and Don'ts

### Do:

- **Do** 在未登录首屏同时提供动态实景能力演播与零门槛本地 16:9 PPTX 画布/公开母版试用，触发登录时无损暂存并回填创作主题。
- **Do** 为所有 `linear(...)` 物理弹簧过渡显式指定持续时间，将 `transition-behavior: allow-discrete` 独立于 `transition` 简写声明，并在 `@media (prefers-reduced-motion: reduce)` 下彻底停用自动轮播与位移动画。
- **Do** 让公开示例与母版卡片采用装裱框 + 微倾多页叠卡扇形展开（`.deck-fan-stage`）、纸张镜面掠光（`.deck-paper-glint`）与多页指针横向翻阅胶片，并以原生 `sibling-index()` 实现阶梯交错入场。
- **Do** 在多模式创作中枢、三栏演播室、四风格舞台与知识库沙盘优先调用组件根容器的 `Element.prototype.startViewTransition()`，避免全屏过渡阻塞粘性顶栏与浮层交互。
- **Do** 完整保留固定 PPTist 画布内核、原生矢量图表导出、RBAC 权限原因提示与 412 修订冲突核对契约。

### Don't:

- **Don't** 照搬竞品紫粉霓虹渐变、渐变文字、双轴 CSS 网格背景（`codex-grid-background`）或粗野硬黑阴影。
- **Don't** 在标题上方添加冗余大写小眉标（Kickers / Eyebrows），也不要在切换「播放 / 暂停」标签的按钮上同时设置 `aria-pressed`。
- **Don't** 在未登录访客态向任何私有业务接口发起请求，或用管理员提权掩盖真实权限与状态边界。
