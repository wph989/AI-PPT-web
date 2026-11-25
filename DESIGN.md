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

当前实现仅面向桌面 Google Chrome，核对宽度（1440 / 1920 / 2560px），关键编辑与抽屉场景追加（800px）视窗高度；其他浏览器、手机及App展示不做适配或验收。侧栏收起是桌面空间控制。

控件间隔通常为（8—12px），区域间隔为（20—24px），共享面板内距为（24px），创作表单与抽屉横向内距为（28px）。页头左右区域间隔（24px），下方间隔（26px）。资源工具栏可换行，常规筛选占（220px），搜索占（360px）；模型筛选为（200px），Embedding 为（220px），最小（180px），随空间换行。文档列表工具栏字段为（180px）。

资源目录统一使用 ResourceGrid 自动增列，最小列宽（280px）、间距（20px）；首页最近文稿固定三列，每列最大（400px）。ResourceCard 统一正文内边距（16px）、圆角（8px）与细边框；SurfaceCard 的完整面板内边距为（24px）。表格使用 ResourceTable，随工作区扩展，资料列表选择列使用固定（52px），正文列优先承载名称与说明；直接相邻的多个操作按钮统一间距（8px）并允许换行。游标分页与追加读取分别使用 CursorPager 和 LoadMoreButton。

文稿搜索组使用明确的弹性宽度，宽度足够时输入、搜索、刷新和显示方式保持同一工具栏；空间不足时由外层工具栏换行，保留输入及动作的可用尺寸。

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

模板库高级筛选按需展开：1440 桌面采用三列两行，1800px 及以上采用六列同行。条件包含用途、比例、风格、所有者、状态与目录版本号；应用后显示明确状态，清除和修改条件回第一页，卡片／列表切换保留条件。用途和风格由用户填写并在资源卡片／表格中显示，目录信息在原版本页管理区域保存；未知结果先核对，冲突保留输入并展示最新信息。

下载记录使用独立列表页，共用 PageHeader、ResourceTable 与 CursorPager。搜索输入为（360px），其余空间留给文件结果；发布时间降序、逐行直接下载。文件名和文稿名最多显示两行，完整内容保留于悬停说明；当前／历史保存版本以清晰文字表达。进入标题与返回原文稿页均交接键盘焦点。

### Dialogs / Drawers

原生资源模态默认宽（760px），最大宽高保留距视窗（64px）的空间，内距（0 28px 28px），独立纵向滚动。首页资料选择宽为 min(1100px, 100vw - 100px)，展开资料管理后宽为 100vw - 100px；场景尺寸覆盖共享默认，固定标题位于嵌入页签上方。管理抽屉保留列表上下文，正文内距（0 28px 28px），顶部标题与关闭入口保持粘附，表单在内容区滚动。编辑、权限与失败状态沿用业务契约。

## Do's and Don'ts

### Do:

- **Do** 复用统一应用壳、共享页头、固定版本 Element Plus 与 IconPark。
- **Do** 让页眉与主内容共享 max(32px, 3.6%) 留白，并在1440、1920、2560px桌面宽度核对布局。
- **Do** 按真实控件类型使用32 / 40px组件库尺寸与原生38px最小按钮高度，保留可见焦点和明确状态文字。
- **Do** 让宽屏内容连续增长，按内容约束筛选宽度，保证行操作间距和主要文字可读。
- **Do** 延续固定 PPTist 的原生编辑体验，让应用规则约束外围业务接入。
- **Do** 将导出固定版本、上传核验和最终发布呈现为准备状态，并自动读取同一请求；就绪后交接下一阶段，超时保留核对入口，关闭或撤权后停止。

### Don't:

- **Don't** 把旧应用品牌色、局部旧字面量或 PPTist 内部主题直接并入新的共享 token。
- **Don't** 用无限拉长的筛选控件、重复页头或过宽选择列挤压结果内容。
- **Don't** 用颜色独自表达选中、权限、失败或处理状态。
- **Don't** 把当前桌面侧栏收起行为写成已实现的移动适配。

## P05 页面结构提案确认

AI 删除页先展示原页编号、删除范围、前后页数和保留顺序；全稿重排展示新的顺序及对应原页编号。原生画面采用并列网格，最小列宽 240px、区域最大宽 1080px、间距 20px，避免宽屏中单张预览占满会话高度。删除页用明确文字标记，并提供原备注及来源绑定位置。整组画面完成字体／图片加载后开放一次确认，版本或画面变化要求重读，未知应用继续核对原操作。

## P05 受控撤销与重做

