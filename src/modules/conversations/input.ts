export function onEnter(event: KeyboardEvent, action: () => void) {
  // 中文输入法用回车选词，选词和长按都不能提交消息。
  if (event.isComposing || event.keyCode === 229 || event.shiftKey || event.altKey) return
  event.preventDefault()
  if (!event.repeat) action()
}

// maxlength 在粘贴时会静默截断尾部。只拦截替换选区后仍超限的文本，常规粘贴保留浏览器原生撤销。
export function oversizedPaste(event: ClipboardEvent) {
  const field = event.currentTarget
  if (!(field instanceof HTMLTextAreaElement) || field.maxLength < 0) return ''
  const text = event.clipboardData?.getData('text/plain').replace(/\r\n?/g, '\n') ?? ''
  const kept = field.value.length - (field.selectionEnd - field.selectionStart)
  if (kept + text.length <= field.maxLength) return ''
  event.preventDefault()
  return text
}
