---
name: 页序 PAGECRAFT
description: 智创卡片工作台（对标 Gamma / Pitch / Lovable·v0）——三层清透浅蓝光学景深、Bento 聚焦浮岛与桌面专业工作区
colors:
  primary: '#2563EB'
  primary-hover: '#1D4ED8'
  primary-active: '#1E40AF'
  primary-tint: '#EFF6FF'
  primary-tint-border: '#BFDBFE'
  surface-primary: '#FFFFFF'
  surface-canvas: '#F6F8FD'
  surface-secondary: '#F1F5F9'
  surface-tertiary: '#E8EEF7'
  editor-stage: '#EBEDF2'
  text-primary: '#0F172A'
  text-secondary: '#334155'
  text-muted: '#526075'
  disabled-bg: '#E2E8F0'
  disabled-text: '#475569'
  hairline: '#E2E8F0'
  field-border: '#CBD5E1'
  success: '#1B7A34'
  success-bg: '#EAF7EE'
  success-border: '#BEE5C8'
  warning: '#9A5B00'
  warning-bg: '#FEF4E2'
  warning-border: '#F5D8A8'
  danger: '#C62828'
  danger-hover: '#A81E1E'
  danger-bg: '#FEECEC'
  danger-border: '#F7C4C4'
typography:
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Segoe UI', 'Microsoft YaHei', sans-serif"
    fontSize: 30px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: '-0.025em'
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Segoe UI', 'Microsoft YaHei', sans-serif"
    fontSize: 21px
    fontWeight: 600
    lineHeight: 1.38
    letterSpacing: '-0.015em'
  subtitle:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Segoe UI', 'Microsoft YaHei', sans-serif"
    fontSize: 17px
    fontWeight: 600
    lineHeight: 1.45
    letterSpacing: '-0.01em'
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Segoe UI', 'Microsoft YaHei', sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: '0em'
  control:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Segoe UI', 'Microsoft YaHei', sans-serif"
    fontSize: 15px
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: '0em'
  table-cell:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Segoe UI', 'Microsoft YaHei', sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: '0em'
  supporting:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Segoe UI', 'Microsoft YaHei', sans-serif"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: '0em'
rounded:
  chip: 6px
  control: 8px
  segmented-track: 10px
  card: 12px
  surface: 16px
  pill: 9999px
spacing:
  tight: 6px
  compact: 8px
  control-gap: 10px
  related: 12px
  base: 16px
  section: 20px
  panel: 24px
  gutter-min: 24px
  gutter-max: 48px
  page-bottom: 48px
components:
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.surface-primary}'
    typography: '{typography.control}'
    rounded: '{rounded.control}'
    padding: 0 14px
    height: 36px
  button-primary-hover:
    backgroundColor: '{colors.primary-hover}'
    textColor: '{colors.surface-primary}'
  button-primary-active:
    backgroundColor: '{colors.primary-active}'
    textColor: '{colors.surface-primary}'
  button-primary-large:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.surface-primary}'
    typography: '{typography.control}'
    rounded: '{rounded.control}'
    padding: 0 20px
    height: 40px
  button-secondary:
    backgroundColor: '{colors.surface-primary}'
    textColor: '{colors.text-primary}'
    typography: '{typography.control}'
    rounded: '{rounded.control}'
    padding: 0 14px
    height: 36px
  button-secondary-hover:
    backgroundColor: '{colors.surface-tertiary}'
    textColor: '{colors.text-primary}'
  button-ghost:
    backgroundColor: transparent
    textColor: '{colors.text-secondary}'
    typography: '{typography.control}'
    rounded: '{rounded.control}'
    padding: 0 12px
    height: 34px
  input:
    backgroundColor: '{colors.surface-primary}'
    textColor: '{colors.text-primary}'
    typography: '{typography.control}'
    rounded: '{rounded.control}'
    padding: 8px 12px
    height: 40px
    width: 100%
  topbar-nav-item:
    backgroundColor: transparent
    textColor: '{colors.text-secondary}'
    typography: '{typography.control}'
    rounded: '{rounded.control}'
    padding: 0 12px
    height: 34px
  topbar-nav-current:
    backgroundColor: '{colors.surface-tertiary}'
    textColor: '{colors.text-primary}'
    typography: '{typography.control}'
    rounded: '{rounded.control}'
    padding: 0 12px
    height: 34px
  segmented-control:
    backgroundColor: '{colors.surface-secondary}'
    textColor: '{colors.text-secondary}'
    typography: '{typography.supporting}'
    rounded: '{rounded.segmented-track}'
    padding: 3px
    height: 34px
  segmented-item-active:
    backgroundColor: '{colors.surface-primary}'
    textColor: '{colors.text-primary}'
    typography: '{typography.supporting}'
    rounded: '{rounded.chip}'
    padding: 4px 12px
    height: 28px
  chip:
    backgroundColor: '{colors.surface-secondary}'
    textColor: '{colors.text-secondary}'
    typography: '{typography.supporting}'
    rounded: '{rounded.chip}'
    padding: 2px 8px
  chip-brand:
    backgroundColor: '{colors.primary-tint}'
    textColor: '{colors.primary-hover}'
    typography: '{typography.supporting}'
    rounded: '{rounded.chip}'
    padding: 2px 8px
  deck-card:
    backgroundColor: transparent
    textColor: '{colors.text-primary}'
    typography: '{typography.body}'
    rounded: '{rounded.card}'
  inspector-panel:
    backgroundColor: '{colors.surface-secondary}'
    textColor: '{colors.text-primary}'
    typography: '{typography.body}'
    padding: 20px 24px
  dialog:
    backgroundColor: '{colors.surface-primary}'
    textColor: '{colors.text-primary}'
    typography: '{typography.body}'
    rounded: '{rounded.surface}'
    padding: 24px
