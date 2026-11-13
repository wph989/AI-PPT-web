---
name: 页序 PAGECRAFT
description: 以创作为中心、共享统一应用框架的桌面演示文稿工作区
colors:
  primary: '#2563c6'
  primary-dark: '#1d4fa0'
  primary-light-3: '#668fd7'
  primary-light-5: '#9bb5e5'
  primary-light-7: '#c4d5ef'
  primary-light-8: '#dce6f6'
  primary-light-9: '#edf3fc'
  text: '#202a36'
  text-regular: '#394553'
  muted: '#5f6c7b'
  placeholder: '#687585'
  surface: '#f6f7f9'
  white: '#fff'
  border: '#e3e7ed'
  field-border: '#d4dae2'
  border-lighter: '#edf0f4'
  native-hover: '#f3f6fa'
  native-hover-border: '#aebccb'
  table-header: '#f8f9fb'
  table-header-text: '#536173'
  table-hover: '#f4f7fb'
  table-border: '#e7ebf0'
  sidebar: '#1f2935'
  sidebar-text: '#cbd5e1'
  sidebar-group: '#a7b5c7'
  sidebar-hover: '#2b394b'
  sidebar-current: '#344761'
  success: '#237658'
  warning: '#94651a'
  danger: '#bb3c3c'
  chip-text: '#2059ae'
  failed-text: '#a93434'
  failed-bg: '#fff0ee'
typography:
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: 30px
    fontWeight: 650
    lineHeight: 1.4
    letterSpacing: '-0.02em'
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: 21px
    fontWeight: 600
    lineHeight: 1.5
  subtitle:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: 17px
    fontWeight: 600
    lineHeight: 1.6
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.6
  button-library:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: 15px
    fontWeight: 500
    lineHeight: 1
  button-native:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.4
  muted:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.7
  supporting:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.6
rounded:
  chip: 4px
  control: 6px
  card: 8px
  workspace: 10px
  dialog: 12px
spacing:
  compact: 8px
  control-gap: 10px
  related: 12px
  base: 16px
  section: 20px
  panel: 24px
  inset: 28px
  gutter-min: 32px
  page-bottom: 40px
components:
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.white}'
    typography: '{typography.button-library}'
    rounded: '{rounded.control}'
    padding: 8px 15px
    height: 32px
  button-primary-large:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.white}'
    typography: '{typography.button-library}'
    rounded: '{rounded.control}'
    padding: 12px 19px
    height: 40px
  button-primary-hover:
    backgroundColor: '{colors.primary-dark}'
    textColor: '{colors.white}'
  button-primary-focus-visible:
    backgroundColor: '{colors.primary-dark}'
    textColor: '{colors.white}'
  button-primary-active:
    backgroundColor: '{colors.primary-dark}'
    textColor: '{colors.white}'
  button-secondary:
    backgroundColor: '{colors.white}'
    textColor: '{colors.text-regular}'
    typography: '{typography.button-library}'
    rounded: '{rounded.control}'
    padding: 8px 15px
    height: 32px
  button-secondary-hover:
    backgroundColor: '{colors.primary-light-9}'
    textColor: '{colors.primary}'
  button-native-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.white}'
    typography: '{typography.button-native}'
    rounded: '{rounded.control}'
    padding: 8px 14px
  button-native-primary-hover:
    backgroundColor: '{colors.primary-dark}'
    textColor: '{colors.white}'
  button-native-secondary:
    backgroundColor: '{colors.white}'
    textColor: '{colors.text}'
    typography: '{typography.button-native}'
    rounded: '{rounded.control}'
    padding: 8px 14px
  button-native-secondary-hover:
    backgroundColor: '{colors.native-hover}'
  input-native:
    backgroundColor: '{colors.white}'
    textColor: '{colors.text}'
    typography: '{typography.label}'
    rounded: '{rounded.control}'
    padding: 8px 11px
    width: 100%
  navigation:
    backgroundColor: transparent
    textColor: '{colors.sidebar-text}'
    rounded: '{rounded.control}'
    height: 44px
  navigation-current:
    backgroundColor: '{colors.sidebar-current}'
    textColor: '{colors.white}'
    rounded: '{rounded.control}'
    height: 44px
  chip:
    backgroundColor: '{colors.primary-light-9}'
    textColor: '{colors.chip-text}'
    typography: '{typography.supporting}'
    rounded: '{rounded.chip}'
    padding: 2px 8px
  chip-failed:
    backgroundColor: '{colors.failed-bg}'
    textColor: '{colors.failed-text}'
  card:
    backgroundColor: '{colors.white}'
    textColor: '{colors.text}'
    typography: '{typography.body}'
    rounded: '{rounded.card}'
    padding: 24px
  tab-current:
    backgroundColor: transparent
    textColor: '{colors.primary}'
    height: 48px
