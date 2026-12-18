---
version: 1
slug: "src-app-vue"
primary_target: "src/App.vue"
related_targets: ["src/modules"]
---

# 昼光画板与全尺寸交互演播室：现代互联网 SaaS 演示创作平台

模式：Persuade（未登录产品首屏与能力导览）+ Operate（已登录高密度工作台与三栏画布工作室）。范围：正式前端全部业务入口、免登录 SaaS 产品前台与共享组件体系，桌面 Google Chrome 1440×1000 / 1920×1000 / 2560×1000 与 1440×800 短窗口。

## Direction contract

THESIS：彻底抛弃“后台双栏表单框套颜色背景”的伪设计，对标 Pitch、Gamma 与 Linear 等成熟互联网 SaaS 的空间架构——未登录前台完全脱离后台外框束缚，以大留白昼光画布承载居中悬浮 AI 创作指令舱（Prompt Omnibox）与一扇 1200px 全宽可交互三栏微缩演播室窗口，让访客在 3 秒内看懂产品、亲手点按体验知识库溯源与单页版式变形，并零门槛打开 16:9 原生画布。

OWN-WORLD：纯净昼光画廊与精密光学工作面——纯净白主舞台 `#FFFFFF`、冷瓷灰分段画廊底 `#F6F8FB`、幻灯片中性灯箱衬底 `#ECEFF4`、曜石深墨主标题 `#0C111D`、石板灰正文 `#4E5A6E`、极细结构分割线 `#E2E6EF`、单一高纯度电光钴蓝行动色 `#1D4ED8`。依靠大尺度字号对比、留白节奏、表面明度层次与单一浮动主窗口阴影建立高级感，严禁“卡片套卡片”、严禁标题上方冗余眉标（kicker/eyebrow）、严禁渐变字与廉价科幻角标装饰。
- Raise (`pop-culture-shelf-character-goods-catalog`): 画框衬底呈现实物——每份示例与模板的 16:9 幻灯片置于柔和衬垫画框中央，作品本身成为视觉主角而非外围按钮框。
- Raise (`notation-diagram-systems-star-atlas`): 跨面板坐标联动——点击微缩演播室侧栏的 `S01 / S02` 原件摘录时，中央 16:9 幻灯片对应指标与 SVG 图表序列同步高亮。
- Raise (`brand-identity-canon-saville-catalog-sleeve`): 零眉标纯排版张力——用 48px 紧字距主标题与从容行宽直接定调，删除所有冗余分类小标签。
- Raise (`signals-instruments-split-flap-concourse`): 等宽数值与平滑物理过渡——全站指标、页码、修订号统一 `tabular-nums`，演播室单页版式变形采用渐进式 View Transitions 与原生弹簧曲线。

STORY：访客打开首页首先看到居中舒展的产品主张与悬浮式 AI 创作指令舱（支持一键带入典型商业简报、挂接资料或挑选母版），紧接一行轻巧的「空白文稿 / 导入 PPTX」免登录直通车；视线自然落入下方全宽展开的三栏微缩演播室窗口（左栏三页幻灯片胶片导航 + 中栏大幅 16:9 矢量幻灯片 + 右栏实时联动的溯源引用/AI 版式提案/图层检视器）；继续向下依次浏览画板级公开示例画廊、可视化三步架构闭环与极简横线版开放/云端能力对照表；模板库与知识库免登录页保持同一套清爽编辑级 SaaS 质感；登录后无缝切入高密度创作工作台与真实 PPTist 三栏工作室。

FIRST VIEWPORT：顶部 54px 通透毛玻璃导航栏（几何层叠品牌标志 + CSS 锚点滑动指示导航 + 语言切换与组织/账号登录）；未登录首屏上半部为大留白居中标题与 820px 宽悬浮 AI 创作指令舱 + 免登录快捷启动条，下半部直接露出 1200px 全宽三栏交互演播室窗口上半景，形成典型的旗舰 SaaS “Prompt + Live Product Window” 首屏构图；已登录首屏保持紧凑的 AI 起稿舱 + 直接编辑入口 + 首屏可见的最近文稿网格。

FORM：胜出融合方向（Persuade 免登录产品前台与 Operate 工作区协同，候选 #7 昼光画板与坐标联动演播室），`seed:91d51a17c30b010b`。遵循 Craft Floor 与 `modern-web-guidance`（`physics-based-easing`、`same-document-transitions`、`animate-element-entry-exit`、`anchor-positioning-tab-underline`、`visual-effects`），自托管 `Lato` 与现代中文无衬线字族，100% 保留 `@aippt/protocol`、RBAC 权限门禁、`412` 冲突对比、幂等核对、R05 生成只读、PPTist 原生编辑与 `.pptx` 导出契约。

FINISH：unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
