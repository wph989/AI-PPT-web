# 业务基础组件

业务页面的卡片、资源列表和分页统一从本目录引用。Element Plus 提供表格和控件引擎，本目录集中容器、间距、状态与交互规范，页面提供业务内容、权限、查询和写入状态。

| 组件                   | 用途与约定                                                                                                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SurfaceCard`          | 共用边框、背景和圆角；`panel` 为完整内容区，`inline` 为短内容，`resource` 为封面与正文容器，`row` 为对话内分隔行。`as` 保留原生区域或表单语义。                                                               |
| `ResourceCard`         | 资源目录卡片；`cover` 插槽在正文上方，默认插槽提供标题、元数据和操作；`selected` 共用选中状态。                                                                                                               |
| `ResourceGrid`         | 共用卡片网格，最小列宽280px、间距20px；`recent` 用于首页最近三份文稿，每列最大400px。                                                                                                                         |
| `ResourceTable`        | 共用 Element Plus 表格；泛型 `data` 保持行数据类型，默认插槽放类型化 `ElTableColumn`，支持 `empty`、`append`。表格属性、行事件、选择和排序通过根组件透传；单元格直接相邻的多个操作按钮统一8px间距并允许换行。 |
| `CollectionViewToggle` | `v-model` 取 `cards` 或 `list`；统一按钮与 `aria-pressed`；`label` 命名所在目录；附加操作放默认插槽。                                                                                                         |
| `CursorPager`          | 页码说明、每页10/20/50项和相邻翻页；`previous`、`next`、`size` 通知页面读取，页面维护游标历史；原生dialog中下拉弹层挂到dialog内。                                                                             |
| `LoadMoreButton`       | 追加读取的游标入口；页面传入禁用状态与点击请求，默认插槽命名加载对象。读取后保留原条目与焦点。                                                                                                                |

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

业务样式可以定义标题、元数据排列、内容宽度和上下文颜色。共用边框、圆角、卡片正文内边距、网格列规则和分页样式在基础组件中修改，避免页面覆盖后再次分叉。表单字段、提醒、抽屉和幻灯片画布按各自语义使用既有组件。

ESLint 阻止业务模块直接引入 `ElTable`、`ElCard`、`ElPagination`，同时阻止原生表格和上述组件的模板写法。业务列继续使用 `ElTableColumn<Row>`。本约束位于独立前端配置，固定PPTist原生实现保留自身组件边界。

验证：`pnpm check` 检查格式、Lint、类型和单元；`pnpm test:e2e` 覆盖跨模块列表、卡片、封面、键盘焦点、游标和权限；`pnpm build` 检查独立生产构建。