---

# Design System: 页序 PAGECRAFT

## Overview

**Creative North Star: "专注创作台"**

页序采用成熟办公产品的工作方式：石墨侧栏提供稳定方向，浅灰工作区容纳白色内容面，钴蓝指向操作与选择。创作空间和管理中心共用应用框架、页头与控件，页面通过清楚的标题、工具栏和内容区帮助用户完成任务。

界面使用中文系统无衬线字体、中等密度与流动留白，适合长时间整理资料和制作演示。业务控件优先复用固定版本 Element Plus（2.14.8），图标使用既有 IconPark；在线编辑延续固定 PPTist 的原生画布、工具和主题，应用壳规则作用于外围业务界面。

**Key Characteristics:**

- 石墨导航、浅灰工作区与白色内容面建立稳定的办公层次。
- 钴蓝定位主要操作与当前选择，状态以文字和语义色共同表达。
- 统一应用壳、页头和控件，内容随桌面工作区连续增长。
- 阅读层级清晰，常驻面板以细边框分区，临时浮层承担阴影。
- 创作与管理分区明确，编辑时使用专用全屏工作布局。

## Colors

配色以钴蓝和冷调中性色为主，数值以 frontmatter 为准。

### Primary

- **创作钴蓝**（primary）：主要按钮、文本操作、输入光标与键盘焦点；映射 --ui-brand、--ui-focus 和 --el-color-primary。
- **操作深蓝**（primary-dark）：原生主按钮的可用悬停态，以及组件库实心主按钮的悬停、键盘焦点和按下态。
- **浅蓝阶梯**（primary-light-3 至 primary-light-9）：沿用组件库已声明的色阶，为边界、禁用态和浅色提示提供同源颜色；具体控件按其实现消费。
- **标记蓝**（chip-text）：共享状态标签文字，与最浅蓝阶搭配。

### Neutral

- **石墨正文**（text）：标题、正文和高优先级内容；常规字段与次要文字分别使用 text-regular、muted、placeholder。
- **工作区浅灰**（surface）与**内容白**（white）：前者形成工作底面，后者承载页眉、表格、输入与面板。
- **区域细边**（border）、**表单描边**（field-border）、**浅分隔线**（border-lighter）：按容器和控件职责分配。
- **导航石墨**（sidebar）：侧栏和登录流程面；普通、分组、悬停、当前项分别使用对应的 sidebar-* token。
- 表格使用独立的表头、行悬停和分隔线色；原生次按钮使用轻灰悬停及较深边线。

成功、警示和危险分别使用 success、warning、danger；共享失败提示采用 failed-text 与 failed-bg。这些是语义状态色，不构成第二套品牌色。

### Named Rules

**The 操作定位 Rule.** 钴蓝用于主要动作和当前选择；侧栏当前项以石墨浅层、白字和当前页语义共同定位。

## Typography

**Display Font / Body Font:** -apple-system → BlinkMacSystemFont → Segoe UI → PingFang SC → Microsoft YaHei → sans-serif。

**Character:** 沿用桌面系统的清晰字形，通过字号、字重和间距区分层级。功能图标使用 IconPark SVG，常规图标为（19px）；品牌图标和幻灯片内容按各自语境排版。

### Hierarchy

