# 共享界面原语与布局容器约定

## 设计 Token 与基础样式入口

- `src/styles/app.css`：全应用唯一设计 Token 真源（Tailwind CSS v4 `@theme inline`、`--background`、`--primary`、`--status-*` 与 `--workspace-gutter`）及 `@layer base` / `.skip-link` / `prefers-reduced-motion` 全局基础规则。
- `src/components/ui/`：基于 Reka UI + Tailwind CSS v4 + `@lucide/vue` 构建的标准界面原语（`Button`、`Input`、`Textarea`、`Select`、`MultiSelect`、`Checkbox`、`CheckboxGroup`、`FormField`、`Dialog`、`Sheet`、`DropdownMenu`、`Tabs`、`Accordion`、`Table*`、`Alert`、`Badge`、`Card` 等）。

## 核心基础设施（`src/modules/core/`）

- `router.ts`：在 `shared/page-location.ts` 之上补充页面离开守卫（`registerBeforeLeave` / `canLeaveRoute`）与滚动记忆。

## 业务模块边界

- `src/modules/<domain>/` 按业务领域拥有页面、领域组件、状态组合函数、协议适配和相邻测试。领域组件调用本领域的组合函数，不直接读取其他领域的内部实现。
- `src/modules/shared/` 只放两个及以上领域确实共用的无业务归属能力；新抽象先由实际调用方驱动，不预建空泛的通用层。
- `src/modules/ui/` 负责应用外壳、页面布局和跨页面交互模式；`src/components/ui/` 负责可组合的基础控件。基础控件不承担路由、权限判断、API 请求或领域文案。
- `src/modules/i18n/` 维护共用语言状态及基础词条；业务词典放在所属领域的 `messages.ts`，随页面加载。页面使用本领域的 `translate()` 或 `useLocale()`，禁止自行读取语言存储或分散判断语言。较大的词典按 `locales/zh-CN.ts`、`locales/en-US.ts` 拆分，保持类型校验。
- `src/components/` 与 `src/views/` 保留固定版 PPTist 编辑器实现；新业务页面不把业务逻辑或控件继续放入这两个上游目录。
- `src/App.vue` 只负责登录/已登录分流、根级生命周期和业务页面组合；页面状态及请求流程归属对应领域模块。

依赖方向保持为 `components/ui → modules/ui → modules/<domain> → App.vue`；基础控件可依赖无业务状态的 `modules/i18n` 读取通用界面文案。`modules/shared`、`modules/core` 和 `modules/i18n` 不依赖业务页面；跨领域交互由根级组合、公开类型或明确的事件接口连接。

## 组件约定

- 新增或重构的标准按钮、输入框、下拉、复选框、弹层、状态提示和空状态使用 `src/components/ui/` 对应控件；浏览器专属输入与语义确有差异的导航控件保留原生标签。
- `Button` 统一承载动作语义与尺寸；`Input`、`Textarea`、`Select`、`MultiSelect` 统一承载字段控件；表单字段使用 `FormField` 组织标签、说明、校验错误和辅助技术关联。
- 基础控件使用显式 props / emits 与具名插槽，保持无领域状态；复合业务流程通过领域组合函数承载。
- 复合字段将未声明的原生属性和事件透传至实际输入框、复选框或下拉触发器，不能留在装饰容器；`Input`、`Checkbox` 的 `class` / `style` 继续控制外层布局。`Checkbox` 自带标签，调用方不再包裹第二层 `label`。
- `Textarea` 的自动高度使用 `field-sizing: content`，固定横向宽度、以当前行高约束最小和最大块尺寸，超长内容在控件内滚动；不支持该属性的旧版 Chrome 保留 `rows` 和原生滚动。普通文本域仍可手动调整高度。
- 弹层的 `closeDisabled` 同时约束关闭按钮、Escape 与外部点击，业务层继续维护未知请求核对规则；抽屉标题可程序化聚焦但不占用 Tab 顺序。
- 异步页面分别呈现加载、空结果、无权限、失败和未开放状态。共享模式只统一呈现结构，业务模块决定状态内容和可执行动作。
- 列表使用 `SearchField`。单关键词查询通过 `submitLabel` 在框内提交，复杂筛选由外层表单一次提交，即时筛选使用输入事件。无匹配时复用清除条件的处理函数，恢复输入焦点。首次创建或导入沿用页头动作的授权和弹层返回规则。
- 面向用户的静态文案、可访问名称、文档标题及日期数字格式都随当前语言变化；API 枚举、协议字段、URL 和持久化值保持稳定，不参与界面翻译。
- 动态句子使用带插值的完整词条，不拼接数量词；配置选项使用 `computed` 或 getter，避免在初始化时固定语言。切换语言不得重建编辑草稿。词典测试检查每种语言内部的重复键、中英键集和插值一致性。
- 共享组件行为由组件或模块单元测试覆盖；路由、焦点及真实业务交接由现有端到端测试验证。

