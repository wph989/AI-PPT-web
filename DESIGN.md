---
name: '页序 PAGECRAFT'
description: '以内容和操作为中心的蓝白演示文稿创作工作区'
colors:
  brand: '#3157d5'
  brand-hover: '#2649bd'
  text: '#172949'
  muted: '#52647d'
  border: '#e5e9f1'
  field-border: '#ccd5e3'
  surface: '#f4f6fa'
  white: '#ffffff'
  selected-bg: '#eaf0ff'
  chip-bg: '#eef3ff'
  hover-bg: '#f9faff'
  failed-text: '#ad3f32'
  failed-bg: '#fff0ed'
  applied-text: '#17613a'
  applied-bg: '#e5f5eb'
typography:
  headline:
    fontFamily: "'Microsoft YaHei', 'PingFang SC', sans-serif"
    fontSize: '32px'
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: '-0.5px'
  title:
    fontFamily: "'Microsoft YaHei', 'PingFang SC', sans-serif"
    fontSize: '21px'
    fontWeight: 700
    lineHeight: 1.5
  body:
    fontFamily: "'Microsoft YaHei', 'PingFang SC', sans-serif"
    fontSize: '16px'
    fontWeight: 400
    lineHeight: 1.6
  action:
    fontFamily: "'Microsoft YaHei', 'PingFang SC', sans-serif"
    fontSize: '15px'
    fontWeight: 400
    lineHeight: 1.5
  muted:
    fontFamily: "'Microsoft YaHei', 'PingFang SC', sans-serif"
    fontSize: '15px'
    fontWeight: 400
    lineHeight: 1.7
  supporting:
    fontFamily: "'Microsoft YaHei', 'PingFang SC', sans-serif"
    fontSize: '13px'
    fontWeight: 400
    lineHeight: 1.6
rounded:
  compact: '5px'
  field: '6px'
  button: '7px'
  inline: '8px'
  resource: '10px'
  card: '12px'
spacing:
  unit: '8px'
  small: '12px'
  base: '16px'
  section: '20px'
  panel: '24px'
  page: '32px'
  footer: '40px'
components:
  button-primary:
    backgroundColor: '{colors.brand}'
    textColor: '{colors.white}'
    typography: '{typography.action}'
    rounded: '{rounded.button}'
    padding: '8px 15px'
    height: '44px'
  button-primary-hover:
    backgroundColor: '{colors.brand-hover}'
  button-secondary:
    backgroundColor: '{colors.white}'
    textColor: '{colors.text}'
    typography: '{typography.action}'
    rounded: '{rounded.button}'
    padding: '8px 15px'
    height: '44px'
  button-text:
    backgroundColor: 'transparent'
    textColor: '{colors.brand}'
    typography: '{typography.action}'
    padding: '0'
    height: '28px'
  input:
    backgroundColor: '{colors.white}'
    rounded: '{rounded.field}'
    typography: '{typography.body}'
    padding: '9px 12px'
    width: '100%'
  navigation-current:
    backgroundColor: '{colors.selected-bg}'
    textColor: '{colors.brand}'
    rounded: '{rounded.button}'
    padding: '10px 12px'
    height: '44px'
  chip:
    backgroundColor: '{colors.chip-bg}'
    textColor: '{colors.brand}'
    rounded: '{rounded.compact}'
    padding: '3px 8px'
  card:
    backgroundColor: '{colors.white}'
    textColor: '{colors.text}'
    rounded: '{rounded.card}'
    padding: '24px'
  workflow-tab-current:
    backgroundColor: 'transparent'
    textColor: '{colors.brand}'
    typography: '{typography.action}'
    padding: '10px 0 14px'
---

# Design System: 页序 PAGECRAFT

## Overview

**Creative North Star: "专注创作台"**

页序把资料、会话和演示文稿放在同一个办公工作区。蓝色定位主要操作与当前选择，白色承载内容，浅色工作区和细分隔线建立区域关系。页面优先展示当前任务和操作入口，说明随上下文出现。