- **Headline**：页面一级标题使用 headline；共享页头输出 h1，长标题允许换行。
- **Title / Subtitle**：区块使用 title，通用三级标题使用 subtitle；首页创作表单标题为局部（22px），对话历史标题为局部（18px）。
- **Body**：body 用于正文；表单标签、导航、表格以 label 的字号为基础，表格正文行高为（1.7）。
- **Buttons**：组件库按钮使用 button-library，原生按钮使用 button-native；二者保留已实现的字重与行高。
- **Muted / Supporting**：说明使用 muted，状态和元信息使用 supporting，表格辅助文字行高为（1.7）；面包屑、账号及元信息按（13—15px）组织。

登录主标题为（34px），侧栏中文品牌为（23px）。侧栏分组名（12px）、品牌小标（10px）与缩略图页数（12px）属于局部标识，不作为新业务正文的字号依据。

### Named Rules

**The 可读层级 Rule.** 正文使用（16px），主要操作、导航、表单和表格使用（15px）；常规辅助信息使用（13—15px）。

## Layout

桌面应用壳由可收起侧栏（232px，收起后76px）与页眉（56px）构成。页眉与主内容共享左右留白 max(32px, 3.6%)，百分比相对侧栏以外的工作区计算。普通页面上方留白（30px）、下方（40px），内容随工作区连续增长，应用最小宽度为（1100px）。

当前实现面向桌面 Chrome / Edge 最近两个稳定大版本，核对宽度（1440 / 1920 / 2560px），关键编辑与抽屉场景追加（800px）视窗高度；当前没有移动布局或移动断点。侧栏收起是桌面空间控制。

控件间隔通常为（8—12px），区域间隔为（20—24px），共享面板内距为（24px），创作表单与抽屉横向内距为（28px）。页头左右区域间隔（24px），下方间隔（26px）。资源工具栏可换行，常规筛选占（220px），搜索占（360px）；模型筛选为（200px），Embedding 为（220px），最小（180px），随空间换行。文档列表工具栏字段为（180px）。

卡片使用自动增列：文稿最小列宽（270px），最近文稿（240px），知识库（290px），模板（260px）。表格随工作区扩展，资料列表选择列使用固定（52px），正文列优先承载名称与说明。

普通会话以 minmax(0, 1.3fr) minmax(360px, 1fr) 双列、（24px）间隔组织，高度为 calc(100dvh - 56px)。历史与上下文独立滚动，输入区域最高占（70%），附件与选项内部滚动。进入编辑后改用独立全屏布局，PPTist 占主体，右侧助手宽度为 clamp(360px, 24vw, 400px)；网格行为从外围接入，不覆盖画布内部字号和主题。

### Named Rules

**The 共同留白 Rule.** 页眉与主内容共享同一个工作区留白；筛选按内容确定宽度，把宽屏空间留给结果。

## Elevation & Depth

常驻面板依靠浅灰底面、白色表面和细边框分区。共享卡片静止时没有投影；模态、菜单与抽屉通过遮罩、层级和滚动建立临时工作上下文。

### Shadow Vocabulary

- **原生资源模态**：0 18px 64px #15223430，配合 #15223466 遮罩。
- **组件库对话框与抽屉**：使用固定版本 Element Plus 的 --el-box-shadow / --el-box-shadow-dark；具体值记录在 sidecar 的 extensions.shadows。
- **输入边界**：组件库输入的 0 0 0 1px … inset 是描边，聚焦时变为主色，不作为面板阴影。

按钮状态沿用组件库（0.1s）过渡，输入描边沿用组件库（0.2s）过渡；原生按钮没有新增过渡。减少动态效果偏好会把业务界面过渡与动画时长降为（0.01ms）。

### Named Rules

**The 浮层深度 Rule.** 常驻内容使用底色与边界建立层次，临时工作界面使用对应的遮罩和浮层阴影。

## Shapes

控件与导航采用小圆角（6px），共享卡片（8px），创作工作面与部分资源容器（10px），原生资源模态（12px）。状态标签为紧凑圆角（4px）；抽屉采用直角边界，保持与视窗边缘贴合。边框通常为（1px），当前页签以（2px）下划线定位。

## Components

### Buttons

固定版本 Element Plus 是业务按钮的优先实现。默认按钮高（32px），内距（8px 15px）；large 高（40px），内距（12px 19px）。侧栏新建入口显式高（40px）。--el-component-size: 40px 不能解释为所有按钮都高40px，库按钮默认高度仍为32px。

