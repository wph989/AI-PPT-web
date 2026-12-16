import { expect, it } from 'vitest'
import { cn } from './utils'

it.each(['body', 'control', 'supporting', 'headline', 'title', 'subtitle'])(
  '自定义字号 %s 与前景色独立合并',
  (size) => {
    expect(cn('text-primary-foreground text-sm', `text-${size}`)).toBe(
      `text-primary-foreground text-${size}`
    )
    expect(cn(`text-${size} text-primary-foreground`, 'text-destructive')).toBe(
      `text-${size} text-destructive`
    )
  }
)