界面使用清晰的中文系统字体和适合长时间工作的中等密度。侧栏与面包屑提供稳定方向；对话历史、输入区和文稿上下文各有位置。在线编辑延续固定版本 PPTist 的原生组件与画布行为。

**Key Characteristics:**

- 蓝白办公配色，以品牌蓝标识主要操作和当前选择。
- 分组导航、统一页眉与流动留白构成稳定工作区。
- 正文与操作文字清晰可读，辅助信息通过层级收敛。
- 内容区域以浅底、白面板和细边框分隔，浮层承担遮罩与阴影。
- 长会话保留可达输入区，在线编辑连续接入原生 PPTist。

## Colors

配色以品牌蓝和冷色中性层为主，状态色只承担明确的业务含义；数值以 frontmatter 为准。

### Primary

- **创作蓝**（`brand`）：主要按钮、导航当前项、文本操作、键盘焦点和输入光标。
- **操作深蓝**（`brand-hover`）：可用主要按钮的悬停反馈。
- **选中浅蓝**（`selected-bg`）：侧栏当前项与工作区头像背景。
- **标记浅蓝**（`chip-bg`）：普通状态标签与轻量选择提示。

### Neutral

- **深墨正文**（`text`）：页面标题、正文和重要数值。
- **蓝灰说明**（`muted`）：标签、次要导航、说明和元数据。
- **工作区浅灰**（`surface`）：应用底面及普通会话消息。
- **内容白**（`white`）：侧栏、页眉、输入和内容面板。
- **区域细边**（`border`）：导航、页眉、工具条和内容分区。
- **表单描边**（`field-border`）：输入框和选择器的边界。
- **悬停近白**（`hover-bg`）：普通按钮的轻量反馈。

失败使用 `failed-text` 与 `failed-bg`；已采用提案使用 `applied-text` 与 `applied-bg`。状态同时给出文字，图标只作补充。

### Named Rules

**The 蓝色定位 Rule.** 常规工作区中的品牌蓝指向可执行动作和当前选择；登录介绍面板沿用已实现的大面积品牌蓝。

## Typography

**Display Font:** 与正文一致，沿用现有中文字体栈。
**Body Font:** Microsoft YaHei → PingFang SC → sans-serif。
**Label/Mono Font:** 标签沿用正文；身份配置和 AI 日志中的技术片段使用已实现的 Consolas → monospace。

**Character:** 中文优先，借字号、字重与段落间距建立层级。品牌字标保留页序 / PAGECRAFT 的现有排布，功能图标使用描边 SVG。

### Hierarchy

- **Headline**：对应 `headline`，用于页面一级标题；工作台局部字距为 `-0.03em`。
- **Title**：对应 `title`，用于区块标题；三级标题使用正文大小并加粗。会话历史和创作输入标题采用已实现的中间级（18px）。
- **Body**：对应 `body`，用于正文与默认输入内容；多行说明保留自然换行。
- **Action**：对应 `action`，用于主要操作、导航、表单标签和表格；表格正文行高为（1.7）。
- **Muted / Supporting**：说明文字以 `muted` 为常用值，时间、分组名和紧凑元数据使用 `supporting`；辅助层级范围为（13—15px）。

登录主标题（36px）与蓝色面板标题（26px）保留各自语境；品牌小标和幻灯片内容按其实际用途排版。

### Named Rules

**The 可读层级 Rule.** 正文维持（16px），主要操作、导航、表单和表格维持（15px）；辅助文字以（13px）为下限。

## Layout

桌面壳层采用固定侧栏（216px）与页眉（70px）。主内容向右偏移侧栏宽度，页眉和页面使用同一个留白表达式：`max(32px, 5%)`。内容随可用工作区连续增长；常规页面上方留白（32px）、下方（40px）。应用当前最小宽度为（1100px），当前布局基准为桌面（1440、1920、2560px）。

