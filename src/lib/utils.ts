import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** 合并 Tailwind CSS 类名并消除冲突工具类。 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