沿用开始功能区和PPTist快捷键的唯一历史入口。未确认本地动作使用本次工作台快照，已确认手动／AI动作通过范围逆操作提交。一次AI应用一次撤销，生成页不抢占顺序；目标或依赖变化时显示具体拒绝原因。未知结果保留原请求并暂停画布，保存入口核对原回执，刷新后仍使用原操作身份。后台画面更新保持正在查看的页面，删除当前页时保留邻近位置；三档桌面持续呈现历史按钮、画布和会话输入。

## P05 自动保存反馈

停止输入3秒或持续输入10秒后自动提交已落盘编辑，保存不抢占文字焦点、关闭对象选区或冻结画布。页头及状态栏呈现“保存中”“已保存”和“保存失败”；失败保留草稿及原请求，从同一保存入口核对后继续。自动确认会清除上一次手动保存提示，避免旧反馈遮挡正在编辑的画布。完整历史按受控节点展示，普通输入不逐键产生版本。

## P05 对象排列与保护

排列页签沿用原生层级、普通锁定及解锁操作，层级按钮根据单对象选区和上下边界禁用。本页解锁菜单复用Element Plus，列出可辨对象名称与品牌保护文字，名称与保护标签间距8px、图标与按钮文字间距6px；临时浮层附着于当前dialog或body。Enter执行后回到画布，Escape关闭并恢复触发按钮；画布region提供可见焦点，方向键和原生快捷键继续作用于当前选区。

云端撤销／重做的确认与画布刷新属于同一用户操作，最新正文完成字体／图片和视图投影后再允许继续编辑；等待或失败状态沿保存入口显示并核对原回执。刷新时的核对状态与最终“已保存”状态分别检查，保留当前页、备注和会话输入。

2026-11-14本轮UI验收按用户确认使用桌面Chrome，核对1440／1920／2560×1000与编辑器1440×800，不安排客户端App测试。

## P05 原生形状库

预设形状入口和150个选择项使用真实按钮，中文名称写入原生数据源。弹层沿用Popover，8列布局、40px选择区、24px图形、13px分类标题，最大高度520px并随窗口约束；分类使用文字层级。Enter／Space打开或选择，方向键及Home／End浏览，Escape关闭回入口，选择后回画布。实际路径和已登记调节值一起保存，刷新后继续使用原生圆角等调节柄。桌面Chrome四档弹层与最终保存状态均已查看。

## P05 普通组合与取消组合

排列页签提供常驻组合／取消组合按钮，沿用原生group／ungroup图标、明确动作文字和Ctrl+G／Ctrl+Shift+G提示。完整选区与锁定状态决定启用，执行后回画布；取消组合展开完整成员，解锁后立即操作或新建后立即组合可在同批保存完成。组与成员保留稳定身份，刷新、整体移动、锁定及云端历史持续衔接。1440／1920／2560×1000及1440×800的工具区无横向溢出。

## P05 路径与自由绘制

形状菜单中的路径绘制与自由绘制复用原生PPTist工具。路径弹窗显示标题、取消与插入形状；可用控件循环接收键盘焦点，Esc返回入口，插入后返回画布。正方形绘图区最大500px，短窗口按高度缩小，参数区滚动并保留底部确认入口。路径代码使用原生等宽字体，坐标网格与控制点保持原生蓝色。

自由绘制采用信息说明，空笔迹和重复点保留继续绘制的机会；Enter完成，Esc／右键取消，鼠标释放与卸载清理当前监听。水平／竖直笔迹保持有效几何；工具关闭保留保存和网络错误。桌面Chrome三档宽度及1440×800的真实保存画面已核对。

## P05 原生表格

功能区表格按钮打开280px宽的10×10网格；单元格约24px、间隔4px、圆角2px，覆盖业务按钮最小高度，避免右侧被裁切。标签15px、说明13px；自定义尺寸按需展开，明确行数/列数和1—20整数范围。方向键浏览、Enter插入、Escape返回入口；选定后回画布。弹层延续PPTist的主题操作色，正文和边框消费应用中性色。

表格内使用原生选择与属性面板；Shift+F10或右键打开单元格菜单，方向键进入子菜单，Enter执行，Escape恢复焦点。表头根据填充选择可读文字颜色；大表格初始装入当前画布。背景条纹落到实际合成色，刷新和叠放保持原样。

### 表格属性

P05的对象属性直接复用原生表格面板，开放字体、字号、文字/填充颜色、强调、对齐、边框及行列操作。面板明确当前选区；未选择单元格时应用到整表。保存回执、撤销和切换表格后重新读取按钮状态。

