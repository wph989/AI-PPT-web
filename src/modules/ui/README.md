# 业务基础组件

业务页面的卡片、资源列表和分页统一从本目录引用。Element Plus 提供表格和控件引擎，本目录集中容器、间距、状态与交互规范，页面提供业务内容、权限、查询和写入状态。

| 组件                          | 用途与约定                                                                                                                                                                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SurfaceCard`                 | 共用边框、背景和圆角；`panel` 为完整内容区，`inline` 为短内容，`resource` 为封面与正文容器，`row` 为对话内分隔行。`as` 保留原生区域或表单语义。                                                                                                                                                         |
| `ResourceCard`                | 资源目录卡片；`cover` 插槽在正文上方，默认插槽提供标题、元数据和操作；`selected` 共用选中状态。                                                                                                                                                                                                         |
| `ResourceGrid`                | 共用卡片网格，最小列宽280px、间距20px；`recent` 用于首页最近三份文稿，每列最大400px。                                                                                                                                                                                                                   |
| `ResourceTable`               | 共用 Element Plus 表格；泛型 `data` 保持行数据类型，默认插槽放类型化 `ElTableColumn`，支持 `empty`、`append`。`selected` 传入判定函数，标出正在查看或编辑的行；页面自己呈现空状态时加 `hide-empty`。其余表格属性、行事件、选择和排序通过根组件透传；单元格直接相邻的多个操作按钮统一8px间距并允许换行。 |
| `CollectionViewToggle`        | `v-model` 取 `cards` 或 `list`；统一按钮与 `aria-pressed`；`label` 命名所在目录；附加操作放默认插槽。                                                                                                                                                                                                   |
| `CursorPager`                 | 页码说明、每页10/20/50项和相邻翻页；`previous`、`next`、`size` 通知页面读取，游标历史由 `useCursorList` 维护；翻页读取期间按钮禁用，读完焦点回到原按钮，翻到头时交给另一个方向；原生dialog中下拉弹层挂到dialog内。                                                                                      |
| `LoadMoreButton`              | 追加读取的游标入口；页面传入禁用状态与点击请求，默认插槽命名加载对象。读取后保留原条目与焦点。                                                                                                                                                                                                          |
| `ModalDialog`                 | 原生模态窗口的宿主：挂载即打开、卸载即关闭，页面用 `v-if` 控制。`labelledby` 指向带 `tabindex="-1"` 的标题，打开时焦点交给它；内容里带 `autofocus` 的控件优先。Esc 只发出 `dismiss`，由页面决定能否关闭；被强行关掉或页面被缓存隐藏后会自行恢复模态状态。外观用全局 `resource-dialog` 类。              |
| `EditorDrawer`                | 详情与编辑抽屉的宿主：挂载即展开，页面用 `v-if` 控制。不显示组件库自带标题栏和关闭按钮，点遮罩不关闭；`labelledby` 指向带 `tabindex="-1"` 的标题，Esc 发出 `dismiss`；页面被缓存隐藏时自动收起、回来再展开。                                                                                            |
| `AsyncViewState`、`asyncView` | 按需加载页面或弹层：超过短暂延迟才显示等待，占位与失败都留在原位，失败可就地重试；弹层类内容传 `onDismiss` 以便放弃本次打开。                                                                                                                                                                           |

文稿资源卡片的 `cover` 必须使用 `DeckCover`，展示授权正文首张及总页数，并保留加载、空白、失败重试与撤权清理。模板使用 `TemplateCover`。封面打开、标题打开和更多操作使用各自独立按钮，不能把整张卡片包装成另一个按钮。

```vue
<ResourceGrid>
  <ResourceCard v-for="deck in decks" :key="deck.id">
    <template #cover>
      <DeckCover :deck-id="deck.id" :title="deck.title" :updated-at="deck.updatedAt" />
    </template>
    <!-- 独立动作保留键盘入口，避免封面重试和更多菜单相互拦截。 -->
    <h3><ElButton link @click="openDeck(deck.id)">{{ deck.title }}</ElButton></h3>
  </ResourceCard>
</ResourceGrid>
```

状态逻辑的共用件在 `src/modules/shared`，页面不要各写一份：

| 工具                                                                       | 用途                                                                                                                                          |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.ts` 的 `isOutcomeUnknown`、`isDefinitiveRejection`、`isAccessDenied`  | 写入失败后判断“结果未知，须保留原请求身份先核对”还是“服务器明确拒绝”；读取失败后判断是否已失去访问资格（401/403/404）。不要再手写状态码判断。 |
| `cursor-list.ts` 的 `useCursorList`、`useAppendList`                       | 游标分页：前者是上一页/下一页，配 `CursorPager`；后者是“加载更多”，配 `LoadMoreButton`。在途结果作废、去重和失败保留都在里面。                |
| `background-polling.ts` 的 `useBackgroundPolling`                          | 只用于展示的后台进度跟进：标签页隐藏或页面被缓存停用时停表，回来立即补读。驱动后续写入的轮询不要用它。                                        |
| `unload-guard.ts` 的 `useUnloadGuard`                                      | 有未保存内容、进行中的写入或待核对的结果时，关闭或刷新标签页前让浏览器先询问。                                                                |
| `format.ts` 的 `formatDateTime`、`formatDate`、`formatClock`、`formatSize` | 时间与文件大小的统一写法。                                                                                                                    |
| `asset-upload.ts` 的 `advanceUpload`                                       | 分片上传会话的推进：创建、续传、完成与原会话核对。模板、资料、导入和导出上传都走它，页面只提供落盘与进度文案。                                |
| `ticket-download.ts` 的 `ticketUrl`、`saveTicketFile`                      | 下载回执的地址校验与保存；不要手写临时链接。                                                                                                  |
| `wait-until.ts` 的 `waitUntil`、`pollWhile`                                | 前者等异步界面就绪；后者等后台短暂阶段完成（有时限）。长时间跟进用 `useBackgroundPolling`。                                                   |
| `concurrency.ts` 的 `mapLimit`                                             | 限定并发数的批量读取。                                                                                                                        |
| `deck-versions.ts` 的 `readDeckVersions`                                   | 读取文稿历史版本一页，并核对版本归属。                                                                                                        |
| `team-admin.ts` 的 `isTeamAdmin`、`managesResource`                        | 团队管理员判定，以及“是否是这项资源的管理者”；具体动作权限由调用方另行判断。                                                                  |

`editor/document-resources.ts` 的 `loadDocumentResources` 一次读取文稿的字体和图片，任一失败即整体释放；封面、预览和导出都用它。`ui/app-navigation.ts` 的 `useAppNavigation` 是侧栏导航模型：按权限给出入口，按当前页面给出标题、高亮项和管理页页签。

业务样式可以定义标题、元数据排列、内容宽度和上下文颜色。共用边框、圆角、卡片正文内边距、网格列规则和分页样式在基础组件中修改，避免页面覆盖后再次分叉。表单字段、提醒、抽屉和幻灯片画布按各自语义使用既有组件。

ESLint 阻止业务模块直接引入 `ElTable`、`ElCard`、`ElPagination`，同时阻止原生表格和上述组件的模板写法。业务列继续使用 `ElTableColumn<Row>`。本约束位于独立前端配置，固定PPTist原生实现保留自身组件边界。

验证：`pnpm check` 检查格式、Lint、类型和单元；`pnpm test:e2e` 覆盖跨模块列表、卡片、封面、键盘焦点、游标和权限；`pnpm build` 检查独立生产构建。