---

# Design System: 页序 PAGECRAFT

## Overview

**Creative North Star: "智创卡片工作台（Direction 2 · Agentic Bento）"**

页序定位为现代企业级 AI 演示文稿 SaaS 工作台：首屏采用 Guest-First 路线 B 开放体验入口（无需被登录墙阻断即可浏览精选示范场景与实时 16:9 画布），通过「清透浅蓝呼吸感画布 `#f6f8fd` → 纯白 Bento 工作卡 `#ffffff` → 柔和次级井深 `#f1f5f9`」建立自然三层光学景深，以单一电光钴蓝（`#2563eb` / `#0284c7`）聚焦当前唯一主操作。进入创作工作区、PPTist 画布与系统控制台后，圆角与密度主动收敛，消除“白贴白”“卡中卡”与多余灰框，兼顾 SaaS 现代亲和力与桌面生产力秩序。

业务控件统一构建于固定版本的 Reka UI 与 Tailwind CSS v4 之上，业务功能图标使用 Lucide；全屏演示编辑器继续沿用固定 PPTist 画布内核、原生样式面板及 IconPark 图标。所有业务、权限、未知写入核对、草稿恢复与安全约束保持原有严谨契约。

**Key Characteristics:**

- **三层光学景深**：主页面铺设清透浅蓝画布（surface-canvas `#f6f8fd`）与轻微顶光（`studio-hero-ambient`），托举纯白 Bento 卡片（surface-primary `#ffffff`）与柔和次级井深（surface-secondary `#f1f5f9`），彻底杜绝“白底白卡无边界”与嵌套灰框。
- **电光钴蓝单点聚焦**：采用高可信电光钴蓝（primary `#2563eb`）承载核心发起、胶囊 CTA、输入光标与焦点环，禁用高饱和紫红渐变或霓虹光晕。
- **Guest-First 开放体验与按需接续**：未登录直达可交互的演示首页（三场景切换、16:9 演示预览、主题输入与范例筛选）；触发云端创作或私域管理时才拉起登录接续弹窗并保留输入草稿。
- **作品即舞台，对话即排版**：工作台卡片聚焦 16:9 幻灯片缩略图本身，首页聚焦浮岛与下方作品墙由通栏发丝线分隔；创作对话去工单边框框线，以 `64–72ch` 舒适阅读流排布。
- **左侧栏化后台与双栏秩序**：系统控制台在桌面端采用 `224px` 左侧导航栏 + 右侧工作画布；团队管理与任务详情采用双栏 Master-Detail / 主流程+吸顶诊断栏布局，告别横向超长表单。

## Colors

全站中性色与品牌色均经过 WCAG 2.2 AA（>= 4.5:1 文本对比度）校对，规范数值以 frontmatter 为准。

### Primary

- **电光钴蓝**（primary `#2563EB`）：用于核心确认按钮（开始创作、发送、保存正文、首页胶囊 CTA）、链接文字、输入光标（`caret-color`）、选中勾选指示与键盘可见焦点；白字实心对比度为 `5.17:1`。
- **按压与悬停蓝**（primary-hover `#1D4ED8` / primary-active `#1E40AF`）：分别提供主按钮悬停（`6.70:1`）与激活按压态（`8.59:1`）的确定性反馈。
- **浅蓝选中衬底**（primary-tint `#EFF6FF` / primary-tint-border `#BFDBFE`）：用于信息提示、已选资料与知识库胶囊、侧栏 Tabs 激活底色与编辑器活跃属性按钮；搭配 primary-hover 文字形成 `>= 6.2:1` 清晰可读反馈。

### Neutral

