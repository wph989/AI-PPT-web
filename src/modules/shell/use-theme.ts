import { computed, ref } from 'vue'
import { currentLocale } from '../i18n'

export type ThemeMode = 'light' | 'dark'

const THEME_STORAGE_KEY = 'pagecraft:theme-mode'

function readStoredTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light'
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (raw === 'dark' || raw === 'light') return raw
  } catch {
    // 忽略受限存储环境
  }
  return 'light'
}

const currentTheme = ref<ThemeMode>(readStoredTheme())

function syncDocumentClass(mode: ThemeMode) {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('dark', mode === 'dark')
}

syncDocumentClass(currentTheme.value)

export function useTheme() {
  const isDark = computed(() => currentTheme.value === 'dark')
  const toggleLabel = computed(() => {
    if (currentLocale() === 'en-US')
      return isDark.value ? 'Switch to light mode' : 'Switch to dark mode'
    return isDark.value ? '切换浅色模式' : '切换暗色模式'
  })

  function applyTheme(next: ThemeMode) {
    currentTheme.value = next
    syncDocumentClass(next)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      // 忽略写入失败
    }
  }

  /**
   * 支持桌面 Chrome View Transitions API 的圆形扩散主题切换动效。
   */
  function setTheme(next: ThemeMode, event?: MouseEvent) {
    if (next === currentTheme.value) return
    const doc = typeof document !== 'undefined' ? document : null
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    if (!doc || prefersReduced || !('startViewTransition' in doc) || !event) {
      applyTheme(next)
      return
    }

    const x = event.clientX
    const y = event.clientY
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    )

    const transition = (
      doc as Document & {
        startViewTransition: (cb: () => void) => { ready: Promise<void> }
      }
    ).startViewTransition(() => {
      applyTheme(next)
    })

    transition.ready
      .then(() => {
        doc.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${Math.ceil(endRadius)}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 420,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        )
      })
      .catch(() => {
        // 忽略并发过渡取消
      })
  }

  function toggleTheme(event?: MouseEvent) {
    setTheme(currentTheme.value === 'dark' ? 'light' : 'dark', event)
  }

  return {
    theme: currentTheme,
    isDark,
    toggleLabel,
    setTheme,
    toggleTheme,
  }
}
