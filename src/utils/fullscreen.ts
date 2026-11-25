// 仅适配桌面Chrome，统一使用标准Fullscreen API。
export const enterFullscreen = () => {
  void document.documentElement.requestFullscreen()
}

export const exitFullscreen = () => {
  void document.exitFullscreen()
}

export const isFullscreen = () => {
  return !!document.fullscreenElement
}
