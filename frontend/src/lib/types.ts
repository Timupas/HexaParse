export type Plan = 'free' | 'lite' | 'pro'
export type Locale = 'ru' | 'en'

export interface Entitlements {
  plan: Plan
  scans_used: number
  scans_limit: number | null
  price_cap: number
  backdrop_filter: boolean
  subscription_expires_at: string | null
  promo_enabled: boolean
}

export interface Lot {
  id: string
  gift_name: string
  gift_number: number | null
  backdrop: string | null
  price_stars: number
  floor_stars: number
  market_name: string
  buy_url: string | null
  image_url: string | null
  backdrop_image_url: string | null
  profit_percent: number
  is_locked: boolean
  is_available: boolean
  updated_at: string
}

export interface ScanResult {
  lots: Lot[]
  entitlements: Entitlements
}

export interface UserSettings {
  language: Locale
  theme_preset: 'MONOCHROME' | 'VOID VIOLET' | 'TOXIC ACID' | 'CRIMSON' | 'SOLID' | 'CUSTOM'
  solid_color: string
  custom_theme: [string, string, string] | null
  compact_mode: boolean
  haptics: boolean
  custom_theme_unlocked: boolean
}

export interface TelegramUser {
  id: number
  username?: string
  first_name?: string
  last_name?: string
  photo_url?: string
}

export interface PromoRedemption {
  status: 'redeemed'
  plan: Plan
  expires_at: string
}

export const BACKDROPS = ['ALL BACKDROPS', 'BLACK / ONYX', 'GOLD', 'MINT', 'PURPLE', 'CRIMSON'] as const
