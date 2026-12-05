import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { initializeLocale } from './modules/i18n'

import '@/styles/app.css'
import 'prosemirror-view/style/prosemirror.css'
import '@/assets/styles/prosemirror.scss'
import '@/assets/styles/global.scss'
// 产品字体须先完成许可/资产登记，不能将上游演示字体默认为导出字体。

const app = createApp(App)
initializeLocale()
app.use(createPinia())
app.mount('#app')
