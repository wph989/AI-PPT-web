/** 页签组只保留当前项进入 Tab，方向键在组内切换并跟随焦点。 */
export function tabKeydown(event: KeyboardEvent, select: (index: number) => void) {
  const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
  if (!keys.includes(event.key)) return
  const tab = event.currentTarget as HTMLElement
  const tabs = Array.from(
    tab.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)') ?? []
  )
  const current = tabs.indexOf(tab as HTMLButtonElement)
  if (current < 0) return
  event.preventDefault()
  event.stopPropagation()
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? tabs.length - 1
        : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
  select(next)
  tabs[next]?.focus()
}
