/// <reference types="vite/client" />

interface TelegramWebApp {
  initData: string
  initDataUnsafe?: {
    user?: {
      id: number
      username?: string
      first_name?: string
      last_name?: string
      photo_url?: string
    }
  }
  isVersionAtLeast?(version: string): boolean
  ready(): void
  expand(): void
  openTelegramLink(url: string): void
  openLink(url: string): void
  openInvoice(url: string, callback?: (status: string) => void): void
  HapticFeedback?: { impactOccurred(style: 'light' | 'medium' | 'heavy'): void }
  CloudStorage?: {
    getItem(key: string, callback: (error: Error | null, value: string) => void): void
    setItem(key: string, value: string, callback?: (error: Error | null, stored: boolean) => void): void
  }
}

interface Window {
  Telegram?: { WebApp?: TelegramWebApp }
}