- **呼吸感浅蓝画布**（surface-canvas `#F6F8FD`）：全站应用默认视口画布背景与粘性磨砂顶栏半透明基底，让纯白 Bento 卡片无需重描边即可自然浮现。
- **纯白 Bento 主面**（surface-primary `#FFFFFF`）：首页创作浮岛、预览工作台卡片、模板/知识库内容卡、控制台右侧容器与模态框承载底面。
- **次级井深与编辑器舞台**（surface-secondary `#F1F5F9` / surface-tertiary `#E8EEF7` / editor-stage `#EBEDF2`）：次级信息槽、分段轨道、诊断参数块与悬停背板使用 Slate 冷灰，与 `#F6F8FD` 拉开干净明度阶梯。
- **三阶墨水文字**（text-primary `#0F172A` / text-secondary `#334155` / text-muted `#526075`）：在纯白与 `#F1F5F9` 灰底上均稳定满足 `>= 5.8:1` WCAG AA 对比度。
- **禁用中性阶梯**（disabled-bg `#E2E8F0` / disabled-text `#475569`）：不可用主动作与输入控件采用实体浅灰与清楚深灰字（`> 6.2:1`），禁止对主按钮叠加整块半透明降不透明度。
- **发丝线与表单边线**（hairline `#E2E8F0` / field-border `#CBD5E1`）：1px 发丝线负责分栏切割与表格细线，表单描边加清以保证输入框、下拉触发器静止时边界明确。

成功（success / success-bg）、警示（warning / warning-bg）与危险（danger / danger-bg）仅作语义反馈使用；禁止在非状态装饰、徽标或背景墙中引入第二套色彩或渐变色。

### Named Rules

**The 单点高亮 Rule.** Apple 经典蓝在单个视窗中的使用面积严格收敛，只标注“当前可点击的核心决策”或“当前激活项”；卡片装饰、插画背景与营销标签不得使用渐变或彩色投影。

**The 实体对比 Rule.** 禁用状态和浅灰说明不得依赖半透明褪色或低对比微弱灰字；所有文字级次要信息在任何常驻灰底上均须保证 ≥ 4.5:1。

## Typography

**Display Font / Body Font:** `-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Segoe UI', 'Microsoft YaHei', sans-serif`。

**Character:** 贴合桌面操作系统原生字形习惯，利用清晰的字号阶梯、克制字重（400 / 500 / 600）与紧致负字距建立理性高级的出版物秩序；数值、时间戳、页码与统计统一开启 `tabular-nums`。

### Hierarchy

- **Headline**（600 / 30px / 1.3 / `-0.025em`）：一级页面大标题与首页聚焦起稿标题，共享页头输出 `h1` 并允许长标题自然换行。
- **Title**（600 / 21px / 1.38 / `-0.015em`）：主区块标题、对话工作区页面标题、模态弹窗标题。
- **Subtitle**（600 / 17px / 1.45 / `-0.01em`）：三级分组标题、右侧文稿 Inspector 分组标题与对象面板小标题。
- **Body**（400 / 16px / 1.6 / `0em`）：正文与 AI 回复阅读流；长篇文本与消息正文在宽屏下维持 `64–72ch` 舒适行宽。
- **Control & Table Cell**（500 / 15px / 1.4；表格行高 1.6）：主要操作按钮、顶栏导航、表单标签、下拉选择器及数据表格单元格正文。
- **Supporting**（400 / 13px / 1.5 / `0em`）：状态说明、辅助指引、筛选备注、时间微标与分页计数；仅缩略图角标、品牌 micro-tag 可低至 `11px–12px`。

### Named Rules

**The 桌面可读标尺 Rule.** 严格遵守正文（16px）、主要控件/导航/表单/表格（15px）、辅助文字（13–15px）的桌面可读下限；禁止通过缩小到 11px 以下浅色细字换取“看起来精致”。

**The 排版降噪 Rule.** 对话流中移除重复的用户/AI 角色头牌卡片边框，隐藏冗余到秒的高亮时间戳边框头，改为低干扰轻量时间行或分段呈现。

## Layout

桌面端仅面向桌面 Google Chrome 设计并验收，在 `1440×1000`、`1920×1000`、`2560×1000` 三档宽度及关键编辑器/抽屉 `1440×800` 短窗口下核对，禁止任何水平溢出（`scrollWidth <= innerWidth`）。

- **统一磨砂顶栏**：高度 `54px`，由 `--app-topbar-height` 统一提供，半透明磨砂材质与 `1px` 底发丝线，左右与主工作区共用 `--workspace-gutter`。浏览、会话和编辑页始终保留品牌、工作台、模板库、知识库，以及设置与账号入口；切换页面和退出共用保存保护。
- **普通浏览与后台管理页**：主内容容器居中，最大宽度 `1680px`，顶部留白 `28–36px`、底部 `48px`；筛选栏按内容定宽并支持自然换行，禁止把单输入框拉成整屏长条。
- **创作会话空间（Full-Bleed Split View）**：进入创作会话后铺满视口剩余高度（`calc(100dvh - var(--app-topbar-height))`），不再使用左右两个带圆角边框与投影的孤立白框。左栏为纯净白底对话工作流（`2560px` 超宽屏下由内部消息阅读列与悬浮输入胶囊各自居中限宽在 `max-width: 760px`）；右栏为 `Studio 浅冷灰`（surface-secondary）常驻 Inspector 面板，承载简报大纲、资料来源与页面概览，中间以 `1px` 发丝线隔开。
- **画布编辑工作室**：应用顶栏下方固定占满剩余高度，文稿页头和快捷工具条独立承载保存、版本、放映与导出。中央舞台托出真实比例的 PPTist 页面；右侧协作／对象／资料栏默认宽 `clamp(360px, 24vw, 400px)` 并支持 `Splitter` 调整（320—540px）。顶部保留项目归属与全局导航，画布、缩略图及侧栏各自滚动，关键短窗仍能到达输入和操作。

