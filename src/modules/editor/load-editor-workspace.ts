// 入口与异步组件共用浏览器模块缓存，让画布代码和文稿读取同时开始。
export const loadEditorWorkspace = () => import('./EditorWorkspace.vue')
