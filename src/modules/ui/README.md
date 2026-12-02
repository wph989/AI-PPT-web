# 共享界面原语与布局容器约定

## 设计 Token 与基础样式入口

- `src/styles/app.css`：全应用唯一设计 Token 真源（Tailwind CSS v4 `@theme inline`、`--background`、`--primary`、`--status-*` 与 `--workspace-gutter`）及 `@layer base` / `.skip-link` / `prefers-reduced-motion` 全局基础规则。
- `src/components/ui/`：基于 Reka UI + Tailwind CSS v4 + `@lucide/vue` 构建的无样式冲突标准界面原语（`Button`、`Input`、`Textarea`、`Select`、`MultiSelect`、`Checkbox`、`CheckboxGroup`、`Dialog`、`Sheet`、`DropdownMenu`、`Tabs`、`Accordion`、`Table*`、`Alert`、`Badge`、`Card`、`Tooltip` 等）。

## 核心基础设施（`src/modules/core/`）

- `router.ts`：在 `shared/page-location.ts` 之上补充页面离开守卫（`registerBeforeLeave` / `canLeaveRoute`）与滚动记忆。
- `use-clipboard.ts`：统一带自动超时清理和无障碍反馈的剪贴板复制。

## 共享界面模式（`src/modules/ui/`）

- `ApplicationShell.vue`、`PageHeader.vue`、`SectionHeader.vue`、`FilterToolbar.vue`、`KeyValueList.vue`、`CursorPager.vue`、`LoadMoreButton.vue`、`AsyncViewState.vue`、`PermissionPicker.vue`、`AppIcon.vue`：组合 `src/components/ui/` 原语提供一致的页面骨架与通用交互结构。