### Named Rules

**The 画布让位 Rule.** 宽屏多出来的像素用于展现更多幻灯片作品列数、更从容的画布四周空气感与固定限宽阅读流，绝不拉宽对话框气泡或表单字段去填满 `2560px`。

## Elevation & Depth

本体系奉行 **“表面分区在前，物理投影在浮层”** 的静默深度原则：常驻页面靠 `surface-primary` 与 `surface-secondary` 的明度级差加 `1px` 发丝线确立前后关系，禁止为常规布局容器加投影。

### Shadow Vocabulary

- **模态浮层投影**（Dialog / Sheet / 大型浮窗）：`0 16px 48px rgba(0, 0, 0, 0.10), 0 2px 10px rgba(0, 0, 0, 0.05)`，配合低饱和磨砂遮罩（`rgba(29, 29, 31, 0.24)` + `blur(4px)`）。
- **悬浮输入岛与气泡菜单投影**（Floating Composer / Popover / Dropdown）：`0 4px 20px rgba(0, 0, 0, 0.06), 0 1px 3px rgba(0, 0, 0, 0.04)`，外围叠 `1px` 极细边框（hairline）。
- **幻灯片实体纸面投影**（PPTist 中心画布 / 首页卡片 16:9 缩略图悬停态）：静置缩略图使用 `inset 0 0 0 1px rgba(0, 0, 0, 0.06)`；编辑器中心画布与卡片悬停使用 `0 1px 3px rgba(0, 0, 0, 0.06), 0 12px 32px -8px rgba(0, 0, 0, 0.10)`。

### Motion Grammar

状态过渡使用 `cubic-bezier(0.32, 0.72, 0, 1)`：即时反馈120—160ms、常规过渡160—220ms、文稿进入画布等重点过渡220—280ms，退出略快于进入。动效令牌由 `src/styles/app.css` 统一提供。页签、浮层和来源交接解释空间关系，消息、保存和提案反馈绑定真实状态；流式正文不逐字延迟，不反复播放入场。

减少动效按组件处理：默认内容可见，位移、缩放、尺寸过渡和持续旋转仅在 `prefers-reduced-motion: no-preference` 下启用；保留短促的透明度、颜色、状态与焦点反馈。取消或跳过动画仍须完成状态更新和清理，不依赖一定触发的动画结束事件。

### Named Rules

**The 无影底面 Rule.** 常驻分栏、对话流容器、表格外壳与普通表单分组在静止态必须保持零投影；阴影是属于弹窗、菜单、悬浮输入岛与幻灯片画布本身的物理特权。

## Shapes

建立严谨的**共轴几何圆角体系（Concentric Radius）**，终结无序嵌套大圆角导致的玩具气泡感：

- **微标签与分段滑块**（`6px`）：Badge、状态芯片、Segmented Control 内侧激活白色滑块（嵌套在 `10px` 外槽 + `3px` 内边距内）。
- **日常控件**（`8px`）：所有 Button、Input、Select、Textarea、菜单项及顶栏导航激活块。
- **分段轨道**（`10px`）：Tabs `pill` 变体轨道及快捷切换组底槽。
- **作品与工具卡片**（`12px`）：文稿 16:9 缩略图、知识库/模板独立预览面、Popover 浮窗。
- **浮层容器与创作输入岛**（`16px`）：Dialog 弹窗、首页焦点创作台、P05 悬浮 Prompt 输入岛。
- **贴边容器与头像**（`0px` / `9999px`）：右侧 Sheet 抽屉与 Split View 贴边面严格贴合视窗直角；仅用户头像使用全圆（`9999px`），禁止按钮与导航胶囊滥用 `rounded-full`。

### Named Rules

**The 共轴几何 Rule.** 凡存在容器嵌套，外层圆角必须约等于内层圆角加内边距；严禁 `16px` 大圆角框内紧贴再套一层 `12px` 边框盒。

## Components

### Buttons

- **Primary**：`36px`（默认）/ `40px`（大号）/ `32px`（紧凑）高，`8px` 圆角，无边框或极克制同色描边，实心 Apple 经典蓝与纯白字（`15px` `500`）；悬停变深至 `primary-hover`，按下 `primary-active`；不可用态切为实心 `disabled-bg` + `disabled-text`，绝不对主色施加半透明降不透明度。
- **Secondary / Outline**：纯白底、1px `field-border`、`text-primary` 字色；悬停时背板转为干净浅灰 `surface-tertiary`，不发蓝光。
- **Ghost**：透明底、`text-secondary`、无边框；悬停显现柔和 `surface-tertiary` 墨迹，广泛用于顶栏动作、工具图标与次要退出。
- **Keyboard Focus**：统一 `2px` 实线 `primary` 外轮廓 + `2px` 偏移（紧贴滚动裁切区如 Composer 内缩 `-3px`）。

