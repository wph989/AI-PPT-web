// 仅适配桌面Chrome，统一使用标准Fullscreen API。
export const enterFullscreen = () => {
  // 浏览器拒绝全屏时仍可在当前视口内放映。
  void document.documentElement.requestFullscreen().catch(() => undefined)
}

export const exitFullscreen = () => {
  void document.exitFullscreen()
}

export const isFullscreen = () => {
  return !!document.fullscreenElement
}