## 视觉与代码格式

- `src/styles/app.css` 是颜色、状态、圆角、字体层级和工作区留白的唯一 token 来源。业务组件使用语义 token 和 Tailwind 标准间距，不复制颜色值或同义设计常量；确有独立测量依据的布局值才使用 arbitrary value。
- 桌面正文为 16px，主要控件、标签、表格正文和导航为 15px，辅助信息为 13–15px。共享输入和选择控件默认高度 40px，小型控件只通过已有 `sm` 尺寸表达。
- 动效使用 `--motion-fast`／`--motion-standard`／`--motion-panel`／`--motion-view` 和 `--ease-apple`。空间移动仅在系统允许时启用；减少动效保留状态、颜色与焦点，异步完成不依赖动画计时。消息与提案只对首次到达或已确认结果反馈，流式增量不重复入场。
- 编辑器侧栏展开时由三个侧栏页签选择内容，顶部只保留面板开关。正常保存集中在标题旁，异常和待核对独立呈现；创建历史版本仍为独立动作。
- 编辑器位于共享应用顶栏下方，使用 `--app-topbar-height` 计算可用高度；品牌、主导航及账号入口始终可达，导航和退出沿原保存保护离开。
- 退出遇到未确认草稿时默认引导保存，同时提供说明数据丢失范围的“放弃草稿并退出”。初始焦点放在安全操作上；登出确认前及请求失败时保留草稿，提交期间锁定所有关闭入口，成功后沿账号清理流程移除。
- 按钮、字段、卡片、状态和弹层使用共享组件变体；页面通过 `class` 调整布局，不重写控件状态色、字号和交互态。
- 全部源码使用 UTF-8、2 空格缩进、单引号、无分号、尾随逗号按 Prettier 配置。修改后运行 `pnpm format`，提交前运行 `pnpm format:check`、`pnpm lint` 和 `pnpm typecheck`。

## 共享界面模式（`src/modules/ui/`）

- `ApplicationShell.vue` 负责顶栏和主要内容的焦点交接。顶栏和普通页面复用 `workspace-frame`，编辑器沿用全宽。
- `WorkspacePage.vue` 组合 `PageHeader` 和内容网格。`scene` 选择纸面主题，`actions` 放页头操作，`stage` 放创作区，`navigation` 放分区导航，默认插槽放正文。资源详情启用 `detail`，目录状态由业务组件保留。单入口省略导航插槽，避免重复显示同一标题。
- `PageHeader.vue` 的 `summary` 显示标题旁的数量，`actions` 放当前区块操作。查询行使用 `workspace-toolbar` 和 `SearchField`，空列表使用 `EmptyState`。`visual` 区分加载、权限、读取失败、无匹配和空集合。
- `KeyValueList.vue`、`CursorPager.vue`、`LoadMoreButton.vue`、`AsyncViewState.vue`、`PermissionPicker.vue`、`AppIcon.vue`、`LanguageSelect.vue` 组合共享原语，提供一致的交互结构。