### Navigation & Segmented Controls

- **Top Bar**：固定 `54px` 磨砂顶栏，Logo 采用清晰几何单色/克制金属感标识，主导航项高 `34px`、圆角 `8px`、间距 `4px`；右侧设置与账号入口去线框化，统一极简纯文字与图标按钮。
- **Segmented Tabs (`pill`)**：`surface-secondary` 轨道底（高 `34px`、`3px` 内距、`10px` 圆角），激活项为纯白实体药丸滑块（`6px` 圆角、极微弱 `0 1px 3px rgba(0,0,0,0.08)` 阴影），带平滑阻尼切换。
- **Section Sidebar / Underline Tabs**：控制台桌面一级导航切为左侧 `224px` 垂直卡片导航（`variant="sidebar"`），保留纵向主色指示条与完整键盘焦点可达性；其余局部子导航保留紧致 `underline` 或 `pill`。

### Deck Cards & Gallery Wall

- **Deck Card**：以独立缩略图和下方文字组成作品卡片，整体不套白盒。缩略图载体使用 `12px` 圆角，真实页面在其中保持比例，悬停或键盘聚焦时增加纸面投影。标题支持两行，日期和状态使用辅助字号；选择入口可发现、可键盘操作，历史等次要动作集中到更多菜单，选择后突出批量操作。表格及回收站保留明确主操作。

### Authoring Stream & Floating Composer

- **Message Stream**：取消每条对话气泡占满行宽的“工单式大边框盒子”。用户消息使用自适应宽度右对齐轻底色胶囊（`surface-secondary` 无边框，`max-width: 75%`）；AI 助手回复直接呈现于纯白版面，无框无阴影，以舒适行宽排版正文与提案；状态进度（如“本轮已完成”）收束为贴附回复末端的 `13px` 内联静默状态行。
- **Floating Composer**：取消三层嵌套边框与多余手风琴外盒；采用单层圆角 `16px` 悬浮输入胶囊，底部单行收拢知识库选择、消息附件入口、字数提示与发送按钮。

### Inputs & Dialogs

- **Inputs / Selects**：纯白底、`1px` `field-border`、`8px` 圆角、最小高度 `36px`（筛选/紧凑）/ `40px`（标准表单），聚焦时边框过渡为 `primary` 叠加 `3px` 柔和聚焦环（`rgba(0, 102, 204, 0.14)`）。
- **Dialogs & Sheets**：Dialog 采用 `16px` 圆角与固定粘性标题区（含 `#header-actions` 与 `aria-label="关闭"`），Sheet 从视窗右侧零圆角滑出并维持 `1px` 左发丝线分隔。

共享字段的名称、辅助说明与原生事件绑定实际交互控件，外层仅承载布局；多选项由复选框自身提供唯一标签。P01主题输入区固定宽度并按内容自动增高，上限内随换行重排，长内容在内部滚动。Dialog与Sheet在关闭锁生效时统一阻止按钮、Escape及背景点击；抽屉标题接收初始焦点，Tab继续进入可用操作。

## Do's and Don'ts

### Do:

- **Do** 用浅蓝画布（#F6F8FD）、纯白 Bento 主卡（#FFFFFF）与次级浅灰井深（#F1F5F9）的三层色差区分页面层次，告别白贴白与卡中卡。
- **Do** 让 16:9 幻灯片缩略图、编辑画布与清晰的 AI 对话排版成为唯一视觉主角。
- **Do** 严格遵守桌面 Chrome 三档宽度（1440 / 1920 / 2560）与 1440×800 短窗验证，在 2560 宽屏用阅读限宽列与网格列数优雅吸收空间，而不是让表单和气泡横向拉裂。
- **Do** 在按钮禁用、输入受阻、权限缺失与未知请求待核对态使用清晰可达的实色灰阶与明确语义文字。
- **Do** 完整保留固定 PPTist 画布内部编辑体验、IconPark 画布图标与业务宿主交互契约。

### Don't:

- **Don't** 使用 Indigo-Violet 紫蓝渐变、紫色系弥散阴影、AI 星星（Sparkles）宣传胶囊徽章或装饰性发光效果。
- **Don't** 用 `rounded-2xl` 边框白盒层层嵌套分区、对话卡片或表单条目。
- **Don't** 给彩色主按钮设置整体 `opacity-50` 作为禁用样式。
- **Don't** 把静态状态芯片做成可点击筛选外观，也不要仅凭颜色表达权限、异常或选中态。
- **Don't** 缩减正文字号到 14px 以下或使用极浅低对比文字制造虚假精致感。

---

## 保留的业务与页面交互契约（P01 / P05 / P10 / P35）

> 以下条款保留现有前端需求与端到端核验定义的功能契约、快捷键、焦点恢复、冲突核对与权限保护行为；后续视觉样式重构不得破坏这些业务与无障碍合约。

### P05 页面结构提案确认