间距以（8px）为基础，常见控件间隔（8—12px）、区域间隔（16—24px）、面板内距（20—24px）。工具条可换行；筛选范围通常限制在（220px），搜索区域通常为（420px）。资源卡片按可用宽度自动增列：模板和知识库最小列宽（260px），文稿最小列宽（300px）。知识库目录采用（220px）左区与剩余内容并排。

普通会话使用 `minmax(0, 1fr) minmax(340px, 32%)` 双列及（24px）间隔，高度为 `calc(100dvh - 70px)`。历史区和文稿上下文独立滚动；输入面板最多占可用高度（70%），附件和选项在面板内部独立滚动，正文输入与发送行不收缩并保持可达。长文稿名最多显示两行，完整名称由标题提示和可访问文本保留。进入编辑后使用全屏专用布局，右侧上下文宽度为 `clamp(360px, 24vw, 400px)`，PPTist 画布获得主体空间。

登录使用居中双列（1100px）容器、（80px）间隔与内距；蓝色信息面板按内容撑开，最小高度（340px）。平台队列设置在桌面断点（1440px）启用分区导航与内容并排。布局规则在断点以外继续依靠弹性、自动增列和换行。

## Elevation & Depth

常驻内容面板使用白底、细边框和背景色差建立深度。阴影集中在临时浮层：居中模态配遮罩，侧面板保留原列表上下文，文稿操作菜单浮于卡片之上。

### Shadow Vocabulary

- **资源模态**（`0 24px 70px #17294926`）：模板、知识库和其他资源对话框；遮罩为 `#17294955`。
- **管理侧面板**（`0 12px 48px #17294926`）：身份管理编辑面板。
- **卡片操作菜单**（`0 8px 24px #17294918`）：文稿卡片的临时菜单。

### Named Rules

**The 浮层深度 Rule.** 常驻面板依靠底色和边界分区；临时菜单、模态和侧面板使用对应层级的阴影。

## Shapes

轮廓以细边框和适度圆角为主。`button` 用于按钮，`field` 用于输入，`compact` 用于紧凑标签与表格动作，`inline` 用于行内提示和消息，`resource` 用于资源容器，`card` 用于通用面板与对话框。

创作输入外框保留（14px）圆角，登录品牌面板保留（16px）；提案状态使用胶囊轮廓。分区标签使用平直下划线，编辑器内嵌容器按原生布局使用直角。

## Components

### Buttons

主操作以实心品牌蓝建立明确落点，次操作以白底描边保持可见。

- **Shape:** 使用 `button` 圆角，默认最小高度（44px），内距见对应组件 token。
- **Primary:** 品牌蓝底、白字；可用状态悬停转为操作深蓝。
- **Secondary / Text:** 普通按钮白底细边；文字动作透明底、品牌蓝，常见最小高度（28px）。表格与上下文紧凑按钮保持（32—34px）高度。
- **Hover / Focus:** 背景、边框和文字以（160ms ease-out）变化；键盘焦点为品牌蓝（3px）轮廓，外偏移（3px）。
- **Disabled:** 普通按钮透明度为（0.5），光标明确禁用；禁用原因通过相邻说明或提示表达。

### Chips

轻底色加语义文字，适合短状态。

- **Style:** 普通标签使用 `chip`；失败沿用失败色对，提案已采用沿用已采用色对。
- **State:** 当前选择同时采用语义属性和样式；状态标签以文字表达具体状态。

### Cards / Containers

白色平面容器容纳同一任务的内容。

- **Corner Style / Internal Padding:** 通用面板使用 `card`；资源卡片可使用 `resource` 圆角与（20px）内距。
- **Border:** 通用面板和文稿卡片使用（1px）`#e1e7ef` 边框；资源模块保留已实现的相邻蓝灰描边。
- **Shadow Strategy:** 沿用浮层深度规则，卡片内菜单独立抬升。
- **Data:** 表格默认左对齐，数字使用等宽数字，单元格内距（12px）；加载、空结果和失败反馈保留可见文字。

