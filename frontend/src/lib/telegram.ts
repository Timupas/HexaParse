import type { TelegramUser } from './types'

export function haptic(): void {
  const webApp = window.Telegram?.WebApp
  if (webApp?.isVersionAtLeast?.('6.1')) webApp.HapticFeedback?.impactOccurred('light')
}

export function telegramUser(): TelegramUser | null {
  const webApp = window.Telegram?.WebApp
  if (webApp?.initDataUnsafe?.user) return webApp.initDataUnsafe.user

  const serializedUser = new URLSearchParams(webApp?.initData ?? '').get('user')
  if (!serializedUser) return null
  try {
    return JSON.parse(serializedUser) as TelegramUser
  } catch {
    return null
  }
}

export function telegramInitData(): string {
  return window.Telegram?.WebApp?.initData ?? ''
}

export function openBuyLink(url: string): void {
  const webApp = window.Telegram?.WebApp
  if (!webApp) {
    window.open(url, '_blank', 'noopener,noreferrer')
  } else if (url.startsWith('https://t.me/')) {
    webApp.openTelegramLink(url)
  } else {
    webApp.openLink(url)
  }
}

export function openInvoice(url: string, callback?: (status: string) => void): void {
  const webApp = window.Telegram?.WebApp
  if (webApp) webApp.openInvoice(url, callback)
  else window.open(url, '_blank', 'noopener,noreferrer')
}