实心主按钮默认白字钴蓝，悬停、键盘 focus-visible 和按下均为白字深蓝；前两种状态的文字对比度为（7.84:1），键盘焦点保留组件库原有的可见轮廓。该局部状态规则应用于实心变体，plain、text、link、dashed 继续采用组件库对应语义。普通按钮默认白底与常规文字，悬停为浅蓝底、钴蓝字及浅蓝边；全局 primary-light-3 色阶保持原值。

原生按钮最小高度（38px），内距（8px 14px），不是固定高度；主按钮使用白字钴蓝，可用悬停变深蓝，次按钮悬停变轻灰。业务禁用态保留原因；原生按钮以（0.5）透明度区分。行操作显式设置（8px）间隔，不依赖组件库相邻按钮外边距。

业务界面通用焦点为钴蓝（2px）外轮廓、外偏移（3px），实心主按钮的深蓝焦点背景保留这条轮廓；表格、标签与提示不能仅用颜色表达状态。

### Inputs / Fields

原生字段白底、表单描边、小圆角，最小高度（40px），内距（8px 11px），字号（15px），宽度可随父容器收缩。输入光标为钴蓝，占位字使用 placeholder，标签与控件保持清晰关联。

组件库 ElInput 消费全局（40px）组件尺寸，以内嵌描边表达默认、悬停和聚焦；ElSelect 默认包装层仍为（32px），large 为（40px）。不要把库控件与原生控件的高度强行概括为一个数值。

### Navigation

石墨侧栏中的分组菜单高（44px），行间外距（3px），左内距（14px），图标与文字间隔（12px）。默认蓝灰文字，悬停为较浅石墨，当前项为独立石墨层、白字与（500）字重，并提供 aria-current。收起后侧栏宽度切换，图标保留，页眉按钮提供展开状态。

共享页眉包含导航折叠、面包屑与账号；跳转后焦点进入主内容，键盘用户可以使用“跳到主要内容”。横向业务页签使用文字和下划线，组件库普通页签高（48px），首页创作方式页签为局部（58px）。

### Chips

共享状态标签使用浅蓝底、标记蓝文字，内距（2px 8px）、圆角（4px）、字号（13px）；失败标签切换为失败配色并明确写出状态。组件库 ElTag 按实际 size 和语义类型呈现，不能把静态状态标签改写为可点击筛选器。

### Cards / Containers

共享内容卡片白底、区域细边与（8px）圆角，内距（24px），下方间隔（20px）。文稿卡片以（16:9）缩略图和（16px）资料区组织，封面内容来自原生预览；真实空结果以明确引导和可用动作替代示例资源。

### Dialogs / Drawers

原生资源模态默认宽（760px），最大宽高保留距视窗（64px）的空间，内距（0 28px 28px），独立纵向滚动。首页资料选择宽为 min(1100px, 100vw - 100px)，展开资料管理后宽为 100vw - 100px；场景尺寸覆盖共享默认，固定标题位于嵌入页签上方。管理抽屉保留列表上下文，正文内距（0 28px 28px），顶部标题与关闭入口保持粘附，表单在内容区滚动。编辑、权限与失败状态沿用业务契约。

## Do's and Don'ts

### Do:

- **Do** 复用统一应用壳、共享页头、固定版本 Element Plus 与 IconPark。
- **Do** 让页眉与主内容共享 max(32px, 3.6%) 留白，并在1440、1920、2560px桌面宽度核对布局。
- **Do** 按真实控件类型使用32 / 40px组件库尺寸与原生38px最小按钮高度，保留可见焦点和明确状态文字。
- **Do** 让宽屏内容连续增长，按内容约束筛选宽度，保证行操作间距和主要文字可读。
- **Do** 延续固定 PPTist 的原生编辑体验，让应用规则约束外围业务接入。

### Don't:

- **Don't** 把旧应用品牌色、局部旧字面量或 PPTist 内部主题直接并入新的共享 token。
- **Don't** 用无限拉长的筛选控件、重复页头或过宽选择列挤压结果内容。
- **Don't** 用颜色独自表达选中、权限、失败或处理状态。
- **Don't** 把当前桌面侧栏收起行为写成已实现的移动适配。
