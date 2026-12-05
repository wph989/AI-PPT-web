import { createTranslator } from '../i18n'
import zhCN from './locales/zh-CN'
import enUS from './locales/en-US'

export const translate = createTranslator({ 'zh-CN': zhCN, 'en-US': enUS })