AI 删除页先展示原页编号、删除范围、前后页数和保留顺序；全稿重排展示新的顺序及对应原页编号。原生画面采用并列网格，最小列宽 240px、区域最大宽 1080px、间距 20px，避免宽屏中单张预览占满会话高度。删除页用明确文字标记，并提供原备注及来源绑定位置。整组画面完成字体／图片加载后开放一次确认，版本或画面变化要求重读，未知应用继续核对原操作。

### P05 受控撤销与重做

沿用开始功能区和PPTist快捷键的唯一历史入口。未确认本地动作使用本次工作台快照，已确认手动／AI动作通过范围逆操作提交。一次AI应用一次撤销，生成页不抢占顺序；目标或依赖变化时显示具体拒绝原因。未知结果保留原请求并暂停画布，保存入口核对原回执，刷新后仍使用原操作身份。后台画面更新保持正在查看的页面，删除当前页时保留邻近位置；三档桌面持续呈现历史按钮、画布和会话输入。

### P05 自动保存反馈

停止输入3秒或持续输入10秒后自动提交已落盘编辑，保存不抢占文字焦点、关闭对象选区或冻结画布。页头及状态栏呈现“保存中”“已保存”和“保存失败”；失败保留草稿及原请求，从同一保存入口核对后继续。自动确认会清除上一次手动保存提示，避免旧反馈遮挡正在编辑的画布。完整历史按受控节点展示，普通输入不逐键产生版本。

### P05 对象排列与保护

排列区沿用原生层级、普通锁定及解锁操作，层级按钮根据单对象选区和上下边界禁用。解锁菜单使用 Reka UI Dropdown Menu，列出对象名称与品牌保护文字。Enter 执行后回到画布，Escape 关闭并恢复触发按钮。画布区提供可见焦点，方向键和原生快捷键继续作用于当前选区。

云端撤销／重做的确认与画布刷新属于同一用户操作，最新正文完成字体／图片和视图投影后再允许继续编辑；等待或失败状态沿保存入口显示并核对原回执。刷新时的核对状态与最终“已保存”状态分别检查，保留当前页、备注和会话输入。

### P05 原生形状库

预设形状入口和150个选择项使用真实按钮，中文名称写入原生数据源。弹层沿用Popover，8列布局、40px选择区、24px图形、13px分类标题，最大高度520px并随窗口约束；分类使用文字层级。Enter／Space打开或选择，方向键及Home／End浏览，Escape关闭回入口，选择后回画布。实际路径和已登记调节值一起保存，刷新后继续使用原生圆角等调节柄。桌面Chrome四档弹层与最终保存状态均已查看。

### P05 普通组合与取消组合

排列页签提供常驻组合／取消组合按钮，沿用原生group／ungroup图标、明确动作文字和Ctrl+G／Ctrl+Shift+G提示。完整选区与锁定状态决定启用，执行后回画布；取消组合展开完整成员，解锁后立即操作或新建后立即组合可在同批保存完成。组与成员保留稳定身份，刷新、整体移动、锁定及云端历史持续衔接。1440／1920／2560×1000及1440×800的工具区无横向溢出。

### P05 路径与自由绘制

形状菜单中的路径绘制与自由绘制复用原生PPTist工具。路径弹窗显示标题、取消与插入形状；可用控件循环接收键盘焦点，Esc返回入口，插入后返回画布。正方形绘图区最大500px，短窗口按高度缩小，参数区滚动并保留底部确认入口。路径代码使用原生等宽字体，坐标网格与控制点保持原生蓝色。

自由绘制采用信息说明，空笔迹和重复点保留继续绘制的机会；Enter完成，Esc／右键取消，鼠标释放与卸载清理当前监听。水平／竖直笔迹保持有效几何；工具关闭保留保存和网络错误。桌面Chrome三档宽度及1440×800的真实保存画面已核对。

### P05 原生表格

功能区表格按钮打开280px宽的10×10网格；单元格约24px、间隔4px、圆角2px，覆盖业务按钮最小高度，避免右侧被裁切。标签15px、说明13px；自定义尺寸按需展开，明确行数/列数和1—20整数范围。方向键浏览、Enter插入、Escape返回入口；选定后回画布。弹层延续PPTist的主题操作色，正文和边框消费应用中性色。

表格内使用原生选择与属性面板；Shift+F10或右键打开单元格菜单，方向键进入子菜单，Enter执行，Escape恢复焦点。表头根据填充选择可读文字颜色；大表格初始装入当前画布。背景条纹落到实际合成色，刷新和叠放保持原样。

#### 表格属性

P05的对象属性直接复用原生表格面板，开放字体、字号、文字/填充颜色、强调、对齐、边框及行列操作。面板明确当前选区；未选择单元格时应用到整表。保存回执、撤销和切换表格后重新读取按钮状态。

主题配色使用“应用主题到整表”的显式动作，标题行、汇总行和首尾列作为应用选项；保存实际单元格颜色并选择可读文字色。颜色输入和菜单支持键盘进入、Escape关闭和焦点返回，边框样式沿用具备键盘浏览能力的选择器。四档桌面保持独立属性滚动区，底部应用动作可达。