### Inputs / Fields

白底细边，清晰呈现用户当前输入。

- **Style:** 使用 `input` token 与表单描边；实际输入文字沿用 `#26384d`，占位文字为 `#62728a`。
- **Focus:** 使用与按钮一致的键盘焦点；光标使用品牌蓝。
- **Behavior:** 文本域保留纵向调整；首页创作输入最小高度（112px），会话输入最小高度（88px）。可见标签或可访问名称持续标识字段。
- **Error / Disabled:** 错误消息以文本和浅红提示区呈现；业务状态决定禁用与解释。

### Navigation

侧栏按创作、资源、管理分组。常规项为蓝灰文字，当前项为选中浅蓝底、品牌蓝字和半粗字重；图标为内联 SVG。页眉以面包屑标识当前位置。分区导航沿用品牌蓝下划线和当前页语义；工作流标签为（2px）下划线，部分资源标签保留（3px）。

### Conversation Workspace

文稿目录、最近文稿、新建、导入完成和任务入口默认进入在线编辑工作区，AI 助手位于右侧；编辑器左上角返回文稿列表。完整对话与资料作为右侧固定页签栏中的显式展开视图，切换前沿用编辑器的草稿落盘门禁；没有编辑权限时保留已授权的会话能力。

入口并行准备编辑模块、文稿与聊天记录；首份授权正文直接交接给编辑器，聊天分页不阻塞画布。模块准备、正文/本地草稿恢复和加载失败分别提供主区反馈，失败时可重试或返回列表。字体与图片同时读取并保留各自的授权、摘要核对及释放逻辑。

页面草稿的 PNG 预览在资料容器获得有效尺寸后自动生成；从隐藏页签切回资料或展开对话时立即响应尺寸变化，避免等待接口轮询重试。

会话历史与固定可达的输入区共处同一白色面板，以细线分隔。普通消息为工作区浅灰，用户消息为 `#eef2ff`；角色、时间与内容层次清晰。初次进入定位最新消息；在末尾阅读时跟随新回复，在历史位置阅读时显示“有新消息 · 查看最新”，保留原阅读位置。返回最新消息后焦点交还消息区，可继续用键盘滚动；切换编辑页签保留阅读位置。右侧文稿上下文独立滚动，资料按分区定位；进入编辑时保留会话草稿，并将画布及对象工具交给固定版本 PPTist 的原生组件。

消息区与附件选项内的控件使用内收焦点轮廓（外偏移 `-3px`），避免被滚动容器裁切；键盘滚动预留（6px），边缘控件获得焦点时保持完整可见。

### Dialogs / Notices

资源对话框居中，最大高度为 `calc(100vh - 96px)`，标题区吸顶。内容超长时在对话框内部滚动，保留关闭入口。普通通知采用浅蓝底、细描边、`inline` 圆角与（12px 16px）内距。

## Do's and Don'ts

### Do:

- **Do** 保留页序 / PAGECRAFT 品牌和蓝白办公配色，按动作、当前选择和状态分配强调色。
- **Do** 让页眉与主内容共享 `max(32px, 5%)` 留白，在 1440、1920、2560px 桌面宽度核对密度与横向溢出。
- **Do** 沿用正文16px、操作15px、辅助13—15px层级，并提供可见键盘焦点与文字状态。
- **Do** 保持长会话输入可达、上下文独立滚动，使用固定版本 PPTist 的原生组件连续完成编辑。

### Don't:

- **Don't** 用固定内容限宽、贴边铺满或拉长筛选控件替代工作区的流动留白与明确分区。
- **Don't** 用标题上方的装饰标签制造重复层级，或以固定比例裁切登录信息面板的正文。
- **Don't** 用颜色单独表达权限、选中、失败和已采用等状态。
- **Don't** 为新页面引入另一套字体、图标字体或重复实现 PPTist 已有的编辑控件。
