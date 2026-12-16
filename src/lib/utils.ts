import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// 自定义字号必须登记，否则合并器会把 text-control 等当作颜色并删除按钮前景色。
const mergeClasses = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['body', 'control', 'supporting', 'headline', 'title', 'subtitle'] }],
    },
  },
})

/** 合并 Tailwind CSS 类名并消除冲突工具类。 */
export function cn(...inputs: ClassValue[]) {
  return mergeClasses(clsx(inputs))
}