### P35 供应商操作

供应商行操作统一使用“测试”“拉取模型”。拉取入口直接打开供应商面板并读取一次；状态显示正在拉取、已拉取数量或具体失败原因，提供重新拉取与分页加载。模型复选框和名称同行，名称与标识相同不重复展示；列表独立滚动，筛选作用于已拉取模型。选择后的种类、模式及能力沿原有受控导入流程确认，关闭面板恢复触发按钮焦点。正常拉取面板不显示配置草稿恢复操作。

#### 线条属性

对象窗格沿用原生线条样式，类型以具名按钮及按下状态呈现，颜色、宽度、端点与阴影集中编辑。插入和换型保持可见弯折，交换曲线方向保持路径形状；绑定连接线只开放外观。颜色支持键盘输入、Escape关闭并恢复焦点，阴影复选框及数值输入可用键盘精确设置。四档桌面保持独立滚动，刷新后显示简洁数值，保持当前文稿与原对象身份。

#### 图片属性

对象面板沿用原生图片预览、翻转、裁剪、外观和底部替换／重置。矩形比例菜单进入真实按钮，自由裁剪先接收焦点，方向键移动、Shift方向键调整大小、Enter确认、Esc取消；辅助说明13px、比例文字15px。零宽描边显示未启用，开启阴影给出可见默认值，单位换算不显示长小数。替换进入同一画布的资料页签并聚焦关键词，重置保留原图与替代文本。桌面Chrome四档原图已逐张核对，短窗口底部动作通过独立滚动到达。

#### 图表数据与属性

原生八类图表以具名按钮插入，数据网格支持键盘和粘贴扩展，项目数与数据列数标签保持同行。样式复用原生配色、坐标／文字、网格、堆叠和平滑；颜色Escape关闭后焦点回到入口，已关闭动画不重新开层。四档桌面保持独立属性滚动区和可达确认动作；刷新及撤销重做保留真实保存状态。

#### 本地登录与用户管理

登录页沿现有左右布局提供账号密码表单及组织登录入口。系统账号表格共用身份、启停和角色，增加创建本地账号与本地登录设置。设置使用620px上限Drawer，字段纵向标签与复选框同行文字分别组织；15px标签、16px输入、14px说明，短窗口动作可滚动到达。

密码提交后清空，不进浏览器草稿。读取失败可重读；凭据冲突先核对；创建结果未知时保留同一内存请求，关闭／Escape不能丢失核对内容。创建后通过原分配角色授予权限，已有账号设置保留其业务身份。四档桌面功能、真实生命周期与视觉分别核对。

### P05 对话创作

输入区以自然语言要求为主操作，移除目标和创作方式选择器。知识库入口就近显示已选数量，460px抽屉复用来源规则，表单文字15px、输入高度40px；保存和关闭交还原按钮焦点。Enter发送、Shift+Enter换行，输入法确认保持原输入。

消息发送后立即显示本地内容与发送状态，公开回复增量、工具活动和最终结果保留在同一对话。断线保留收到的文字并恢复订阅，结果未知核对原请求；来源保存未知时先核对再发送。对话、画布、简报与大纲保持独立滚动，桌面短窗口能到达输入和抽屉操作。

### P35 创作 Agent 与配置精简

功能绑定沿用左侧导航和右侧编辑工作区，五项配置为创作 Agent、内容检查、资料理解、向量化与重排。五项全部可见，导航只保留刷新和选择。创作 Agent 统一配置模型候选和调用上限；候选的顺序、重试信息与不可用原因直接呈现，删除重复请求预览和重复生效提示。

已保存配置可直接切换，编辑面板只在有草稿时提供“放弃未保存更改”；保存值对照仅在有草稿或未知结果时显示，候选行始终说明可用性。未知保存期间禁用放弃与范围切换，核对成功交还焦点。平台策略范围使用静态文字，个人／团队保留实际选择。Agent预算仅展示有运行消费者的字段；新建与导入模型不提供尚无业务消费者的生图选项，历史模型继续维护。

助手仅调用工具时，由独立进度区域反馈，不生成空正文消息框。后续正文到达后沿同一消息身份显示，提案状态保留；历史跟随末尾依据可见消息，避免空工具回合打断阅读。

### P05 对象属性面板

空选区显示选择指引与Shift多选说明，单选标题显示对象类型，多选显示实际数量；标题17px、说明15px、辅助提示13px、工具按钮15px。保持现有浅色面板和细线分区，原画布布局与控件继续复用。

选择变化时进入可用工具页，仍可用的位置页保留用户选择。锁定后退出不可用样式页，标题下说明解锁入口，属性区阻止交互。方向键与Home／End跳过禁用项，焦点轮廓向内收3px；属性按钮获得焦点后仍可用Shift／Ctrl点击画布加选对象。

### P05 业务入口