主题配色使用“应用主题到整表”的显式动作，标题行、汇总行和首尾列作为应用选项；保存实际单元格颜色并选择可读文字色。颜色输入和菜单支持键盘进入、Escape关闭和焦点返回，边框样式沿用具备键盘浏览能力的选择器。四档桌面保持独立属性滚动区，底部应用动作可达。

## P35 供应商操作

供应商行操作统一使用“测试”“拉取模型”。拉取入口直接打开供应商面板并读取一次；状态显示正在拉取、已拉取数量或具体失败原因，提供重新拉取与分页加载。模型复选框和名称同行，名称与标识相同不重复展示；列表独立滚动，筛选作用于已拉取模型。选择后的种类、模式及能力沿原有受控导入流程确认，关闭面板恢复触发按钮焦点。正常拉取面板不显示配置草稿恢复操作。

本批表格属性和供应商面板按桌面Chrome四档原图核对，保持既有应用布局、排版和中性色体系。

### 线条属性

对象窗格沿用原生线条样式，类型以具名按钮及按下状态呈现，颜色、宽度、端点与阴影集中编辑。插入和换型保持可见弯折，交换曲线方向保持路径形状；绑定连接线只开放外观。颜色支持键盘输入、Escape关闭并恢复焦点，阴影复选框及数值输入可用键盘精确设置。四档桌面保持独立滚动，刷新后显示简洁数值，保持当前文稿与原对象身份。

### 图片属性

对象面板沿用原生图片预览、翻转、裁剪、外观和底部替换／重置。矩形比例菜单进入真实按钮，自由裁剪先接收焦点，方向键移动、Shift方向键调整大小、Enter确认、Esc取消；辅助说明13px、比例文字15px。零宽描边显示未启用，开启阴影给出可见默认值，单位换算不显示长小数。替换进入同一画布的资料页签并聚焦关键词，重置保留原图与替代文本。桌面Chrome四档原图已逐张核对，短窗口底部动作通过独立滚动到达。

### 图表数据与属性

原生八类图表以具名按钮插入，数据网格支持键盘和粘贴扩展，项目数与数据列数标签保持同行。样式复用原生配色、坐标／文字、网格、堆叠和平滑；颜色Escape关闭后焦点回到入口，已关闭动画不重新开层。四档桌面保持独立属性滚动区和可达确认动作；刷新及撤销重做保留真实保存状态。

### 本地登录与用户管理

登录页沿现有左右布局提供账号密码表单及组织登录入口。系统账号表格共用身份、启停和角色，增加创建本地账号与本地登录设置。设置使用620px上限Drawer，字段纵向标签与复选框同行文字分别组织；15px标签、16px输入、14px说明，短窗口动作可滚动到达。

密码提交后清空，不进浏览器草稿。读取失败可重读；凭据冲突先核对；创建结果未知时保留同一内存请求，关闭／Escape不能丢失核对内容。创建后通过原分配角色授予权限，已有账号设置保留其业务身份。四档桌面功能、真实生命周期与视觉分别核对。

## P05 对话创作

输入区以自然语言要求为主操作，移除目标和创作方式选择器。知识库入口就近显示已选数量，460px抽屉复用来源规则，表单文字15px、输入高度40px；保存和关闭交还原按钮焦点。Enter发送、Shift+Enter换行，输入法确认保持原输入。

消息发送后立即显示本地内容与发送状态，公开回复增量、工具活动和最终结果保留在同一对话。断线保留收到的文字并恢复订阅，结果未知核对原请求；来源保存未知时先核对再发送。布局保持现有侧栏、画布、会话与独立滚动，桌面短窗口能到达输入和抽屉操作。

## P35 创作 Agent 与配置精简

功能绑定沿用左侧导航和右侧编辑工作区，五项配置为创作 Agent、内容检查、资料理解、向量化与重排。五项全部可见，导航只保留刷新和选择。创作 Agent 统一配置模型候选和调用上限；候选的顺序、重试信息与不可用原因直接呈现，删除重复请求预览和重复生效提示。

已保存配置可直接切换，编辑面板只在有草稿时提供“放弃未保存更改”；保存值对照仅在有草稿或未知结果时显示，候选行始终说明可用性。未知保存期间禁用放弃与范围切换，核对成功交还焦点。平台策略范围使用静态文字，个人／团队保留实际选择。Agent预算仅展示有运行消费者的字段；新建与导入模型不提供尚无业务消费者的生图选项，历史模型继续维护。

助手仅调用工具时，由独立进度区域反馈，不生成空正文消息框。后续正文到达后沿同一消息身份显示，提案状态保留；历史跟随末尾依据可见消息，避免空工具回合打断阅读。

