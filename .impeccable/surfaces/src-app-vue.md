---
version: 1
slug: "src-app-vue"
primary_target: "src/App.vue"
related_targets: ["src/modules"]
---

# 创作优先的统一应用框架

模式：Operate。范围：正式前端全部业务入口及共享界面，桌面 1440、1920、2560。

## Direction contract

THESIS：以演示文稿为中心组织创作；知识库与模板提供素材，管理中心负责配置和授权。

OWN-WORLD：日间办公使用的浅色工作区，石墨正文、蓝色操作、细线分区。Element Plus 提供控件及状态，IconPark 提供统一图标。232px 可收起侧栏和56px页眉组成唯一应用壳；资源列表、管理列表和文稿编辑采用各自的标准布局。

STORY：用户选择 AI 创作、空白文稿或导入 PPTX；输入主题并选择资料，进入原生 PPTist 与 AI 助手工作区。文稿目录负责继续创作与生命周期，资源详情负责资料处理，管理配置按独立入口定位。

FIRST VIEWPORT：侧栏显示创作、文稿、资源和任务；首页用统一页头和三种创建方式建立起点，AI 输入、资料选择及开始按钮组成一个工作表单，下方直接呈现最近文稿。资源详情占据主区，管理页面以固定工具栏、表格和右侧编辑面板组织。

FORM：用户指定成熟产品的标准交互，已确认创作优先与 PPTist 保留；该明确要求优先于随机视觉方向。seed:ec31ae674a4d0636。标志性交互：从创建到原生 PPTist 连续交接，管理分区支持链接定位与浏览器前后退。

FINISH：unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