AI 创作、模板和图片检索共用业务工作区；固定 PPTist 专注桌面编辑与放映。移除上游演示 AI 弹窗、AI 写作、在线图库及缩略图旁的演示模板箭头，保留添加幻灯片、文件上传与原生样式操作。

产品页头和办公功能区直接承载入口，删除一直隐藏的原生EditorHeader，以及只由它打开的类型标注、快捷键说明和JSON文件导入。PPTX导入和模板原件读取继续使用现有原生实现，旧加密PPTIST文件读取已移除；实际快捷键处理保留。全屏统一使用桌面Chrome标准API和事件，编辑内容区直接占满宿主高度。

文稿导出使用已保存的确切版本，经正式PPTX入口生成、下载及上传；本地PPTX工作区和模板继续消费同一转换实现。原生五格式导出弹窗及专属打印、图片、JSON和PPTIST导出不再挂载，Ctrl+P由宿主处理，Ctrl+S接业务保存。页面和模板预览继续生成图片，业务抽屉统一使用现有组件库控件。

复制与剪切被浏览器拒绝时显示原因并保留原内容。剪切只在复制成功且原内容未变化时删除原目标；等待期间切换选区不影响新选区，改字或重开文稿保留当前内容。快速复制使用同一次确认写入的数据，不再请求读取权限。

等待剪贴板期间进入只读或失去编辑权限，完成后保留原对象和页面，不执行粘贴或重新聚焦画布。模型目录切回“全部类型”时清空已隐藏的Embedding输入条件，其他筛选保持。

展开对话、壳层导航和浏览器后退共用编辑器关闭判断，等待保存完成后退出；编辑模块尚未挂载时可直接返回对话。关闭后沿统一状态监听恢复入口焦点。

文字编辑与导入保留连续空格和显式换行，自然换行沿用同一排版语义。没有制表符的文本忽略默认制表间距；真实制表符和无法表达的空白规则在导入时说明原因。曲线路径保留共线控制点，保存和重开后仍可编辑所选线段类型。

收藏／归档处理期间失去管理权限，原请求结束后关闭操作并恢复入口焦点，其他文稿菜单可继续使用。已经显示错误窗口时撤权直接退出；未知结果在权限保持时继续提供核对入口。

### P01／P10 操作精简

创建菜单将 AI、空白、导入和模板直接路由至各自流程；需要名称或固定版本的创建表单继续承载实际输入。菜单支持键盘操作、Escape收起和稳定入口焦点返回，导入完成或关闭回到本次文件选择入口。

列表与工作台共用文件选择器，导入使用可聚焦按钮；只读账号可本地打开和导出PPTX，云端创建继续按实际权限控制。关闭本地文稿回到本次导入按钮，取消选择清理入口引用。

资料勾选即时更新，窗口只保留页头“完成选择”，长内容滚动和短窗口下仍可达；上传或请求待核对期间锁定完成按钮与Escape。文稿收藏、归档及其撤销选择后直接保存，状态请求期间阻止重复操作；读取失败、版本冲突或未知结果时提供核对窗口。

### P01／P05／P35 剩余操作精简

首页主题入口直接发起或交接主题与资料草稿；会话发送提交当前确认的要求。交接数据只保留实际读取的字段。

模型目录默认展示种类、启用和可用状态；Embedding输入类型仅选择向量模型后出现，切换其他种类清空该条件。创建者关系收进可键盘展开的“更多筛选”，收起后保留已应用标记；服务端筛选与分页保持同一请求范围。

简报与大纲常态展示业务内容，读取最新与简报修订只在编辑、核对或读取失败时显示。大纲说明只保留实际结果与编辑操作，冲突及未知保存继续沿原正文和修订核对，入口移除时焦点回面板标题。

### 桌面信息密度与操作层级

首页主题输入支持直接填写主题或粘贴大纲，空白创建与导入位于输入区外；搜索、归档和回收站优先呈现对应目录，起稿区可展开并保留草稿。模板与知识库卡片突出内容及主要动作，编辑、删除等次要动作进入具名菜单；卡片标题最多展示两行，模板卡片最小宽度280px。

编辑器输入默认两行并随内容增高，知识库、附件和发送集中在底部工具区。附件首次展开后保留实例，使上传及待核对状态持续存在。连续消息按分钟显示一处时间，完整时间通过标题提供。全稿页码只保留底栏一处；备注默认40px，支持键盘展开、收起并恢复用户调整的高度。

后台使用紧凑页签导航，只有一个子入口时省略重复切换。数字输入限制宽度，同类字段成组；长表单字段区独立滚动，保存与读取操作位于滚动区外。当前保存值仅在草稿有差异时显示。成功反馈短时呈现，未知写入和错误持续提供恢复入口。

简单新建知识库使用居中窗口，复杂编辑使用抽屉。资料版本从文档列表进入并沿原入口返回；预览为主要动作，版本维护收进菜单。导出当前流程与历史分区呈现，处理中只显示当前阶段并交接焦点。技术标识及统计规则按需展开，删除后果、费用、时区、权限和未确认结果直接说明。