## P05 对象属性面板

空选区显示选择指引与Shift多选说明，单选标题显示对象类型，多选显示实际数量；标题17px、说明15px、辅助提示13px、工具按钮15px。保持现有浅色面板和细线分区，原画布布局与控件继续复用。

选择变化时进入可用工具页，仍可用的位置页保留用户选择。锁定后退出不可用样式页，标题下说明解锁入口，属性区阻止交互。方向键与Home／End跳过禁用项，焦点轮廓向内收3px；属性按钮获得焦点后仍可用Shift／Ctrl点击画布加选对象。验证对象为本项目实现的UI状态、操作组织及焦点交接。

## P05 业务入口

AI 创作、模板和图片检索共用业务工作区；固定 PPTist 专注桌面编辑与放映。移除上游演示 AI 弹窗、AI 写作、在线图库及缩略图旁的演示模板箭头，保留添加幻灯片、文件上传与原生样式操作。

产品页头和办公功能区直接承载入口，删除一直隐藏的原生EditorHeader，以及只由它打开的类型标注、快捷键说明和JSON文件导入。PPTX导入和模板原件读取继续使用现有原生实现，旧加密PPTIST文件读取已移除；实际快捷键处理保留。全屏统一使用桌面Chrome标准API和事件，编辑内容区直接占满宿主高度。

文稿导出使用已保存的确切版本，经正式PPTX入口生成、下载及上传；本地PPTX工作区和模板继续消费同一转换实现。原生五格式导出弹窗及专属打印、图片、JSON和PPTIST导出不再挂载，Ctrl+P由宿主处理，Ctrl+S接业务保存。页面和模板预览继续生成图片，业务抽屉统一使用现有组件库控件。

复制与剪切被浏览器拒绝时显示原因并保留原内容。剪切只在复制成功且原内容未变化时删除原目标；等待期间切换选区不影响新选区，改字或重开文稿保留当前内容。快速复制使用同一次确认写入的数据，不再请求读取权限。

等待剪贴板期间进入只读或失去编辑权限，完成后保留原对象和页面，不执行粘贴或重新聚焦画布。模型目录切回“全部类型”时清空已隐藏的Embedding输入条件，其他筛选保持。

展开对话、壳层导航和浏览器后退共用编辑器关闭判断，等待保存完成后退出；编辑模块尚未挂载时可直接返回对话。关闭后沿统一状态监听恢复入口焦点。

文字编辑与导入保留连续空格和显式换行，自然换行沿用同一排版语义。没有制表符的文本忽略默认制表间距；真实制表符和无法表达的空白规则在导入时说明原因。曲线路径保留共线控制点，保存和重开后仍可编辑所选线段类型。

收藏／归档处理期间失去管理权限，原请求结束后关闭操作并恢复入口焦点，其他文稿菜单可继续使用。已经显示错误窗口时撤权直接退出；未知结果在权限保持时继续提供核对入口。

## P01／P10 操作精简

侧栏新建入口展开创建菜单，AI、空白、导入和模板直接进入各自流程；需要名称或固定版本的创建表单继续承载实际输入。菜单支持键盘操作、Escape收起和稳定入口焦点返回，导入完成或关闭回到本次文件选择入口。

首页、侧栏和文稿列表共用一个文件选择器，列表导入使用可聚焦的按钮；只读账号可本地打开和导出PPTX，云端创建继续按实际权限控制。关闭本地文稿回到本次导入按钮，取消选择清理入口引用。

资料勾选即时更新，窗口只保留页头“完成选择”，长内容滚动和短窗口下仍可达；上传或请求待核对期间锁定完成按钮与Escape。文稿收藏、归档及其撤销选择后直接保存，状态请求期间阻止重复操作；读取失败、版本冲突或未知结果时提供核对窗口。

## P01／P05／P35 剩余操作精简

首页主题入口命名为“进入创作”，创建文稿并交接主题和资料草稿；会话发送提交当前确认的要求。交接数据只保留实际读取的字段。

模型目录默认展示种类、启用和可用状态；Embedding输入类型仅选择向量模型后出现，切换其他种类清空该条件。创建者关系收进可键盘展开的“更多筛选”，收起后保留已应用标记；服务端筛选与分页保持同一请求范围。

简报与大纲常态展示业务内容，读取最新与简报修订只在编辑、核对或读取失败时显示。大纲说明只保留实际结果与编辑操作，冲突及未知保存继续沿原正文和修订核对，入口移除时焦点回面板标题。
